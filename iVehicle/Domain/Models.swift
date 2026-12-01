import Foundation

public enum VehicleType: String, Codable, CaseIterable, Sendable { case car = "Ô tô", motorcycle = "Xe máy", electric = "Xe điện" }
public enum PropulsionType: String, Codable, CaseIterable, Sendable { case gasoline = "Xăng", diesel = "Dầu", hybrid = "Hybrid", electric = "Điện" }
public enum ServiceStatus: String, Codable, CaseIterable, Sendable {
    case requested = "Đã yêu cầu", confirmed = "Đã xác nhận", received = "Đã nhận xe", diagnosing = "Đang chẩn đoán"
    case awaitingApproval = "Chờ phê duyệt", approved = "Đã phê duyệt", repairing = "Đang sửa", ready = "Sẵn sàng", completed = "Hoàn tất", cancelled = "Đã hủy"
}
public enum Severity: String, Codable, CaseIterable, Sendable { case good = "Tốt", monitor = "Theo dõi", attention = "Cần chú ý", critical = "Khẩn cấp" }

public enum CarSegment: String, Codable, CaseIterable, Sendable { case ab = "Hạng A–B", cd = "Hạng C–D", suv = "SUV & xe sang" }

/// Which price list applies to a vehicle.
public enum ServiceClass: String, Codable, CaseIterable, Sendable {
    case motorbike, electricMotorbike, carAB, carCD, carSUV
    public var title: String { switch self { case .motorbike: "Xe máy xăng"; case .electricMotorbike: "Xe máy điện"; case .carAB: "Ô tô hạng A–B"; case .carCD: "Ô tô hạng C–D"; case .carSUV: "SUV & xe sang" } }
}

public struct Vehicle: Identifiable, Codable, Hashable, Sendable {
    public var id: UUID; public var ownerID: UUID; public var plateNumber: String; public var vin: String
    public var manufacturer: String; public var model: String; public var modelYear: Int; public var vehicleType: VehicleType
    public var propulsionType: PropulsionType; public var registrationDate: Date?; public var registrationExpiry: Date?
    public var insuranceExpiry: Date?; public var odometer: Int; public var imageName: String?; public var isPrimary: Bool
    public var createdAt: Date; public var updatedAt: Date
    /// Cars only; optional so vehicles saved before it existed still decode (treated as A–B).
    public var carSegment: CarSegment?
    public var serviceClass: ServiceClass {
        switch vehicleType {
        case .car: switch carSegment ?? .ab { case .ab: .carAB; case .cd: .carCD; case .suv: .carSUV }
        case .motorcycle: propulsionType == .electric ? .electricMotorbike : .motorbike
        case .electric: .electricMotorbike // VehicleType.electric is an electric two-wheeler
        }
    }

    public init(id: UUID = UUID(), ownerID: UUID, plateNumber: String, vin: String = "", manufacturer: String, model: String, modelYear: Int, vehicleType: VehicleType, propulsionType: PropulsionType, registrationDate: Date? = nil, registrationExpiry: Date? = nil, insuranceExpiry: Date? = nil, odometer: Int, imageName: String? = nil, isPrimary: Bool = false, createdAt: Date = .now, updatedAt: Date = .now, carSegment: CarSegment? = nil) {
        self.id = id; self.ownerID = ownerID; self.plateNumber = plateNumber; self.vin = vin; self.manufacturer = manufacturer; self.model = model; self.modelYear = modelYear; self.vehicleType = vehicleType; self.propulsionType = propulsionType; self.registrationDate = registrationDate; self.registrationExpiry = registrationExpiry; self.insuranceExpiry = insuranceExpiry; self.odometer = odometer; self.imageName = imageName; self.isPrimary = isPrimary; self.createdAt = createdAt; self.updatedAt = updatedAt; self.carSegment = carSegment
    }
}

public struct MaintenanceRecord: Identifiable, Codable, Hashable, Sendable {
    public var id: UUID; public var vehicleID: UUID; public var title: String; public var performedAt: Date
    public var odometer: Int; public var intervalDays: Int; public var intervalKilometres: Int; public var costVND: Decimal
    public init(id: UUID = UUID(), vehicleID: UUID, title: String, performedAt: Date, odometer: Int, intervalDays: Int, intervalKilometres: Int, costVND: Decimal) { self.id = id; self.vehicleID = vehicleID; self.title = title; self.performedAt = performedAt; self.odometer = odometer; self.intervalDays = intervalDays; self.intervalKilometres = intervalKilometres; self.costVND = costVND }
}

public struct MaintenanceDue: Equatable, Sendable { public let nextDate: Date; public let nextOdometer: Int; public let remainingDays: Int; public let remainingKilometres: Int; public var isOverdue: Bool { remainingDays < 0 || remainingKilometres < 0 } }

public struct QuoteLine: Identifiable, Codable, Hashable, Sendable {
    public enum Kind: String, Codable, Sendable { case part, labor, serviceFee, tax }
    public var id: UUID; public var title: String; public var kind: Kind; public var quantity: Decimal; public var unitPriceVND: Decimal
    public init(id: UUID = UUID(), title: String, kind: Kind, quantity: Decimal = 1, unitPriceVND: Decimal) { self.id = id; self.title = title; self.kind = kind; self.quantity = quantity; self.unitPriceVND = unitPriceVND }
    public var total: Decimal { quantity * unitPriceVND }
}

public struct RepairProposal: Identifiable, Codable, Hashable, Sendable {
    public enum Decision: String, Codable, Sendable { case pending, approved, declined }
    public var id: UUID; public var vehicleID: UUID; public var component: String; public var condition: String; public var severity: Severity
    public var recommendation: String; public var lines: [QuoteLine]; public var decision: Decision
    public init(id: UUID = UUID(), vehicleID: UUID, component: String, condition: String, severity: Severity, recommendation: String, lines: [QuoteLine], decision: Decision = .pending) { self.id = id; self.vehicleID = vehicleID; self.component = component; self.condition = condition; self.severity = severity; self.recommendation = recommendation; self.lines = lines; self.decision = decision }
    public var total: Decimal { lines.reduce(0) { $0 + $1.total } }
}

public struct Expense: Identifiable, Codable, Hashable, Sendable { public var id = UUID(); public var vehicleID: UUID; public var title: String; public var amountVND: Decimal; public var date: Date; public init(vehicleID: UUID, title: String, amountVND: Decimal, date: Date = .now) { self.vehicleID = vehicleID; self.title = title; self.amountVND = amountVND; self.date = date } }

public enum RescueProblem: String, Codable, CaseIterable, Sendable { case wontStart = "Xe không khởi động", battery = "Ắc quy", flatTire = "Lốp xịt", outOfFuel = "Hết nhiên liệu", evDepleted = "Hết pin EV", accident = "Tai nạn", towing = "Kéo xe", locked = "Khóa xe", other = "Khác" }
/// Same rule as the server's `PATCH /me`: 0 or +84, then 9–10 digits.
public enum PhoneNumber {
    /// Drops spaces, dots and dashes; nil when what is left is not a Vietnamese number.
    public static func normalized(_ input: String) -> String? {
        let digits = input.filter { !" .-()".contains($0) }
        return digits.wholeMatch(of: #/(0|\+84)[0-9]{9,10}/#) != nil ? digits : nil
    }
}

/// A rescue request as dispatch and the technician move it along; `events` is its timeline, oldest first.
/// `status` is the server's: requested, assigned, en_route, on_site, quote_review, quote_sent, in_progress, awaiting_acceptance, completed, unresolved, cancelled.
public struct RescueJob: Identifiable, Codable, Hashable, Sendable {
    public struct Event: Codable, Hashable, Sendable { public var status: String; public var note: String; public var occurredAt: Date; public init(status: String, note: String = "", occurredAt: Date = .now) { self.status = status; self.note = note; self.occurredAt = occurredAt } }
    public var id: UUID; public var vehicleID: UUID; public var problem: RescueProblem; public var status: String; public var estimateVND: Decimal
    public struct Part: Codable, Hashable, Sendable { public var name: String; public var quantity: Int; public var totalVND: Decimal; public init(name: String, quantity: Int, totalVND: Decimal) { self.name = name; self.quantity = quantity; self.totalVND = totalVND } }
    /// The van coming to help; the server only sends it while the technician is on the way or on site.
    public struct Van: Codable, Hashable, Sendable { public var name: String; public var plateNumber: String; public var latitude: Double?; public var longitude: Double?; public var locatedAt: Date?; public init(name: String, plateNumber: String, latitude: Double?, longitude: Double?, locatedAt: Date?) { self.name = name; self.plateNumber = plateNumber; self.latitude = latitude; self.longitude = longitude; self.locatedAt = locatedAt } }
    public var branchName: String?; public var technicianName: String?; public var createdAt: Date; public var events: [Event]
    // Optional so jobs saved before field work existed still decode.
    public var latitude: Double?; public var longitude: Double?; public var parts: [Part]?; public var photoIDs: [UUID]?; public var rescueVehicle: Van?
    /// The quote dispatch sent (or the one the customer already decided); its lines are what the customer pays for.
    public struct Quote: Codable, Hashable, Sendable {
        public struct Line: Codable, Hashable, Sendable { public var kind: String; public var title: String; public var quantity: Int; public var totalVND: Decimal; public init(kind: String, title: String, quantity: Int, totalVND: Decimal) { self.kind = kind; self.title = title; self.quantity = quantity; self.totalVND = totalVND } }
        public var version: Int; public var status: String; public var lines: [Line]; public var totalVND: Decimal; public var note: String
        public init(version: Int, status: String, lines: [Line], totalVND: Decimal, note: String = "") { self.version = version; self.status = status; self.lines = lines; self.totalVND = totalVND; self.note = note }
    }
    // Optional: added with the full field workflow; older cached jobs decode without them.
    public var etaMinutes: Int?; public var quote: Quote?; public var amountDueVND: Decimal?; public var paidVND: Decimal?; public var paymentStatus: String?
    /// The technician's number; the server sends it only while the job runs.
    public var technicianPhone: String?
    /// The owner's rating once the job is completed (1–5); nil until they rate it.
    public var reviewStars: Int?
    public init(id: UUID = UUID(), vehicleID: UUID, problem: RescueProblem, status: String = "requested", estimateVND: Decimal, branchName: String? = nil, technicianName: String? = nil, createdAt: Date = .now, events: [Event]? = nil,
                latitude: Double? = nil, longitude: Double? = nil, parts: [Part]? = nil, photoIDs: [UUID]? = nil, rescueVehicle: Van? = nil) {
        self.id = id; self.vehicleID = vehicleID; self.problem = problem; self.status = status; self.estimateVND = estimateVND; self.branchName = branchName; self.technicianName = technicianName; self.createdAt = createdAt
        self.events = events ?? [Event(status: status, occurredAt: createdAt)]
        self.latitude = latitude; self.longitude = longitude; self.parts = parts; self.photoIDs = photoIDs; self.rescueVehicle = rescueVehicle
    }
    public var isOpen: Bool { !["completed", "cancelled", "unresolved"].contains(status) }
    /// The ETA only while the van's position is recent; an old position would make it a guess shown as fact.
    public func liveEtaMinutes(now: Date = .now, maxAge: TimeInterval = 15 * 60) -> Int? {
        guard let eta = etaMinutes, let at = rescueVehicle?.locatedAt, now.timeIntervalSince(at) <= maxAge else { return nil }
        return eta
    }
    /// The five milestones the customer follows; dispatch's quote review counts as still on site, hand-over as reaching "Xong".
    public static let milestones = ["Đang tới", "Đã tới", "Báo giá", "Đang sửa", "Xong"]
    /// Last milestone reached, -1 before the technician sets off.
    public var milestone: Int {
        switch status {
        case "en_route": 0; case "on_site", "quote_review": 1; case "quote_sent": 2; case "in_progress": 3
        case "awaiting_acceptance", "completed": 4; default: -1
        }
    }
    /// The technician's hand-over report, shown when the customer is asked to accept the work.
    public var resultNote: String? { events.last { $0.status == "awaiting_acceptance" }?.note }
    /// Same rule as the server: the owner can cancel until a technician is on the way.
    public var canCancel: Bool { status == "requested" || status == "assigned" }
}
public struct RescuePriceInput: Sendable { public var distanceKM: Decimal; public var vehicleType: VehicleType; public var problem: RescueProblem; public var isAfterHours: Bool; public init(distanceKM: Decimal, vehicleType: VehicleType, problem: RescueProblem, isAfterHours: Bool) { self.distanceKM = distanceKM; self.vehicleType = vehicleType; self.problem = problem; self.isAfterHours = isAfterHours } }

public struct ActivityEvent: Identifiable, Codable, Hashable, Sendable { public enum Kind: String, Codable, CaseIterable, Sendable { case maintenance, repair, rescue, payment, ai }; public var id = UUID(); public var vehicleID: UUID; public var kind: Kind; public var title: String; public var detail: String; public var occurredAt: Date; public init(vehicleID: UUID, kind: Kind, title: String, detail: String, occurredAt: Date = .now) { self.vehicleID = vehicleID; self.kind = kind; self.title = title; self.detail = detail; self.occurredAt = occurredAt } }


/// `serviceClass` is optional so bookings saved before it existed still decode.
public struct ServicePackage: Identifiable, Codable, Hashable, Sendable { public var id: String; public var title: String; public var detail: String; public var priceVND: Decimal; public var serviceClass: ServiceClass?; public init(id: String, title: String, detail: String, priceVND: Decimal, serviceClass: ServiceClass? = nil) { self.id = id; self.title = title; self.detail = detail; self.priceVND = priceVND; self.serviceClass = serviceClass } }
/// Coordinates are optional so bookings saved before they existed still decode.
public struct ServiceBranch: Identifiable, Codable, Hashable, Sendable { public var id: String; public var name: String; public var address: String; public var openingHour: Int; public var closingHour: Int; public var latitude: Double?; public var longitude: Double?; public init(id: String, name: String, address: String, openingHour: Int, closingHour: Int, latitude: Double? = nil, longitude: Double? = nil) { self.id = id; self.name = name; self.address = address; self.openingHour = openingHour; self.closingHour = closingHour; self.latitude = latitude; self.longitude = longitude } }
/// `status` comes from the server ("requested", "confirmed", "cancelled", "completed"); nil for offline demo bookings.
public struct Booking: Identifiable, Codable, Hashable, Sendable { public var id = UUID(); public var status: String?; public var code: String; public var vehicleID: UUID; public var package: ServicePackage; public var branch: ServiceBranch; public var startsAt: Date; public init(code: String, vehicleID: UUID, package: ServicePackage, branch: ServiceBranch, startsAt: Date) { self.code = code; self.vehicleID = vehicleID; self.package = package; self.branch = branch; self.startsAt = startsAt } }
