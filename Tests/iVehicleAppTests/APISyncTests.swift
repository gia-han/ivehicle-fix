import Foundation
import Testing
import iVehicleDomain
@testable import iVehicleAppCore

/// Serves canned JSON shaped like backend/src/app.ts responses.
final class StubServer: URLProtocol {
    nonisolated(unsafe) static var routes: [String: (Int, String)] = [:]
    nonisolated(unsafe) static var requests: [URLRequest] = []
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        Self.requests.append(request)
        let key = "\(request.httpMethod ?? "GET") \(request.url?.path() ?? "")"
        if Self.routes[key]?.0 == -1 { client?.urlProtocol(self, didFailWithError: URLError(.cannotConnectToHost)); return } // server down
        let (status, body) = Self.routes[key] ?? (404, #"{"error":"Không tìm thấy"}"#)
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

@Suite("API sync", .serialized)
@MainActor
struct APISyncTests {
    let vehicleID = "8f1d6a2e-1111-4c4c-9a9a-000000000001"

    func makeStore() -> AppStore {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [StubServer.self]
        StubServer.requests = []
        return AppStore(api: APIClient(baseURL: URL(string: "http://test.local")!, session: URLSession(configuration: config)))
    }

    @Test func signInLoadsServerData() async throws {
        let v = vehicleID
        StubServer.routes = [
            "POST /auth/dev": (200, #"{"token":"t0k3n","user":{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"","role":"customer"}}"#),
            "GET /me": (200, #"{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"","role":"customer"}"#),
            "GET /vehicles": (200, #"[{"id":"\#(v)","plateNumber":"59X1-234.56","vin":"","manufacturer":"Honda","model":"Vision","modelYear":2024,"vehicleType":"motorcycle","propulsionType":"gasoline","carSegment":null,"odometer":1200,"isPrimary":true,"serviceClass":"motorbike","createdAt":"2026-10-14T02:30:00.000Z","updatedAt":"2026-10-14T02:30:00.000Z"}]"#),
            "GET /vehicles/\(v)/maintenance": (200, #"[{"id":"8f1d6a2e-3333-4c4c-9a9a-000000000003","vehicleId":"\#(v)","title":"Thay nhớt","performedAt":"2026-10-01T03:00:00.000Z","odometer":1000,"intervalDays":90,"intervalKm":2000,"costVnd":200000}]"#),
            "GET /vehicles/\(v)/proposals": (200, #"[{"id":"8f1d6a2e-4444-4c4c-9a9a-000000000004","vehicleId":"\#(v)","component":"Phanh","condition":"Mòn","severity":"attention","recommendation":"Thay","decision":"pending","createdAt":"2026-10-14T02:30:00.000Z","decidedAt":null,"lines":[{"id":"8f1d6a2e-5555-4c4c-9a9a-000000000005","title":"Má phanh","kind":"part","quantity":2,"unitPriceVnd":150000,"totalVnd":300000}],"totalVnd":300000}]"#),
            "GET /vehicles/\(v)/expenses": (200, "[]"),
            "GET /vehicles/\(v)/activities": (200, #"[{"id":"8f1d6a2e-6666-4c4c-9a9a-000000000006","vehicleId":"\#(v)","kind":"repair","title":"Báo giá mới","detail":"Phanh","occurredAt":"2026-10-14T02:30:00Z"}]"#),
            "GET /rescue/requests": (200, #"[{"id":"8f1d6a2e-8888-4c4c-9a9a-000000000008","vehicleId":"8f1d6a2e-1111-4c4c-9a9a-000000000001","problem":"towing","status":"en_route","createdAt":"2026-10-14T02:30:00.000Z","estimateVnd":750000,"afterHours":true,"distanceKm":4.3,"branch":{"id":"q10","name":"iVehicle Quận 10"},"technician":{"displayName":"Minh"},"latitude":10.77,"longitude":106.69,"parts":[{"name":"Ắc quy 45Ah","quantity":1,"totalVnd":1500000}],"photos":[{"id":"8f1d6a2e-9999-4c4c-9a9a-000000000009"}],"rescueVehicle":{"name":"Xe kéo 01","plateNumber":"51C-000.01","latitude":10.78,"longitude":106.7,"locatedAt":"2026-10-14T02:41:00.000Z"},"events":[{"status":"requested","note":"","occurredAt":"2026-10-14T02:30:00.000Z"},{"status":"assigned","note":"","occurredAt":"2026-10-14T02:35:00.000Z"},{"status":"en_route","note":"","occurredAt":"2026-10-14T02:40:00.000Z"}]}]"#),
            "GET /bookings": (200, #"[{"id":"8f1d6a2e-7777-4c4c-9a9a-000000000007","code":"IV-2026-123456","vehicleId":"\#(v)","packageId":"motorbike-oil","branchId":"q10","startsAt":"2099-01-02T02:00:00.000Z","priceVnd":200000,"status":"requested","createdAt":"2026-10-14T02:30:00.000Z","packageTitle":"Thay nhớt","branchName":"iVehicle Quận 10"}]"#),
        ]
        let store = makeStore()
        #expect(store.session == .signedOut)
        #expect(store.vehicles.isEmpty) // no demo data in server mode

        try await store.signIn(email: "an@example.com")

        #expect(store.session == .signedIn)
        #expect(store.offline == false)
        let bike = try #require(store.selectedVehicle)
        #expect(bike.vehicleType == .motorcycle && bike.serviceClass == .motorbike && bike.odometer == 1200)
        #expect(store.maintenance.first?.intervalKilometres == 2000)
        #expect(store.proposals.first?.severity == .attention)
        #expect(store.proposals.first?.total == 300_000)
        #expect(store.activities.first?.kind == .repair)
        #expect(store.nextBooking?.package.id == "motorbike-oil")
        #expect(store.nextBooking?.branch.name == "iVehicle Quận 10")
        let rescue = try #require(store.rescues.first)
        #expect(rescue.problem == .towing && rescue.status == "en_route" && rescue.technicianName == "Minh" && rescue.events.count == 3)
        #expect(rescue.isOpen && !rescue.canCancel) // technician already on the way
        #expect(rescue.rescueVehicle?.name == "Xe kéo 01" && rescue.rescueVehicle?.latitude == 10.78 && rescue.parts?.first?.totalVND == 1_500_000 && rescue.photoIDs?.count == 1)

        // Live stream: a change pushed by the server replaces the cached job.
        StubServer.routes["GET /rescue/stream"] = (200, ": connected\n\ndata: " + StubServer.routes["GET /rescue/requests"]!.1.dropFirst().dropLast().replacingOccurrences(of: #""status":"en_route","createdAt""#, with: #""status":"on_site","createdAt""#) + "\n\n")
        let following = Task { await store.followRescues() }
        for _ in 0..<100 where store.rescues.first?.status != "on_site" { try await Task.sleep(for: .milliseconds(20)) }
        following.cancel()
        #expect(store.rescues.first?.status == "on_site" && store.rescues.count == 1)
        #expect(StubServer.requests.last?.value(forHTTPHeaderField: "Authorization") == "Bearer t0k3n")

        // A notice (the garage logged a service) makes the app reload; old jobs in the cache stay.
        let maintenancePath = "GET /vehicles/\(vehicleID)/maintenance"
        StubServer.routes[maintenancePath] = (200, StubServer.routes[maintenancePath]!.1.replacingOccurrences(of: "}]", with: #"},{"id":"8f1d6a2e-7777-4c4c-9a9a-000000000007","vehicleId":"\#(vehicleID)","title":"Thay lốp","performedAt":"2026-10-14T03:00:00.000Z","odometer":1300,"intervalDays":365,"intervalKm":10000,"costVnd":0}]"#))
        StubServer.routes["GET /rescue/stream"] = (200, ": connected\n\ndata: {\"notice\":\"maintenance\",\"vehicleId\":\"\(vehicleID)\",\"text\":\"Sổ bảo dưỡng: Thay lốp\"}\n\n")
        let noticed = Task { await store.followRescues() }
        for _ in 0..<100 where store.maintenance.count < 2 { try await Task.sleep(for: .milliseconds(20)) }
        noticed.cancel()
        #expect(store.maintenance.count == 2 && store.rescues.count == 1)

        StubServer.requests = []
        async let first: Void = store.refresh()
        async let second: Void = store.refresh()
        _ = await (first, second)
        #expect(StubServer.requests.filter { $0.url?.path() == "/me" }.count == 1) // overlapping refreshes don't double the load
    }

    @Test func serverErrorsSurfaceInVietnamese() async throws {
        StubServer.routes = ["POST /auth/dev": (404, #"{"error":"Không tìm thấy"}"#)]
        let store = makeStore()
        let ok = await store.attempt { try await store.signIn(email: "x@example.com") }
        #expect(ok == false)
        #expect(store.errorMessage == "Không tìm thấy")
        #expect(store.session == .signedOut)
    }

    @Test func deletingAccountSignsOutAndClearsData() async throws {
        StubServer.routes = [
            "POST /auth/dev": (200, #"{"token":"t0k3n","user":{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"","role":"customer"}}"#),
            "GET /me": (200, #"{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"","role":"customer"}"#),
            "PATCH /me": (200, #"{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"An","role":"customer"}"#),
            "GET /vehicles": (200, "[]"), "GET /bookings": (200, "[]"), "GET /rescue/requests": (200, "[]"), "DELETE /me": (204, ""),
        ]
        let store = makeStore()
        try await store.signIn(email: "an@example.com")
        try await store.updateDisplayName(" An ")
        #expect(store.account?.displayName == "An")
        try await store.deleteAccount()
        #expect(store.session == .signedOut && store.account == nil)
        #expect(StubServer.requests.last?.httpMethod == "DELETE")
    }

    @Test func pushTokenFollowsTheSignedInAccount() async throws {
        let device = String(repeating: "ab", count: 32)
        StubServer.routes = [
            "POST /auth/dev": (200, #"{"token":"t0k3n","user":{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"","role":"customer"}}"#),
            "GET /me": (200, #"{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"","role":"customer"}"#),
            "GET /vehicles": (200, "[]"), "GET /bookings": (200, "[]"), "GET /rescue/requests": (200, "[]"),
            "POST /me/devices": (204, ""), "DELETE /me/devices/\(device)": (204, ""),
        ]
        let store = makeStore()
        await store.registerDevice(device) // iOS can hand over the token before anyone signs in
        #expect(!StubServer.requests.contains { $0.url?.path() == "/me/devices" })
        try await store.signIn(email: "an@example.com")
        #expect(StubServer.requests.contains { $0.httpMethod == "POST" && $0.url?.path() == "/me/devices" && $0.value(forHTTPHeaderField: "Authorization") == "Bearer t0k3n" })

        // A tap opens the job or vehicle the notification is about; a local reminder (no kind) does nothing.
        let job = UUID(), car = UUID()
        store.openPush(["kind": "rescue", "jobId": job.uuidString.lowercased()])
        #expect(store.pushTarget == .rescue(job))
        store.openPush(["kind": "booking", "vehicleId": car.uuidString.lowercased()])
        #expect(store.pushTarget == .vehicle(car))
        store.pushTarget = nil
        store.openPush(["title": "Thay dầu"])
        #expect(store.pushTarget == nil)

        store.signOut()
        for _ in 0..<50 where !StubServer.requests.contains(where: { $0.httpMethod == "DELETE" }) { try await Task.sleep(for: .milliseconds(20)) }
        #expect(StubServer.requests.contains { $0.httpMethod == "DELETE" && $0.url?.path() == "/me/devices/\(device)" && $0.value(forHTTPHeaderField: "Authorization") == "Bearer t0k3n" })
    }

    @Test func serverDownGivesActionableMessage() async throws {
        StubServer.routes = ["POST /auth/dev": (-1, "")]
        let store = makeStore()
        let ok = await store.attempt { try await store.signIn(email: "x@example.com") }
        #expect(ok == false)
        #expect(store.errorMessage?.hasPrefix("Không kết nối được máy chủ iVehicle") == true)
    }

    @Test func rescueUsesServerPrice() async throws {
        let store = makeStore()
        StubServer.routes = [
            "POST /auth/dev": (200, #"{"token":"t0k3n","user":{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"","role":"customer"}}"#),
            "GET /me": (200, #"{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"","role":"customer"}"#),
            "GET /vehicles": (200, "[]"), "GET /bookings": (200, "[]"), "GET /rescue/requests": (200, "[]"),
        ]
        try await store.signIn(email: "an@example.com") // without a session the store prices offline and never calls the server
        StubServer.routes["POST /rescue/requests"] = (201, #"{"id":"8f1d6a2e-8888-4c4c-9a9a-000000000008","vehicleId":"8f1d6a2e-1111-4c4c-9a9a-000000000001","problem":"towing","status":"requested","createdAt":"2026-10-14T02:30:00.000Z","estimateVnd":750000,"afterHours":true,"distanceKm":4.3,"branch":{"id":"q10","name":"iVehicle Quận 10"},"technician":null,"parts":[],"photos":[],"events":[{"status":"requested","note":"","occurredAt":"2026-10-14T02:30:00.000Z"}]}"#)
        let result = try await store.requestRescue(vehicleID: UUID(uuidString: vehicleID)!, problem: .towing, latitude: 10.7725, longitude: 106.698, distanceKM: 0)
        #expect(result.estimate == 750_000)
        #expect(result.branchName == "iVehicle Quận 10")
        #expect(StubServer.requests.last?.url?.path() == "/rescue/requests")
        #expect(result.jobID == store.rescues.first?.id && store.rescues.first?.canCancel == true)

        StubServer.routes["POST /rescue/requests/\(result.jobID.uuidString.lowercased())/cancel"] = (200, #"{"id":"8f1d6a2e-8888-4c4c-9a9a-000000000008","vehicleId":"8f1d6a2e-1111-4c4c-9a9a-000000000001","problem":"towing","status":"cancelled","createdAt":"2026-10-14T02:30:00.000Z","estimateVnd":750000,"afterHours":true,"distanceKm":4.3,"branch":{"id":"q10","name":"iVehicle Quận 10"},"technician":null,"parts":[],"photos":[],"events":[{"status":"requested","note":"","occurredAt":"2026-10-14T02:30:00.000Z"},{"status":"cancelled","note":"Tự nổ máy được","occurredAt":"2026-10-14T02:33:00.000Z"}]}"#)
        try await store.cancelRescue(result.jobID, reason: "Tự nổ máy được")
        #expect(store.rescues.first?.status == "cancelled" && store.rescues.first?.isOpen == false && store.rescues.first?.events.last?.note == "Tự nổ máy được")
    }

    @Test func customerApprovesTheRescueQuoteAndAcceptsTheWork() async throws {
        let store = makeStore()
        let job = "8f1d6a2e-8888-4c4c-9a9a-000000000008"
        func rescue(_ status: String, _ extra: String = "") -> String {
            #"{"id":"\#(job)","vehicleId":"8f1d6a2e-1111-4c4c-9a9a-000000000001","problem":"battery","status":"\#(status)","createdAt":"2026-10-14T02:30:00.000Z","estimateVnd":350000,"afterHours":false,"distanceKm":0,"branch":null,"technician":{"displayName":"Minh"},"parts":[],"photos":[],"events":[{"status":"requested","note":"","occurredAt":"2026-10-14T02:30:00.000Z"},{"status":"\#(status)","note":"Đã thay ắc quy","occurredAt":"2026-10-14T03:00:00.000Z"}],"etaMinutes":null,"currentQuote":{"version":2,"status":"sent","lines":[{"kind":"labor","title":"Công","quantity":1,"unitPriceVnd":200000},{"kind":"part","title":"Ắc quy 45Ah","quantity":1,"unitPriceVnd":1500000}],"totalVnd":1700000,"note":""},"amountDueVnd":0,"paidVnd":0,"paymentStatus":"paid"\#(extra)}"#
        }
        StubServer.routes = [
            "POST /auth/dev": (200, #"{"token":"t0k3n","user":{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"","role":"customer"}}"#),
            "GET /me": (200, #"{"id":"8f1d6a2e-2222-4c4c-9a9a-000000000002","email":"an@example.com","displayName":"","role":"customer"}"#),
            "GET /vehicles": (200, "[]"), "GET /bookings": (200, "[]"), "GET /rescue/requests": (200, "[\(rescue("quote_sent"))]"),
            "POST /rescue/requests/\(job)/quote/decision": (200, rescue("in_progress")),
            "POST /rescue/requests/\(job)/acceptance": (200, rescue("completed")),
        ]
        try await store.signIn(email: "an@example.com")
        let sent = try #require(store.rescues.first)
        #expect(sent.quote?.totalVND == 1_700_000 && sent.quote?.lines.last?.totalVND == 1_500_000 && sent.status == "quote_sent")
        try await store.decideRescueQuote(sent.id, approve: true)
        #expect(StubServer.requests.last?.httpMethod == "POST" && StubServer.requests.last?.url?.path() == "/rescue/requests/\(job)/quote/decision")
        #expect(store.rescues.first?.status == "in_progress")
        StubServer.routes["POST /rescue/requests/\(job)/acceptance"] = (200, rescue("awaiting_acceptance"))
        try await store.acceptRescue(sent.id, accept: false, note: "Đèn vẫn sáng")
        #expect(store.rescues.first?.resultNote == "Đã thay ắc quy" && store.rescues.first?.isOpen == true)
    }

    @Test func enumsUseServerNames() {
        // The API takes case names, not the Vietnamese raw values the app displays.
        #expect(RescueProblem.wontStart.apiName == "wontStart")
        #expect(VehicleType.motorcycle.apiName == "motorcycle" && PropulsionType.gasoline.apiName == "gasoline" && CarSegment.suv.apiName == "suv")
        #expect(Severity(apiName: "critical") == .critical && Severity(apiName: "nope") == nil)
        let posted = APIVehicle(Vehicle(ownerID: UUID(), plateNumber: "X", manufacturer: "Kia", model: "K3", modelYear: 2024, vehicleType: .car, propulsionType: .hybrid, odometer: 5, carSegment: .cd))
        #expect(posted.vehicleType == "car" && posted.propulsionType == "hybrid" && posted.carSegment == "cd" && posted.id == nil)
    }
}
