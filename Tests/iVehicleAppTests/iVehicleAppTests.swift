import Foundation
import Testing
import iVehicleDomain
@testable import iVehicleAppCore

@Suite("iVehicle app")
@MainActor
struct iVehicleAppTests {
    @Test func approvingProposalRecordsActivity() async throws {
        let store = AppStore()
        let proposal = try #require(store.proposals.first)
        let activityCount = store.activities.count

        try await store.decide(proposal.id, .approved)

        #expect(store.proposals.first?.decision == .approved)
        #expect(store.activities.count == activityCount + 1)
        #expect(store.activities.first?.kind == .repair)
        #expect(store.activities.first?.title == "Đã phê duyệt")
    }

    @Test func bookingIsListedAndLogged() async throws {
        let store = AppStore()
        let vehicle = try #require(store.selectedVehicle)
        let package = try #require(store.packages.first), branch = try #require(store.branches.first)
        let past = Date.now.addingTimeInterval(-3_600), soon = Date.now.addingTimeInterval(86_400), later = Date.now.addingTimeInterval(172_800)

        try await store.book(vehicleID: vehicle.id, package: package, branch: branch, startsAt: later)
        let next = try await store.book(vehicleID: vehicle.id, package: package, branch: branch, startsAt: soon)
        try await store.book(vehicleID: vehicle.id, package: package, branch: branch, startsAt: past)

        #expect(store.bookings.count == 3)
        #expect(store.nextBooking?.id == next.id)
        #expect(store.activities.first?.title.hasPrefix("Đã đặt lịch IV-") == true)
    }

    @Test func savedDataSurvivesRelaunch() async throws {
        let url = FileManager.default.temporaryDirectory.appending(path: "ivehicle-\(UUID().uuidString)/store.json")
        defer { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        let store = AppStore(storeURL: url)
        let proposal = try #require(store.proposals.first)
        try await store.decide(proposal.id, .approved)
        try store.save()

        let reopened = AppStore(storeURL: url)

        #expect(reopened.proposals.first?.decision == .approved)
        #expect(reopened.vehicles == store.vehicles)
        #expect(reopened.activities.count == store.activities.count)
    }

    @Test func offlineRescueIsTrackedCancelledAndKept() async throws {
        let url = FileManager.default.temporaryDirectory.appending(path: "ivehicle-\(UUID().uuidString)/store.json")
        defer { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        let store = AppStore(storeURL: url)
        let car = try #require(store.selectedVehicle)
        let result = try await store.requestRescue(vehicleID: car.id, problem: .battery, latitude: nil, longitude: nil, distanceKM: 0)
        let job = try #require(store.rescues.first)
        #expect(job.id == result.jobID && job.status == "requested" && job.events.map(\.status) == ["requested"] && job.canCancel)

        try await store.cancelRescue(job.id, reason: "Tự nổ máy được")
        #expect(store.rescues.first?.isOpen == false && store.rescues.first?.events.map(\.status) == ["requested", "cancelled"])
        try store.save()
        #expect(AppStore(storeURL: url).rescues.first?.status == "cancelled")
    }

    @Test func unreadableSaveIsKeptAside() throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: "ivehicle-\(UUID().uuidString)")
        let url = folder.appending(path: "store.json")
        defer { try? FileManager.default.removeItem(at: folder) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try Data("not json".utf8).write(to: url)

        let store = AppStore(storeURL: url)
        try store.save()

        #expect(store.vehicles.count == 1)
        let backups = try FileManager.default.contentsOfDirectory(atPath: folder.path()).filter { $0.contains("unreadable") }
        #expect(backups.count == 1)
        #expect(try String(contentsOf: folder.appending(path: backups[0]), encoding: .utf8) == "not json")
    }

    @Test func newMaintenanceReplacesOlderRecordOfSameItem() async throws {
        let store = AppStore()
        let vehicle = try #require(store.selectedVehicle)
        let old = try #require(store.maintenance.first)
        let expenseCount = store.expenses.count

        try await store.addMaintenance(MaintenanceRecord(vehicleID: vehicle.id, title: "dầu động cơ ", performedAt: .now, odometer: 29_000, intervalDays: 180, intervalKilometres: 5_000, costVND: 900_000))

        let current = store.currentMaintenance(for: vehicle.id)
        #expect(current.count == 1)
        #expect(current.first?.id != old.id)
        #expect(store.selectedVehicle?.odometer == 29_000)
        #expect(store.expenses.count == expenseCount + 1)
        #expect(store.currentMaintenance(for: UUID()).isEmpty)
    }

    @Test func odometerOnlyMovesForward() async throws {
        let store = AppStore()
        let vehicle = try #require(store.selectedVehicle)

        await #expect(throws: AppError.self) { try await store.updateOdometer(vehicle.id, to: vehicle.odometer - 1) }
        try await store.updateOdometer(vehicle.id, to: vehicle.odometer + 120)
        #expect(store.selectedVehicle?.odometer == vehicle.odometer + 120)
    }

    @Test func everyVehicleClassHasItsOwnPriceList() throws {
        let store = AppStore()
        #expect(Set(store.packages.map(\.id)).count == store.packages.count)
        for serviceClass in ServiceClass.allCases { #expect(store.packages.contains { $0.serviceClass == serviceClass }, "\(serviceClass)") }
        let car = try #require(store.selectedVehicle)
        #expect(store.packages(for: car).allSatisfy { $0.serviceClass == .carAB })
        var suv = car; suv.carSegment = .suv
        let five = { (list: [ServicePackage]) in list.first { $0.id.hasSuffix("-5k") }?.priceVND ?? 0 }
        #expect(five(store.packages(for: suv)) > five(store.packages(for: car)))
    }

    @Test func deletingVehicleRemovesItsDataAndReselects() async throws {
        let store = AppStore()
        let city = try #require(store.selectedVehicle)
        let bike = Vehicle(ownerID: UUID(), plateNumber: "59X1-234.56", manufacturer: "Honda", model: "Vision", modelYear: 2024, vehicleType: .motorcycle, propulsionType: .gasoline, odometer: 1_200)
        try await store.addVehicle(bike)
        #expect(store.selectedVehicle?.id == bike.id)

        try await store.deleteVehicle(bike.id)
        #expect(store.vehicles.map(\.id) == [city.id])
        #expect(store.selectedVehicle?.id == city.id)

        try await store.deleteVehicle(city.id)
        #expect(store.vehicles.isEmpty && store.maintenance.isEmpty && store.proposals.isEmpty && store.expenses.isEmpty && store.activities.isEmpty)
        #expect(store.selectedVehicle == nil)
    }

    @Test func changingSegmentSwitchesPriceList() async throws {
        let store = AppStore()
        let car = try #require(store.selectedVehicle)
        try await store.updateCarSegment(car.id, to: .suv)
        let updated = try #require(store.selectedVehicle)
        #expect(updated.serviceClass == .carSUV)
        #expect(store.packages(for: updated).allSatisfy { $0.serviceClass == .carSUV })
        #expect(store.maintenanceReminders.isEmpty == false) // demo oil change is due within 180 days
    }

    @Test func decidingUnknownProposalChangesNothing() async throws {
        let store = AppStore()
        let activityCount = store.activities.count

        try await store.decide(UUID(), .declined)

        #expect(store.proposals.allSatisfy { $0.decision == .pending })
        #expect(store.activities.count == activityCount)
    }

    @Test func addVehicleSelectsIt() async throws {
        let store = AppStore()
        let bike = Vehicle(ownerID: UUID(), plateNumber: "59X1-234.56", manufacturer: "Honda", model: "Vision", modelYear: 2024, vehicleType: .motorcycle, propulsionType: .gasoline, odometer: 1_200)

        try await store.addVehicle(bike)

        #expect(store.vehicles.count == 2)
        #expect(store.selectedVehicle?.id == bike.id)
    }

    @Test func setPrimaryKeepsExactlyOnePrimary() async throws {
        let store = AppStore()
        let bike = Vehicle(ownerID: UUID(), plateNumber: "59X1-234.56", manufacturer: "Honda", model: "Vision", modelYear: 2024, vehicleType: .motorcycle, propulsionType: .gasoline, odometer: 1_200)
        try await store.addVehicle(bike)

        try await store.setPrimary(bike.id)

        #expect(store.vehicles.filter(\.isPrimary).map(\.id) == [bike.id])
        #expect(store.selectedVehicle?.id == bike.id)
    }
}
