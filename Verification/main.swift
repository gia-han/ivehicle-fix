import Foundation
import iVehicleDomain

func require(_ condition: @autoclosure () -> Bool, _ message: String) {
    guard condition() else { FileHandle.standardError.write(Data("FAIL: \(message)\n".utf8)); exit(1) }
}

let calendar = Calendar(identifier: .gregorian)
let performed = calendar.date(from: DateComponents(year: 2026, month: 1, day: 1))!
let now = calendar.date(from: DateComponents(year: 2026, month: 3, day: 1))!
let record = MaintenanceRecord(vehicleID: UUID(), title: "Oil", performedAt: performed, odometer: 10_000, intervalDays: 90, intervalKilometres: 5_000, costVND: 500_000)
let due = MaintenanceScheduler.calculate(record: record, currentOdometer: 12_000, now: now, calendar: calendar)
require(due.remainingDays == 31 && due.remainingKilometres == 3_000, "maintenance scheduling")
let proposal = RepairProposal(vehicleID: UUID(), component: "Brake", condition: "Worn", severity: .attention, recommendation: "Replace", lines: [.init(title: "Part", kind: .part, unitPriceVND: 1_200_000), .init(title: "Labor", kind: .labor, unitPriceVND: 300_000)])
require(proposal.total == 1_500_000, "repair total")
require(RescuePricingEngine.estimate(.init(distanceKM: 10, vehicleType: .car, problem: .towing, isAfterHours: false)) == 550_000, "rescue pricing")
let parsed = VehicleRegistrationParser.parse("HONDA 51A-123.45 1HGCM82633A004352")
require(parsed.plateNumber == "51A-123.45" && parsed.vin == "1HGCM82633A004352" && parsed.manufacturer == "Honda", "OCR mapping")
print("PASS: 4 domain verification scenarios")
