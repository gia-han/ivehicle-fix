import Foundation
import Testing
@testable import iVehicleDomain

@Suite("iVehicle domain")
struct DomainTests {
    @Test func maintenanceScheduling() throws {
        let calendar = Calendar(identifier: .gregorian)
        let performed = try #require(calendar.date(from: DateComponents(year: 2026, month: 1, day: 1)))
        let now = try #require(calendar.date(from: DateComponents(year: 2026, month: 3, day: 1)))
        let vehicleID = UUID()
        let record = MaintenanceRecord(vehicleID: vehicleID, title: "Oil", performedAt: performed, odometer: 10_000, intervalDays: 90, intervalKilometres: 5_000, costVND: 500_000)
        let due = MaintenanceScheduler.calculate(record: record, currentOdometer: 12_000, now: now, calendar: calendar)
        #expect(due.nextOdometer == 15_000); #expect(due.remainingKilometres == 3_000); #expect(due.remainingDays == 31)
    }
    @Test func quoteBreakdownTotal() {
        let proposal = RepairProposal(vehicleID: UUID(), component: "Brake", condition: "Worn", severity: .attention, recommendation: "Replace", lines: [QuoteLine(title: "Part", kind: .part, unitPriceVND: 1_200_000), QuoteLine(title: "Labor", kind: .labor, unitPriceVND: 300_000)])
        #expect(proposal.total == 1_500_000)
    }
    @Test func bookingSlotsSkipPastHours() throws {
        var calendar = Calendar(identifier: .gregorian); calendar.timeZone = try #require(TimeZone(identifier: "Asia/Ho_Chi_Minh"))
        let now = try #require(calendar.date(from: DateComponents(year: 2026, month: 10, day: 14, hour: 10, minute: 30)))
        let branch = ServiceBranch(id: "q7", name: "Q7", address: "", openingHour: 8, closingHour: 18)
        let today = BookingScheduler.slots(on: now, at: branch, now: now, calendar: calendar)
        #expect(today.map { calendar.component(.hour, from: $0) } == Array(11...17))
        let tomorrow = try #require(calendar.date(byAdding: .day, value: 1, to: now))
        #expect(BookingScheduler.slots(on: tomorrow, at: branch, now: now, calendar: calendar).count == 10)
    }
    @Test func maintenanceRemindersBeforeAndOnDueDate() throws {
        var calendar = Calendar(identifier: .gregorian); calendar.timeZone = try #require(TimeZone(identifier: "Asia/Ho_Chi_Minh"))
        let now = try #require(calendar.date(from: DateComponents(year: 2026, month: 10, day: 14, hour: 12)))
        let car = Vehicle(ownerID: UUID(), plateNumber: "51A-123.45", manufacturer: "Honda", model: "City", modelYear: 2022, vehicleType: .car, propulsionType: .gasoline, odometer: 28_000)
        let performed = try #require(calendar.date(from: DateComponents(year: 2026, month: 9, day: 1, hour: 10)))
        let oil = MaintenanceRecord(vehicleID: car.id, title: "Dầu động cơ", performedAt: performed, odometer: 27_000, intervalDays: 90, intervalKilometres: 5_000, costVND: 0)
        let reminders = MaintenanceReminderPlanner.plan(records: [oil], vehicles: [car], now: now, calendar: calendar)
        #expect(reminders.count == 2)
        let comps = reminders.map { calendar.dateComponents([.month, .day, .hour], from: $0.fireAt) }
        #expect(comps.map(\.day) == [23, 30] && comps.allSatisfy { $0.month == 11 && $0.hour == 9 }) // due 30/11: week before + on the day
        #expect(reminders[1].body.contains("Dầu động cơ") && reminders[1].body.contains("32.000 km") && reminders[1].body.contains("30/11/2026"))

        let lateNow = try #require(calendar.date(from: DateComponents(year: 2026, month: 11, day: 25)))
        #expect(MaintenanceReminderPlanner.plan(records: [oil], vehicles: [car], now: lateNow, calendar: calendar).count == 1) // week-before already passed
        #expect(MaintenanceReminderPlanner.plan(records: [oil], vehicles: [], now: now, calendar: calendar).isEmpty) // vehicle gone
    }
    @Test func afterHoursWindow() throws {
        var calendar = Calendar(identifier: .gregorian); calendar.timeZone = try #require(TimeZone(identifier: "Asia/Ho_Chi_Minh"))
        func at(_ hour: Int, _ minute: Int = 0) throws -> Bool { RescuePricingEngine.isAfterHours(try #require(calendar.date(from: DateComponents(year: 2026, month: 10, day: 14, hour: hour, minute: minute))), calendar: calendar) }
        #expect(try at(22) && at(23, 59) && at(0) && at(5, 59))
        #expect(try !at(6) && !at(12) && !at(21, 59))
    }
    @Test func etaHiddenWhenVanPositionIsStale() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        func job(locatedAt: Date?) -> RescueJob {
            var job = RescueJob(vehicleID: UUID(), problem: .flatTire, estimateVND: 450_000, rescueVehicle: .init(name: "Xe kéo", plateNumber: "51C-1", latitude: 10.7, longitude: 106.7, locatedAt: locatedAt))
            job.etaMinutes = 8; return job
        }
        #expect(job(locatedAt: now.addingTimeInterval(-60)).liveEtaMinutes(now: now) == 8)
        #expect(job(locatedAt: now.addingTimeInterval(-86_400)).liveEtaMinutes(now: now) == nil) // yesterday's position
        #expect(job(locatedAt: nil).liveEtaMinutes(now: now) == nil)
    }
    @Test func serviceClassFollowsVehicle() {
        func vehicle(_ type: VehicleType, _ propulsion: PropulsionType = .gasoline, _ segment: CarSegment? = nil) -> Vehicle { Vehicle(ownerID: UUID(), plateNumber: "X", manufacturer: "X", model: "X", modelYear: 2024, vehicleType: type, propulsionType: propulsion, odometer: 0, carSegment: segment) }
        #expect(vehicle(.car).serviceClass == .carAB) // no segment saved yet
        #expect(vehicle(.car, .gasoline, .cd).serviceClass == .carCD)
        #expect(vehicle(.car, .electric, .suv).serviceClass == .carSUV)
        #expect(vehicle(.motorcycle).serviceClass == .motorbike)
        #expect(vehicle(.motorcycle, .electric).serviceClass == .electricMotorbike)
        #expect(vehicle(.electric).serviceClass == .electricMotorbike)
    }
    @Test func nearestBranchAndTowDistance() throws {
        let q10 = ServiceBranch(id: "q10", name: "Q10", address: "", openingHour: 8, closingHour: 18, latitude: 10.7726, longitude: 106.6680)
        let q7 = ServiceBranch(id: "q7", name: "Q7", address: "", openingHour: 8, closingHour: 18, latitude: 10.7340, longitude: 106.7215)
        let noCoordinates = ServiceBranch(id: "x", name: "X", address: "", openingHour: 8, closingHour: 18)
        // Bến Thành market: ~3.3 km straight to the Q10 point, ~5 km to Q7.
        let found = try #require(BranchLocator.nearest(latitude: 10.7725, longitude: 106.6980, in: [q7, noCoordinates, q10]))
        #expect(found.branch.id == "q10")
        #expect(abs(found.roadKM - 3.28 * BranchLocator.roadFactor) < 0.1)
        #expect(BranchLocator.nearest(latitude: 10.77, longitude: 106.69, in: [noCoordinates]) == nil)
        #expect(abs(BranchLocator.straightLineKM(10.7340, 106.7215, 10.7340, 106.7215)) < 0.001)
    }
    @Test func rescuePricingByVehicleType() {
        func price(_ type: VehicleType) -> Decimal { RescuePricingEngine.estimate(.init(distanceKM: 10, vehicleType: type, problem: .battery, isAfterHours: false)) }
        #expect(price(.motorcycle) < price(.car))
    }
    @Test func rescuePricing() {
        func price(_ km: Decimal, _ type: VehicleType, _ problem: RescueProblem, night: Bool = false) -> Decimal { RescuePricingEngine.estimate(.init(distanceKM: km, vehicleType: type, problem: problem, isAfterHours: night)) }
        #expect(price(10, .car, .towing) == 550_000)            // first 10 km included
        #expect(price(14, .car, .accident) == 650_000)          // + 25.000 đ/km after that
        #expect(price(3, .motorcycle, .towing) == 175_000)      // first 5 km included
        #expect(price(15, .electric, .evDepleted) == 325_000)   // + 15.000 đ/km
        #expect(price(40, .car, .flatTire) == 250_000)          // on-site: distance not charged
        #expect(price(0, .motorcycle, .flatTire) == 150_000)    // 75.000 call-out + 75.000 repair
        #expect(price(0, .car, .battery, night: true) == 400_000)
        #expect(price(-5, .car, .towing) == 550_000)
    }
    @Test func ocrMapping() { let value = VehicleRegistrationParser.parse("HONDA 51A-123.45 1HGCM82633A004352"); #expect(value.plateNumber == "51A-123.45"); #expect(value.vin == "1HGCM82633A004352"); #expect(value.manufacturer == "Honda") }
    @Test func phoneNormalization() {
        #expect(PhoneNumber.normalized("090 123 4567") == "0901234567")
        #expect(PhoneNumber.normalized("+84 912.345.678") == "+84912345678")
        #expect(PhoneNumber.normalized("12345") == nil)
        #expect(PhoneNumber.normalized("0901234567a") == nil)
    }
    @Test func rescueMilestones() {
        let job = { (status: String) in RescueJob(vehicleID: UUID(), problem: .battery, status: status, estimateVND: 0).milestone }
        #expect(job("requested") == -1 && job("assigned") == -1)
        #expect(job("en_route") == 0 && job("on_site") == 1 && job("quote_review") == 1 && job("quote_sent") == 2)
        #expect(job("in_progress") == 3 && job("awaiting_acceptance") == 4 && job("completed") == 4)
        #expect(job("cancelled") == -1 && RescueJob.milestones.count == 5)
    }
}
