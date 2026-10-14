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
        #expect(StubServer.requests.last?.value(forHTTPHeaderField: "Authorization") == "Bearer t0k3n")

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
            "GET /vehicles": (200, "[]"), "GET /bookings": (200, "[]"), "DELETE /me": (204, ""),
        ]
        let store = makeStore()
        try await store.signIn(email: "an@example.com")
        try await store.updateDisplayName(" An ")
        #expect(store.account?.displayName == "An")
        try await store.deleteAccount()
        #expect(store.session == .signedOut && store.account == nil)
        #expect(StubServer.requests.last?.httpMethod == "DELETE")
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
            "GET /vehicles": (200, "[]"), "GET /bookings": (200, "[]"),
        ]
        try await store.signIn(email: "an@example.com") // without a session the store prices offline and never calls the server
        StubServer.routes["POST /rescue/requests"] = (201, #"{"id":"8f1d6a2e-8888-4c4c-9a9a-000000000008","status":"requested","createdAt":"2026-10-14T02:30:00.000Z","estimateVnd":750000,"afterHours":true,"distanceKm":4.3,"branch":{"id":"q10","name":"iVehicle Quận 10"}}"#)
        let result = try await store.requestRescue(vehicleID: UUID(uuidString: vehicleID)!, problem: .towing, latitude: 10.7725, longitude: 106.698, distanceKM: 0)
        #expect(result.estimate == 750_000)
        #expect(result.branchName == "iVehicle Quận 10")
        #expect(StubServer.requests.last?.url?.path() == "/rescue/requests")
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
