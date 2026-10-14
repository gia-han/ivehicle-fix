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

/// Reference prices for TP.HCM (checked 10/2026, sources in docs/PRICING_SOURCES.md); the final price is confirmed by the dispatcher.
/// `.car` is priced as a car; `.motorcycle` and `.electric` (electric two-wheeler) as two-wheelers.
public enum RescuePricingEngine {
    /// Night surcharge window: 22:00–06:00 local time.
    public static func isAfterHours(_ date: Date, calendar: Calendar = .current) -> Bool {
        let hour = calendar.component(.hour, from: date)
        return hour >= 22 || hour < 6
    }

    /// Problems handled by towing the vehicle away; only these use the distance.
    public static func needsTowing(_ problem: RescueProblem) -> Bool { [.towing, .accident, .evDepleted].contains(problem) }

    public static func estimate(_ input: RescuePriceInput) -> Decimal {
        let car = input.vehicleType == .car
        let km = max(0, input.distanceKM)
        let price: Decimal
        if needsTowing(input.problem) {
            price = car ? 550_000 + max(0, km - 10) * 25_000 : 175_000 + max(0, km - 5) * 15_000
        } else if car {
            // On-site service; city call-out is included in these fees.
            price = switch input.problem { case .battery, .wontStart: 200_000; case .flatTire: 250_000; case .outOfFuel: 125_000; case .locked: 425_000; default: 200_000 }
        } else {
            let repair: Decimal = switch input.problem { case .battery: 100_000; case .flatTire: 75_000; case .wontStart: 150_000; default: 100_000 }
            price = 75_000 + repair // call-out + on-site repair
        }
        return price + (input.isAfterHours ? (car ? 200_000 : 100_000) : 0)
    }
}

public enum BranchLocator {
    /// Road distance is usually ~30% longer than a straight line in the city.
    // shortcut: straight line x 1.3, upgrade to MKDirections route distance once branch coordinates are exact
    public static let roadFactor = 1.3

    /// Nearest branch that has coordinates, with the estimated road distance in km.
    public static func nearest(latitude: Double, longitude: Double, in branches: [ServiceBranch]) -> (branch: ServiceBranch, roadKM: Double)? {
        branches.compactMap { branch -> (ServiceBranch, Double)? in
            guard let lat = branch.latitude, let lon = branch.longitude else { return nil }
            return (branch, straightLineKM(latitude, longitude, lat, lon) * roadFactor)
        }.min { $0.1 < $1.1 }
    }

    /// Haversine great-circle distance.
    public static func straightLineKM(_ lat1: Double, _ lon1: Double, _ lat2: Double, _ lon2: Double) -> Double {
        let r = 6_371.0, dLat = (lat2 - lat1) * .pi / 180, dLon = (lon2 - lon1) * .pi / 180
        let a = sin(dLat / 2) * sin(dLat / 2) + cos(lat1 * .pi / 180) * cos(lat2 * .pi / 180) * sin(dLon / 2) * sin(dLon / 2)
        return 2 * r * asin(min(1, sqrt(a)))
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

public struct MaintenanceReminder: Equatable, Sendable {
    public let id: String
    public let fireAt: Date
    public let title: String
    public let body: String
}

public enum MaintenanceReminderPlanner {
    /// iOS keeps at most 64 pending local notifications per app; leave room for others.
    public static let limit = 60

    /// For each record's date-based due date: a reminder 7 days before and one on the day, both at 09:00. Past times are skipped.
    /// Kilometre-based limits can't be scheduled, so the body mentions them. Pass only current records (latest per item).
    public static func plan(records: [MaintenanceRecord], vehicles: [Vehicle], now: Date = .now, calendar: Calendar = .current) -> [MaintenanceReminder] {
        var reminders: [MaintenanceReminder] = []
        for record in records {
            guard let vehicle = vehicles.first(where: { $0.id == record.vehicleID }) else { continue }
            let due = MaintenanceScheduler.calculate(record: record, currentOdometer: vehicle.odometer, now: now, calendar: calendar)
            let name = "\(vehicle.manufacturer) \(vehicle.model) (\(vehicle.plateNumber))"
            let dueText = due.nextDate.formatted(Date.FormatStyle(date: .numeric, time: .omitted, locale: Locale(identifier: "vi_VN"), calendar: calendar, timeZone: calendar.timeZone))
            let kmText = due.nextOdometer.formatted(.number.locale(Locale(identifier: "vi_VN")))
            for (daysBefore, title) in [(7, "Sắp đến hạn bảo dưỡng"), (0, "Hôm nay đến hạn bảo dưỡng")] {
                guard let day = calendar.date(byAdding: .day, value: -daysBefore, to: due.nextDate),
                      let fireAt = calendar.date(bySettingHour: 9, minute: 0, second: 0, of: day), fireAt > now else { continue }
                reminders.append(MaintenanceReminder(id: "maintenance-\(record.id.uuidString)-\(daysBefore)", fireAt: fireAt, title: title,
                                                     body: "\(name): \(record.title) đến hạn ngày \(dueText), hoặc khi ODO đạt \(kmText) km."))
            }
        }
        return Array(reminders.sorted { $0.fireAt < $1.fireAt }.prefix(limit))
    }
}
