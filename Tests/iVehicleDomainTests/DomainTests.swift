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
    @Test func rescuePricingByVehicleType() {
        func price(_ type: VehicleType) -> Decimal { RescuePricingEngine.estimate(.init(distanceKM: 10, vehicleType: type, problem: .battery, isAfterHours: false)) }
        #expect(price(.motorcycle) < price(.car))
    }
    @Test func rescuePricing() { #expect(RescuePricingEngine.estimate(.init(distanceKM: 10, vehicleType: .car, problem: .towing, isAfterHours: false)) == 700_000) }
    @Test func ocrMapping() { let value = VehicleRegistrationParser.parse("HONDA 51A-123.45 1HGCM82633A004352"); #expect(value.plateNumber == "51A-123.45"); #expect(value.vin == "1HGCM82633A004352"); #expect(value.manufacturer == "Honda") }
}
