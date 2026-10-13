import Foundation
import Observation
#if canImport(iVehicleDomain) // separate module only in the SwiftPM build
import iVehicleDomain
#endif

@MainActor @Observable
final class AppStore {
    enum Session { case signedOut, signedIn }
    var session: Session = .signedIn
    var selectedVehicleID: UUID?
    var vehicles: [Vehicle]
    var maintenance: [MaintenanceRecord]
    var proposals: [RepairProposal]
    var expenses: [Expense]
    var activities: [ActivityEvent]
    var bookings: [Booking] = []
    // shortcut: demo catalogue, replace with the REST repository once the API exists
    let packages: [ServicePackage] = [
        .init(id: "pm-5k", title: "Bảo dưỡng định kỳ cấp 5.000 km", detail: "Thay dầu động cơ, lọc dầu và kiểm tra 20 hạng mục an toàn.", priceVND: 850_000),
        .init(id: "pm-15k", title: "Bảo dưỡng định kỳ cấp 15.000 km", detail: "Thay dầu động cơ, lọc dầu chính hãng, vệ sinh phanh 4 bánh và kiểm tra 32 hạng mục.", priceVND: 1_850_000),
        .init(id: "engine", title: "Kiểm tra động cơ", detail: "Đọc lỗi, kiểm tra hệ thống đánh lửa và nhiên liệu.", priceVND: 450_000)
    ]
    let branches: [ServiceBranch] = [
        .init(id: "q7", name: "iVehicle Nguyễn Hữu Thọ – Q.7", address: "468 Nguyễn Hữu Thọ, P. Tân Hưng, Quận 7", openingHour: 8, closingHour: 18),
        .init(id: "thu-duc", name: "iVehicle Thủ Đức", address: "Số 12 Võ Văn Ngân, P. Linh Chiểu, TP. Thủ Đức", openingHour: 8, closingHour: 17)
    ]
    var offline = false
    var lastUpdated = Date.now

    init() {
        let owner = UUID(); let car = Vehicle(ownerID: owner, plateNumber: "51A-123.45", vin: "1HGCM82633A004352", manufacturer: "Honda", model: "City RS", modelYear: 2022, vehicleType: .car, propulsionType: .gasoline, odometer: 28_450, isPrimary: true)
        vehicles = [car]; selectedVehicleID = car.id
        maintenance = [.init(vehicleID: car.id, title: "Dầu động cơ", performedAt: Calendar.current.date(byAdding: .day, value: -120, to: .now)!, odometer: 24_000, intervalDays: 180, intervalKilometres: 5_000, costVND: 850_000)]
        proposals = [.init(vehicleID: car.id, component: "Bộ phanh trước", condition: "Mòn", severity: .attention, recommendation: "Thay thế", lines: [.init(title: "Má phanh OEM", kind: .part, unitPriceVND: 1_200_000), .init(title: "Nhân công", kind: .labor, unitPriceVND: 300_000), .init(title: "VAT", kind: .tax, unitPriceVND: 150_000)])]
        expenses = [.init(vehicleID: car.id, title: "Bảo dưỡng định kỳ", amountVND: 850_000, date: Calendar.current.date(byAdding: .day, value: -120, to: .now)!)]
        activities = [.init(vehicleID: car.id, kind: .maintenance, title: "Bảo dưỡng định kỳ", detail: "Thay dầu động cơ và lọc dầu", occurredAt: Calendar.current.date(byAdding: .day, value: -120, to: .now)!)]
    }
    var nextBooking: Booking? { bookings.filter { $0.startsAt > .now }.min { $0.startsAt < $1.startsAt } }
    @discardableResult func book(vehicleID: UUID, package: ServicePackage, branch: ServiceBranch, startsAt: Date) -> Booking {
        let booking = Booking(code: "IV-\(Calendar.current.component(.year, from: startsAt))-\(Int.random(in: 100...999))", vehicleID: vehicleID, package: package, branch: branch, startsAt: startsAt)
        bookings.append(booking)
        activities.insert(.init(vehicleID: vehicleID, kind: .maintenance, title: "Đã đặt lịch \(booking.code)", detail: "\(package.title) · \(branch.name)"), at: 0)
        lastUpdated = .now
        return booking
    }
    var selectedVehicle: Vehicle? { vehicles.first { $0.id == selectedVehicleID } ?? vehicles.first }
    func addVehicle(_ vehicle: Vehicle) { vehicles.append(vehicle); selectedVehicleID = vehicle.id; lastUpdated = .now }
    func setPrimary(_ id: UUID) { for index in vehicles.indices { vehicles[index].isPrimary = vehicles[index].id == id }; selectedVehicleID = id }
    func decide(_ id: UUID, _ decision: RepairProposal.Decision) { guard let index = proposals.firstIndex(where: { $0.id == id }) else { return }; proposals[index].decision = decision; activities.insert(.init(vehicleID: proposals[index].vehicleID, kind: .repair, title: decision == .approved ? "Đã phê duyệt" : "Đã từ chối", detail: proposals[index].component), at: 0) }
}

