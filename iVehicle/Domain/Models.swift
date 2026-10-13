import Foundation

public enum VehicleType: String, Codable, CaseIterable, Sendable { case car = "Ô tô", motorcycle = "Xe máy", electric = "Xe điện" }
public enum PropulsionType: String, Codable, CaseIterable, Sendable { case gasoline = "Xăng", diesel = "Dầu", hybrid = "Hybrid", electric = "Điện" }
public enum ServiceStatus: String, Codable, CaseIterable, Sendable {
    case requested = "Đã yêu cầu", confirmed = "Đã xác nhận", received = "Đã nhận xe", diagnosing = "Đang chẩn đoán"
    case awaitingApproval = "Chờ phê duyệt", approved = "Đã phê duyệt", repairing = "Đang sửa", ready = "Sẵn sàng", completed = "Hoàn tất", cancelled = "Đã hủy"
}
public enum Severity: String, Codable, CaseIterable, Sendable { case good = "Tốt", monitor = "Theo dõi", attention = "Cần chú ý", critical = "Khẩn cấp" }

public struct Vehicle: Identifiable, Codable, Hashable, Sendable {
    public var id: UUID; public var ownerID: UUID; public var plateNumber: String; public var vin: String
    public var manufacturer: String; public var model: String; public var modelYear: Int; public var vehicleType: VehicleType
    public var propulsionType: PropulsionType; public var registrationDate: Date?; public var registrationExpiry: Date?
    public var insuranceExpiry: Date?; public var odometer: Int; public var imageName: String?; public var isPrimary: Bool
    public var createdAt: Date; public var updatedAt: Date

    public init(id: UUID = UUID(), ownerID: UUID, plateNumber: String, vin: String = "", manufacturer: String, model: String, modelYear: Int, vehicleType: VehicleType, propulsionType: PropulsionType, registrationDate: Date? = nil, registrationExpiry: Date? = nil, insuranceExpiry: Date? = nil, odometer: Int, imageName: String? = nil, isPrimary: Bool = false, createdAt: Date = .now, updatedAt: Date = .now) {
        self.id = id; self.ownerID = ownerID; self.plateNumber = plateNumber; self.vin = vin; self.manufacturer = manufacturer; self.model = model; self.modelYear = modelYear; self.vehicleType = vehicleType; self.propulsionType = propulsionType; self.registrationDate = registrationDate; self.registrationExpiry = registrationExpiry; self.insuranceExpiry = insuranceExpiry; self.odometer = odometer; self.imageName = imageName; self.isPrimary = isPrimary; self.createdAt = createdAt; self.updatedAt = updatedAt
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
public struct RescuePriceInput: Sendable { public var distanceKM: Decimal; public var vehicleType: VehicleType; public var problem: RescueProblem; public var isAfterHours: Bool; public init(distanceKM: Decimal, vehicleType: VehicleType, problem: RescueProblem, isAfterHours: Bool) { self.distanceKM = distanceKM; self.vehicleType = vehicleType; self.problem = problem; self.isAfterHours = isAfterHours } }

public struct ActivityEvent: Identifiable, Codable, Hashable, Sendable { public enum Kind: String, Codable, CaseIterable, Sendable { case maintenance, repair, rescue, payment, ai }; public var id = UUID(); public var vehicleID: UUID; public var kind: Kind; public var title: String; public var detail: String; public var occurredAt: Date; public init(vehicleID: UUID, kind: Kind, title: String, detail: String, occurredAt: Date = .now) { self.vehicleID = vehicleID; self.kind = kind; self.title = title; self.detail = detail; self.occurredAt = occurredAt } }


public struct ServicePackage: Identifiable, Codable, Hashable, Sendable { public var id: String; public var title: String; public var detail: String; public var priceVND: Decimal; public init(id: String, title: String, detail: String, priceVND: Decimal) { self.id = id; self.title = title; self.detail = detail; self.priceVND = priceVND } }
public struct ServiceBranch: Identifiable, Codable, Hashable, Sendable { public var id: String; public var name: String; public var address: String; public var openingHour: Int; public var closingHour: Int; public init(id: String, name: String, address: String, openingHour: Int, closingHour: Int) { self.id = id; self.name = name; self.address = address; self.openingHour = openingHour; self.closingHour = closingHour } }
public struct Booking: Identifiable, Codable, Hashable, Sendable { public var id = UUID(); public var code: String; public var vehicleID: UUID; public var package: ServicePackage; public var branch: ServiceBranch; public var startsAt: Date; public init(code: String, vehicleID: UUID, package: ServicePackage, branch: ServiceBranch, startsAt: Date) { self.code = code; self.vehicleID = vehicleID; self.package = package; self.branch = branch; self.startsAt = startsAt } }
