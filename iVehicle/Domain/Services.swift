import Foundation

public enum MaintenanceScheduler {
    public static func calculate(
        record: MaintenanceRecord,
        currentOdometer: Int,
        now: Date = .now,
        calendar: Calendar = .current
    ) -> MaintenanceDue {
        let nextDate = calendar.date(
            byAdding: .day,
            value: record.intervalDays,
            to: record.performedAt
        ) ?? record.performedAt
        let remainingDays = calendar.dateComponents(
            [.day],
            from: calendar.startOfDay(for: now),
            to: calendar.startOfDay(for: nextDate)
        ).day ?? 0
        let nextOdometer = record.odometer + record.intervalKilometres

        return MaintenanceDue(
            nextDate: nextDate,
            nextOdometer: nextOdometer,
            remainingDays: remainingDays,
            remainingKilometres: nextOdometer - currentOdometer
        )
    }
}

public enum RescuePricingEngine {
    public static func estimate(_ input: RescuePriceInput) -> Decimal {
        let base: Decimal = input.vehicleType == .car ? 250_000 : 150_000
        let distance = max(0, input.distanceKM) * 15_000
        let problem: Decimal = switch input.problem { case .accident, .towing: 300_000; case .evDepleted: 200_000; case .locked: 120_000; default: 80_000 }
        let subtotal = base + distance + problem
        return input.isAfterHours ? subtotal * Decimal(string: "1.25")! : subtotal
    }
}

public enum VehicleRegistrationParser {
    public struct Result: Equatable, Sendable { public var plateNumber: String?; public var vin: String?; public var manufacturer: String?; public var model: String?; public init(plateNumber: String? = nil, vin: String? = nil, manufacturer: String? = nil, model: String? = nil) { self.plateNumber = plateNumber; self.vin = vin; self.manufacturer = manufacturer; self.model = model } }
    public static func parse(_ text: String) -> Result {
        let normalized = text.uppercased().replacingOccurrences(of: "\n", with: " ")
        let plate = firstMatch(#"\b\d{2}[A-Z][A-Z0-9]?[- ]?\d{3}[.]?\d{2}\b"#, in: normalized)?.replacingOccurrences(of: " ", with: "-")
        let vin = firstMatch(#"\b[A-HJ-NPR-Z0-9]{17}\b"#, in: normalized)
        let makers = ["TOYOTA", "HONDA", "FORD", "HYUNDAI", "KIA", "VINFAST", "YAMAHA", "SUZUKI", "MAZDA"]
        let maker = makers.first(where: normalized.contains)
        return Result(plateNumber: plate, vin: vin, manufacturer: maker?.capitalized, model: nil)
    }
    private static func firstMatch(_ pattern: String, in value: String) -> String? { guard let regex = try? NSRegularExpression(pattern: pattern), let match = regex.firstMatch(in: value, range: NSRange(value.startIndex..., in: value)), let range = Range(match.range, in: value) else { return nil }; return String(value[range]) }
}

public protocol VehicleRepository: Sendable { func vehicles() async throws -> [Vehicle]; func save(_ vehicle: Vehicle) async throws; func delete(id: UUID) async throws }
public protocol RescueTrackingService: Sendable { func startTracking(requestID: UUID) -> AsyncStream<(latitude: Double, longitude: Double)> }
public protocol VehicleAIService: Sendable { func answer(question: String, vehicle: Vehicle, history: [ActivityEvent]) async throws -> String }

public enum BookingScheduler {
    /// Hourly start times within the branch's opening hours that are still in the future.
    public static func slots(on day: Date, at branch: ServiceBranch, now: Date = .now, calendar: Calendar = .current) -> [Date] {
        let start = calendar.startOfDay(for: day)
        return (branch.openingHour..<branch.closingHour).compactMap { calendar.date(byAdding: .hour, value: $0, to: start) }.filter { $0 > now }
    }
}
