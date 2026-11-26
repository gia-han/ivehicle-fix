import Foundation
import Observation
#if canImport(iVehicleDomain) // separate module only in the SwiftPM build
import iVehicleDomain
#endif

struct AppError: LocalizedError { let errorDescription: String? }

struct ChatMessage: Identifiable, Equatable, Sendable {
    enum Role: String, Sendable { case user, assistant }
    var id = UUID()
    let role: Role
    let text: String
}

/// App state. With an `api` it mirrors the server (the JSON file is then only an offline cache);
/// without one it runs the bundled offline demo.
/// Where a tapped push notification takes the user.
enum PushTarget: Hashable, Identifiable, Sendable {
    case rescue(UUID), vehicle(UUID)
    var id: Self { self }
}

@MainActor @Observable
final class AppStore {
    enum Session { case signedOut, signedIn }
    var session: Session = .signedIn
    var selectedVehicleID: UUID?
    var vehicles: [Vehicle] = []
    var maintenance: [MaintenanceRecord] = []
    var proposals: [RepairProposal] = []
    var expenses: [Expense] = []
    var activities: [ActivityEvent] = []
    var bookings: [Booking] = []
    var rescues: [RescueJob] = []
    // shortcut: demo catalogue, replace with the REST repository once the API exists.
    // Prices: mid-points of market ranges checked 10/2026 — see docs/PRICING_SOURCES.md.
    let packages: [ServicePackage] = {
        let levels = [
            ("5k", "Bảo dưỡng cấp nhỏ (5.000 km)", "Thay dầu động cơ; kiểm tra phanh, lốp, ắc quy, đèn và các mức dầu, nước. Áp dụng cho mốc 5.000, 15.000, 25.000 km…"),
            ("10k", "Bảo dưỡng cấp trung bình (10.000 km)", "Thay dầu và lọc dầu động cơ, vệ sinh lọc gió, kiểm tra tổng quát. Áp dụng cho mốc 10.000, 30.000, 50.000 km…"),
            ("20k", "Bảo dưỡng cấp trung bình lớn (20.000 km)", "Thay dầu, lọc dầu, lọc gió động cơ và lọc gió điều hòa. Áp dụng cho mốc 20.000, 60.000, 100.000 km."),
            ("40k", "Bảo dưỡng cấp lớn (40.000 km)", "Như cấp trung bình lớn, thêm dầu hộp số, dầu phanh, lọc nhiên liệu và kiểm tra dây curoa. Áp dụng cho mốc 40.000, 80.000 km.")
        ]
        let carPrices: [(ServiceClass, [Decimal])] = [
            (.carAB, [650_000, 1_300_000, 1_750_000, 5_250_000]),
            (.carCD, [1_200_000, 1_700_000, 3_400_000, 5_650_000]),
            (.carSUV, [2_600_000, 3_800_000, 7_550_000, 12_750_000])
        ]
        let cars = carPrices.flatMap { serviceClass, prices in
            zip(levels, prices).map { level, price in ServicePackage(id: "\(serviceClass.rawValue)-\(level.0)", title: level.1, detail: level.2, priceVND: price, serviceClass: serviceClass) }
                // shortcut: no Vietnamese market price found for a diagnostic scan; 450.000 đ is a placeholder until a branch quotes it
                + [ServicePackage(id: "\(serviceClass.rawValue)-engine", title: "Kiểm tra động cơ", detail: "Đọc lỗi bằng máy chẩn đoán, kiểm tra hệ thống đánh lửa và nhiên liệu.", priceVND: 450_000, serviceClass: serviceClass)]
        }
        return cars + [
            ServicePackage(id: "motorbike-oil", title: "Thay nhớt", detail: "Thay nhớt động cơ (đã gồm nhớt phổ thông), kiểm tra nhanh phanh, lốp, đèn. Nên làm mỗi 1.500–2.000 km.", priceVND: 200_000, serviceClass: .motorbike),
            ServicePackage(id: "motorbike-basic", title: "Bảo dưỡng cơ bản", detail: "Thay nhớt, vệ sinh lọc gió, chỉnh phanh và xích/dây curoa, kiểm tra bugi, ắc quy.", priceVND: 400_000, serviceClass: .motorbike),
            ServicePackage(id: "motorbike-full", title: "Bảo dưỡng tổng quát", detail: "Bảo dưỡng 14 bước: vệ sinh kim phun/bình xăng con, nồi (xe ga), họng ga, thay nhớt và kiểm tra toàn bộ.", priceVND: 650_000, serviceClass: .motorbike),
            ServicePackage(id: "e-motorbike-check", title: "Kiểm tra định kỳ xe điện", detail: "Kiểm tra pin, động cơ, phanh, lốp và hệ thống điện. Chưa gồm phụ tùng thay thế (má phanh, lốp…).", priceVND: 60_000, serviceClass: .electricMotorbike)
        ]
    }()
    func packages(for vehicle: Vehicle) -> [ServicePackage] { packages.filter { $0.serviceClass == vehicle.serviceClass } }
    // shortcut: temporary branches placed near each district centre (may be ~3 km off); replace with the real shop addresses and coordinates
    let branches: [ServiceBranch] = [
        .init(id: "q7", name: "iVehicle Quận 7", address: "Quận 7, TP.HCM (vị trí tạm)", openingHour: 8, closingHour: 18, latitude: 10.7340, longitude: 106.7215),
        .init(id: "q10", name: "iVehicle Quận 10", address: "Quận 10, TP.HCM (vị trí tạm)", openingHour: 8, closingHour: 18, latitude: 10.7726, longitude: 106.6680),
        .init(id: "binh-tan", name: "iVehicle Bình Tân", address: "Quận Bình Tân, TP.HCM (vị trí tạm)", openingHour: 8, closingHour: 18, latitude: 10.7652, longitude: 106.6039),
        .init(id: "phu-nhuan", name: "iVehicle Phú Nhuận", address: "Quận Phú Nhuận, TP.HCM (vị trí tạm)", openingHour: 8, closingHour: 18, latitude: 10.7995, longitude: 106.6804),
        .init(id: "thu-duc", name: "iVehicle Thủ Đức", address: "TP. Thủ Đức, TP.HCM (vị trí tạm)", openingHour: 8, closingHour: 18, latitude: 10.8500, longitude: 106.7718)
    ]
    var offline = false
    var lastUpdated = Date.now
    /// Last failed user action; RootView shows it as an alert.
    var errorMessage: String?
    private(set) var api: APIClient?
    private(set) var account: APIUser?
    private var token: String?
    /// Sign-in and RootView both trigger a refresh; only one runs at a time.
    private var refreshing = false
    private let keychain: KeychainTokenStore?
    private let storeURL: URL?

    /// Everything the user can change, saved as JSON on the phone. Enum raw values are part of this format.
    private struct Snapshot: Codable { var selectedVehicleID: UUID?; var vehicles: [Vehicle]; var maintenance: [MaintenanceRecord]; var proposals: [RepairProposal]; var expenses: [Expense]; var activities: [ActivityEvent]; var bookings: [Booking]; var rescues: [RescueJob]? } // optional: caches saved before rescue tracking still load
    static var defaultURL: URL { URL.applicationSupportDirectory.appending(path: "iVehicle/store.json") }

    /// `storeURL` nil keeps data in memory only (tests, previews).
    init(storeURL: URL? = nil, api: APIClient? = nil, keychain: KeychainTokenStore? = nil) {
        self.storeURL = storeURL; self.api = api; self.keychain = keychain
        token = keychain?.load()
        session = api == nil || token != nil ? .signedIn : .signedOut
        if loadCache() { return }
        if api == nil { seedDemo() }
    }

    var isConnected: Bool { api != nil }
    /// Set when the user taps a push notification; RootView opens it.
    var pushTarget: PushTarget?
    /// This iPhone's APNs token (hex), once iOS hands it over.
    private(set) var deviceToken: String?
    var selectedVehicle: Vehicle? { vehicles.first { $0.id == selectedVehicleID } ?? vehicles.first }
    var nextBooking: Booking? { bookings.filter { $0.startsAt > .now && $0.status != "cancelled" }.min { $0.startsAt < $1.startsAt } }

    /// Latest record of each maintenance item; older ones of the same item no longer drive the schedule.
    func currentMaintenance(for vehicleID: UUID?) -> [MaintenanceRecord] {
        Dictionary(grouping: maintenance.filter { $0.vehicleID == vehicleID }) { $0.title.trimmingCharacters(in: .whitespaces).lowercased() }
            .compactMap { $0.value.max { $0.performedAt < $1.performedAt } }
            .sorted { $0.performedAt > $1.performedAt }
    }

    /// Runs a user action; a failure becomes `errorMessage` instead of being lost.
    @discardableResult func attempt(_ action: () async throws -> Void) async -> Bool {
        do { try await action(); return true } catch { errorMessage = error.localizedDescription; return false }
    }

    // MARK: Session

    func signIn(email: String) async throws {
        guard let api else { session = .signedIn; return }
        try await finishSignIn(api.send("POST", "auth/dev", token: nil, body: ["email": email]))
    }
    func signInWithApple(identityToken: String, displayName: String) async throws {
        guard let api else { return }
        try await finishSignIn(api.send("POST", "auth/apple", token: nil, body: ["identityToken": identityToken, "displayName": displayName]))
    }
    private func finishSignIn(_ signedIn: APISession) async {
        token = signedIn.token; keychain?.save(signedIn.token); account = signedIn.user; session = .signedIn
        if let deviceToken { await registerDevice(deviceToken) } // a new account on this phone takes over its notifications
        await refresh()
    }
    func signOut() {
        // This phone stops getting the account's notifications; best effort, sign-out never waits on the network.
        if let api, let token, let deviceToken { Task { try? await api.perform("DELETE", "me/devices/\(deviceToken)", token: token) } }
        keychain?.delete(); token = nil; account = nil; session = .signedOut
        guard api != nil else { return }
        // Server data must not outlive the session on this phone.
        vehicles = []; maintenance = []; proposals = []; expenses = []; activities = []; bookings = []; rescues = []; selectedVehicleID = nil
        if let storeURL { try? FileManager.default.removeItem(at: storeURL) }
    }
    /// Leave the server and use the bundled demo (e.g. when the dev server isn't running).
    func useOfflineDemo() { keychain?.delete(); token = nil; api = nil; seedDemo(); session = .signedIn }

    // MARK: Push notifications

    /// Tells the server where to push this account's notifications (sandbox for Xcode builds, production for TestFlight/App Store).
    func registerDevice(_ hexToken: String) async {
        deviceToken = hexToken
        guard let api, let token else { return }
        #if DEBUG
        let environment = "sandbox"
        #else
        let environment = "production"
        #endif
        try? await api.perform("POST", "me/devices", token: token, body: ["token": hexToken, "environment": environment])
    }

    /// A tapped notification: reload, then open the rescue job or the vehicle it is about. Local reminders carry no `kind`.
    func openPush(_ info: [String: String]) {
        guard let kind = info["kind"] else { return }
        if kind == "rescue", let id = info["jobId"].flatMap(UUID.init(uuidString:)) { pushTarget = .rescue(id) }
        else if let id = info["vehicleId"].flatMap(UUID.init(uuidString:)) { pushTarget = .vehicle(id) }
        Task { await refresh() }
    }

    /// Reloads everything from the server; on network failure keeps the cache and flags `offline`.
    func refresh() async {
        guard let api, let token, !refreshing else { return }
        refreshing = true; defer { refreshing = false }
        do {
            let me: APIUser = try await api.send("GET", "me", token: token)
            let remote: [APIVehicle] = try await api.send("GET", "vehicles", token: token)
            var newMaintenance: [MaintenanceRecord] = [], newProposals: [RepairProposal] = [], newExpenses: [Expense] = [], newActivities: [ActivityEvent] = []
            // shortcut: 4 requests per vehicle; add a combined endpoint if people own many vehicles
            for id in remote.compactMap { $0.id?.uuidString.lowercased() } {
                newMaintenance += try await api.send("GET", "vehicles/\(id)/maintenance", token: token, as: [APIMaintenance].self).map(\.domain)
                newProposals += try await api.send("GET", "vehicles/\(id)/proposals", token: token, as: [APIProposal].self).map(\.domain)
                newExpenses += try await api.send("GET", "vehicles/\(id)/expenses", token: token, as: [APIExpense].self).map(\.domain)
                newActivities += try await api.send("GET", "vehicles/\(id)/activities", token: token, as: [APIActivity].self).map(\.domain)
            }
            let remoteBookings: [APIBooking] = try await api.send("GET", "bookings", token: token)
            let remoteRescues: [APIRescue] = try await api.send("GET", "rescue/requests", token: token)
            account = me
            vehicles = remote.map { $0.domain(ownerID: me.id) }
            maintenance = newMaintenance; proposals = newProposals; expenses = newExpenses
            activities = newActivities.sorted { $0.occurredAt > $1.occurredAt }
            bookings = remoteBookings.map { $0.domain(packages: packages, branches: branches) }
            rescues = remoteRescues.map(\.domain)
            if !vehicles.contains(where: { $0.id == selectedVehicleID }) { selectedVehicleID = (vehicles.first(where: \.isPrimary) ?? vehicles.first)?.id }
            offline = false; lastUpdated = .now
            try? save()
        } catch let error as APIError where error.status == 401 {
            signOut(); errorMessage = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
        } catch {
            offline = true
        }
    }

    /// Reminders for every vehicle's current maintenance items; RootView hands them to the notification scheduler.
    var maintenanceReminders: [MaintenanceReminder] {
        MaintenanceReminderPlanner.plan(records: vehicles.flatMap { currentMaintenance(for: $0.id) }, vehicles: vehicles)
    }

    // MARK: Account

    func updateDisplayName(_ name: String) async throws {
        guard let api, let token else { return }
        account = try await api.send("PATCH", "me", token: token, body: ["displayName": name.trimmingCharacters(in: .whitespaces)], as: APIUser.self)
    }

    /// Saves the number the assigned technician calls; "" removes it. Pass `PhoneNumber.normalized` output.
    func updatePhone(_ phone: String) async throws {
        guard let api, let token else { return }
        account = try await api.send("PATCH", "me", token: token, body: ["phone": phone], as: APIUser.self)
    }

    /// Deletes the account and all its data on the server, then signs out.
    func deleteAccount() async throws {
        guard let api, let token else { return }
        try await api.perform("DELETE", "me", token: token)
        signOut()
    }

    // MARK: Actions (server first when connected, then local state)

    func deleteVehicle(_ id: UUID) async throws {
        if let api, let token { try await api.perform("DELETE", "vehicles/\(id.uuidString.lowercased())", token: token) }
        vehicles.removeAll { $0.id == id }
        maintenance.removeAll { $0.vehicleID == id }; proposals.removeAll { $0.vehicleID == id }; expenses.removeAll { $0.vehicleID == id }
        activities.removeAll { $0.vehicleID == id }; bookings.removeAll { $0.vehicleID == id }
        if selectedVehicleID == id { selectedVehicleID = (vehicles.first(where: \.isPrimary) ?? vehicles.first)?.id }
        lastUpdated = .now
    }

    /// Changing segment changes the price list, so it is a server-side edit too.
    func updateCarSegment(_ id: UUID, to segment: CarSegment) async throws {
        guard let index = vehicles.firstIndex(where: { $0.id == id }), vehicles[index].vehicleType == .car else { return }
        if let api, let token { try await api.perform("PATCH", "vehicles/\(id.uuidString.lowercased())", token: token, body: ["carSegment": segment.apiName]) }
        vehicles[index].carSegment = segment; vehicles[index].updatedAt = .now
    }

    func addVehicle(_ vehicle: Vehicle) async throws {
        var added = vehicle
        if let api, let token { added = try await api.send("POST", "vehicles", token: token, body: APIVehicle(vehicle), as: APIVehicle.self).domain(ownerID: account?.id ?? vehicle.ownerID) }
        vehicles.append(added); selectedVehicleID = added.id; lastUpdated = .now
    }

    func setPrimary(_ id: UUID) async throws {
        if let api, let token { try await api.perform("PATCH", "vehicles/\(id.uuidString.lowercased())", token: token, body: ["isPrimary": true]) }
        for index in vehicles.indices { vehicles[index].isPrimary = vehicles[index].id == id }
        selectedVehicleID = id
    }

    /// ODO only moves forward.
    func updateOdometer(_ vehicleID: UUID, to kilometres: Int) async throws {
        guard let index = vehicles.firstIndex(where: { $0.id == vehicleID }) else { return }
        guard kilometres >= vehicles[index].odometer else { throw AppError(errorDescription: "ODO mới không được nhỏ hơn \(vehicles[index].odometer.formatted()) km.") }
        if let api, let token { try await api.perform("PATCH", "vehicles/\(vehicleID.uuidString.lowercased())", token: token, body: ["odometer": kilometres]) }
        vehicles[index].odometer = kilometres; vehicles[index].updatedAt = .now; lastUpdated = .now
    }

    func addMaintenance(_ record: MaintenanceRecord) async throws {
        var saved = record
        if let api, let token {
            struct Body: Encodable { let title: String; let performedAt: Date; let odometer: Int; let intervalDays: Int; let intervalKm: Int; let costVnd: Int }
            let body = Body(title: record.title, performedAt: record.performedAt, odometer: record.odometer, intervalDays: record.intervalDays, intervalKm: record.intervalKilometres, costVnd: NSDecimalNumber(decimal: record.costVND).intValue)
            saved = try await api.send("POST", "vehicles/\(record.vehicleID.uuidString.lowercased())/maintenance", token: token, body: body, as: APIMaintenance.self).domain
        }
        maintenance.append(saved)
        if saved.costVND > 0 { expenses.append(.init(vehicleID: saved.vehicleID, title: saved.title, amountVND: saved.costVND, date: saved.performedAt)) }
        activities.insert(.init(vehicleID: saved.vehicleID, kind: .maintenance, title: saved.title, detail: "\(saved.odometer.formatted()) km", occurredAt: saved.performedAt), at: 0)
        if let index = vehicles.firstIndex(where: { $0.id == saved.vehicleID }), saved.odometer > vehicles[index].odometer { vehicles[index].odometer = saved.odometer; vehicles[index].updatedAt = .now }
        lastUpdated = .now
    }

    func decide(_ id: UUID, _ decision: RepairProposal.Decision) async throws {
        guard let index = proposals.firstIndex(where: { $0.id == id }) else { return }
        if let api, let token { proposals[index] = try await api.send("POST", "proposals/\(id.uuidString.lowercased())/decision", token: token, body: ["decision": decision.rawValue], as: APIProposal.self).domain }
        else { proposals[index].decision = decision }
        activities.insert(.init(vehicleID: proposals[index].vehicleID, kind: .repair, title: decision == .approved ? "Đã phê duyệt" : "Đã từ chối", detail: proposals[index].component), at: 0)
    }

    /// The server sets the price and code and rejects slots outside opening hours.
    @discardableResult func book(vehicleID: UUID, package: ServicePackage, branch: ServiceBranch, startsAt: Date) async throws -> Booking {
        let booking: Booking
        if let api, let token {
            struct Body: Encodable { let vehicleId: UUID; let packageId: String; let branchId: String; let startsAt: Date }
            booking = try await api.send("POST", "bookings", token: token, body: Body(vehicleId: vehicleID, packageId: package.id, branchId: branch.id, startsAt: startsAt), as: APIBooking.self).domain(packages: packages, branches: branches)
        } else {
            booking = Booking(code: "IV-\(Calendar.current.component(.year, from: startsAt))-\(Int.random(in: 100...999))", vehicleID: vehicleID, package: package, branch: branch, startsAt: startsAt)
        }
        bookings.append(booking)
        activities.insert(.init(vehicleID: vehicleID, kind: .maintenance, title: "Đã đặt lịch \(booking.code)", detail: "\(package.title) · \(branch.name)"), at: 0)
        lastUpdated = .now
        return booking
    }

    func cancelBooking(_ id: UUID) async throws {
        guard let index = bookings.firstIndex(where: { $0.id == id }) else { return }
        if let api, let token { try await api.perform("POST", "bookings/\(id.uuidString.lowercased())/cancel", token: token) }
        bookings[index].status = "cancelled"
        activities.insert(.init(vehicleID: bookings[index].vehicleID, kind: .maintenance, title: "Đã hủy lịch \(bookings[index].code)", detail: bookings[index].package.title), at: 0)
    }

    /// Sends a rescue request and starts tracking it; returns the price the server (or, offline, the app) settled on and the branch the car is towed to.
    func requestRescue(vehicleID: UUID, problem: RescueProblem, latitude: Double?, longitude: Double?, distanceKM: Decimal) async throws -> (estimate: Decimal, branchName: String?, jobID: UUID) {
        let job: RescueJob
        if let api, let token {
            struct Body: Encodable { let vehicleId: UUID; let problem: String; let latitude: Double?; let longitude: Double?; let distanceKm: Double }
            job = try await api.send("POST", "rescue/requests", token: token, body: Body(vehicleId: vehicleID, problem: problem.apiName, latitude: latitude, longitude: longitude, distanceKm: NSDecimalNumber(decimal: distanceKM).doubleValue), as: APIRescue.self).domain
        } else {
            let vehicleType = vehicles.first { $0.id == vehicleID }?.vehicleType ?? .car
            let branch = RescuePricingEngine.needsTowing(problem) ? latitude.flatMap { lat in longitude.flatMap { BranchLocator.nearest(latitude: lat, longitude: $0, in: branches)?.branch } } : nil
            job = RescueJob(vehicleID: vehicleID, problem: problem, estimateVND: RescuePricingEngine.estimate(.init(distanceKM: distanceKM, vehicleType: vehicleType, problem: problem, isAfterHours: RescuePricingEngine.isAfterHours(.now))), branchName: branch?.name, latitude: latitude, longitude: longitude)
        }
        rescues.insert(job, at: 0)
        activities.insert(.init(vehicleID: vehicleID, kind: .rescue, title: "Yêu cầu cứu hộ", detail: job.branchName.map { "\(problem.rawValue) · kéo về \($0)" } ?? problem.rawValue), at: 0)
        return (job.estimateVND, job.branchName, job.id)
    }

    /// Reloads one rescue job (its status and timeline) without a full refresh; used while its screen is open.
    func refreshRescue(_ id: UUID) async {
        guard let api, let token, let index = rescues.firstIndex(where: { $0.id == id }),
              let job = try? await api.send("GET", "rescue/requests/\(id.uuidString.lowercased())", token: token, as: APIRescue.self).domain else { return }
        rescues[index] = job
    }

    /// Keeps rescue jobs current from the server's live stream for as long as the calling task runs; after a drop it catches up, then reconnects.
    private struct Notice: Decodable { let notice: String }
    func followRescues() async {
        while !Task.isCancelled, let api, let token {
            do {
                for try await payload in try await api.events("rescue/stream", token: token) {
                    // The garage changed a booking, quote or service record: reload so the app shows it now.
                    if (try? JSONDecoder().decode(Notice.self, from: payload)) != nil { await refresh(); continue }
                    guard let job = try? APIClient.decoder.decode(APIRescue.self, from: payload).domain else { continue }
                    if let index = rescues.firstIndex(where: { $0.id == job.id }) { rescues[index] = job } else { rescues.insert(job, at: 0) }
                }
            } catch {}
            try? await Task.sleep(for: .seconds(15))
            guard !Task.isCancelled else { return }
            await refresh() // catch up on anything missed while disconnected
        }
    }

    /// A scene photo of a rescue job (JPEG/PNG/HEIC bytes); photos need the session, so they can't load from a plain URL.
    func rescuePhoto(job: UUID, photo: UUID) async throws -> Data {
        guard let api, let token else { throw APIError(status: 0, message: "Cần kết nối máy chủ để xem ảnh") }
        return try await api.data("rescue/requests/\(job.uuidString.lowercased())/photos/\(photo.uuidString.lowercased())", token: token)
    }

    func cancelRescue(_ id: UUID, reason: String = "") async throws {
        guard let index = rescues.firstIndex(where: { $0.id == id }) else { return }
        if let api, let token {
            struct Body: Encodable { let note: String }
            rescues[index] = try await api.send("POST", "rescue/requests/\(id.uuidString.lowercased())/cancel", token: token, body: Body(note: reason), as: APIRescue.self).domain
        } else {
            rescues[index].status = "cancelled"; rescues[index].events.append(.init(status: "cancelled", note: reason))
        }
        activities.insert(.init(vehicleID: rescues[index].vehicleID, kind: .rescue, title: "Đã hủy yêu cầu cứu hộ", detail: reason.isEmpty ? rescues[index].problem.rawValue : reason), at: 0)
    }

    /// Approves or rejects the rescue quote dispatch sent; approving lets the technician start the paid work.
    func decideRescueQuote(_ id: UUID, approve: Bool, note: String = "") async throws {
        try await rescueAction(id, "quote/decision", ["approve": .bool(approve), "note": .string(note)])
    }
    /// Accepts the finished work, or sends it back with what is still wrong.
    func acceptRescue(_ id: UUID, accept: Bool, note: String = "") async throws {
        try await rescueAction(id, "acceptance", ["accept": .bool(accept), "note": .string(note)])
    }
    private enum Field: Encodable { case bool(Bool), int(Int), string(String); func encode(to encoder: Encoder) throws { var c = encoder.singleValueContainer(); switch self { case .bool(let b): try c.encode(b); case .int(let i): try c.encode(i); case .string(let s): try c.encode(s) } } }
    /// Rates a completed job once (1–5 stars); the comment is optional.
    func reviewRescue(_ id: UUID, stars: Int, comment: String) async throws {
        try await rescueAction(id, "review", ["stars": .int(stars), "comment": .string(comment)])
    }

    private func rescueAction(_ id: UUID, _ action: String, _ body: [String: Field]) async throws {
        guard let api, let token else { throw APIError(status: 0, message: "Cần kết nối máy chủ iVehicle") }
        guard let index = rescues.firstIndex(where: { $0.id == id }) else { return }
        rescues[index] = try await api.send("POST", "rescue/requests/\(id.uuidString.lowercased())/\(action)", token: token, body: body, as: APIRescue.self).domain
    }

    /// Asks iVehicle AI. The server adds this vehicle's data and price list and holds the Gemini key; offline it answers with a demo reply.
    func askAI(_ history: [ChatMessage], vehicleID: UUID?) async throws -> String {
        guard let api, let token else {
            let vehicle = vehicles.first { $0.id == vehicleID }.map { "\($0.manufacturer) \($0.model), ODO \($0.odometer.formatted()) km" } ?? "xe của bạn"
            return "Đây là phản hồi demo cho \(vehicle) vì app chưa kết nối máy chủ. Triệu chứng có thể do nhiều nguyên nhân; hãy đặt lịch kiểm tra, và dừng xe nếu có cảnh báo an toàn."
        }
        struct Turn: Encodable { let role: String; let text: String }
        struct Body: Encodable { let vehicleId: UUID?; let messages: [Turn] }
        struct Reply: Decodable { let reply: String }
        let turns = history.suffix(20).map { Turn(role: $0.role.rawValue, text: $0.text) }
        return try await api.send("POST", "ai/chat", token: token, body: Body(vehicleId: vehicleID, messages: turns), as: Reply.self).reply
    }

    // MARK: Local storage

    func save() throws {
        guard let storeURL else { return }
        try FileManager.default.createDirectory(at: storeURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(Snapshot(selectedVehicleID: selectedVehicleID, vehicles: vehicles, maintenance: maintenance, proposals: proposals, expenses: expenses, activities: activities, bookings: bookings, rescues: rescues)).write(to: storeURL, options: [.atomic, .completeFileProtection])
    }

    private func loadCache() -> Bool {
        guard let storeURL, let data = try? Data(contentsOf: storeURL) else { return false }
        do {
            let saved = try JSONDecoder().decode(Snapshot.self, from: data)
            selectedVehicleID = saved.selectedVehicleID; vehicles = saved.vehicles; maintenance = saved.maintenance; proposals = saved.proposals; expenses = saved.expenses; activities = saved.activities; bookings = saved.bookings; rescues = saved.rescues ?? []
            return true
        } catch {
            // Keep the unreadable file so the next save can't overwrite the user's data.
            try? FileManager.default.moveItem(at: storeURL, to: storeURL.appendingPathExtension("unreadable-\(Int(Date.now.timeIntervalSince1970))"))
            return false
        }
    }

    private func seedDemo() {
        let car = Vehicle(ownerID: UUID(), plateNumber: "51A-123.45", vin: "1HGCM82633A004352", manufacturer: "Honda", model: "City RS", modelYear: 2022, vehicleType: .car, propulsionType: .gasoline, odometer: 28_450, isPrimary: true, carSegment: .ab)
        let longAgo = Calendar.current.date(byAdding: .day, value: -120, to: .now) ?? .now
        vehicles = [car]; selectedVehicleID = car.id
        maintenance = [.init(vehicleID: car.id, title: "Dầu động cơ", performedAt: longAgo, odometer: 24_000, intervalDays: 180, intervalKilometres: 5_000, costVND: 650_000)]
        // VAT 8%: reduced rate to 31/12/2026 (NQ 204/2025/QH15), confirm with the garage's accountant
        proposals = [.init(vehicleID: car.id, component: "Bộ phanh trước", condition: "Mòn", severity: .attention, recommendation: "Thay thế", lines: [.init(title: "Má phanh trước chính hãng", kind: .part, unitPriceVND: 750_000), .init(title: "Công thay má phanh", kind: .labor, unitPriceVND: 100_000), .init(title: "VAT 8%", kind: .tax, unitPriceVND: 68_000)])]
        expenses = [.init(vehicleID: car.id, title: "Bảo dưỡng định kỳ", amountVND: 650_000, date: longAgo)]
        activities = [.init(vehicleID: car.id, kind: .maintenance, title: "Bảo dưỡng định kỳ", detail: "Thay dầu động cơ và lọc dầu", occurredAt: longAgo)]
        bookings = []; rescues = []
    }
}
