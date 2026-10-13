import Foundation
import Testing
import iVehicleDomain
@testable import iVehicleAppCore

@Suite("iVehicle app")
@MainActor
struct iVehicleAppTests {
    @Test func approvingProposalRecordsActivity() throws {
        let store = AppStore()
        let proposal = try #require(store.proposals.first)
        let activityCount = store.activities.count

        store.decide(proposal.id, .approved)

        #expect(store.proposals.first?.decision == .approved)
        #expect(store.activities.count == activityCount + 1)
        #expect(store.activities.first?.kind == .repair)
        #expect(store.activities.first?.title == "Đã phê duyệt")
    }

    @Test func bookingIsListedAndLogged() throws {
        let store = AppStore()
        let vehicle = try #require(store.selectedVehicle)
        let package = try #require(store.packages.first), branch = try #require(store.branches.first)
        let past = Date.now.addingTimeInterval(-3_600), soon = Date.now.addingTimeInterval(86_400), later = Date.now.addingTimeInterval(172_800)

        store.book(vehicleID: vehicle.id, package: package, branch: branch, startsAt: later)
        let next = store.book(vehicleID: vehicle.id, package: package, branch: branch, startsAt: soon)
        store.book(vehicleID: vehicle.id, package: package, branch: branch, startsAt: past)

        #expect(store.bookings.count == 3)
        #expect(store.nextBooking?.id == next.id)
        #expect(store.activities.first?.title.hasPrefix("Đã đặt lịch IV-") == true)
    }

    @Test func decidingUnknownProposalChangesNothing() {
        let store = AppStore()
        let activityCount = store.activities.count

        store.decide(UUID(), .declined)

        #expect(store.proposals.allSatisfy { $0.decision == .pending })
        #expect(store.activities.count == activityCount)
    }

    @Test func addVehicleSelectsIt() {
        let store = AppStore()
        let bike = Vehicle(ownerID: UUID(), plateNumber: "59X1-234.56", manufacturer: "Honda", model: "Vision", modelYear: 2024, vehicleType: .motorcycle, propulsionType: .gasoline, odometer: 1_200)

        store.addVehicle(bike)

        #expect(store.vehicles.count == 2)
        #expect(store.selectedVehicle?.id == bike.id)
    }

    @Test func setPrimaryKeepsExactlyOnePrimary() {
        let store = AppStore()
        let bike = Vehicle(ownerID: UUID(), plateNumber: "59X1-234.56", manufacturer: "Honda", model: "Vision", modelYear: 2024, vehicleType: .motorcycle, propulsionType: .gasoline, odometer: 1_200)
        store.addVehicle(bike)

        store.setPrimary(bike.id)

        #expect(store.vehicles.filter(\.isPrimary).map(\.id) == [bike.id])
        #expect(store.selectedVehicle?.id == bike.id)
    }
}
