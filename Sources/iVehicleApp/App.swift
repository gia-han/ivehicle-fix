import SwiftUI

@main
struct iVehicleApp: App {
    @StateObject private var appState = AppState()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(appState)
        }
    }
}

@MainActor
final class AppState: ObservableObject {
    @Published var theme: ThemeMode = .system
    @Published var vehicles: [Vehicle]
    @Published var selectedVehicleID: UUID
    @Published var user: UserProfile

    init() {
        let owner = UUID()
        let today = Date()
        let calendar = Calendar.current
        let vehicle = Vehicle(
            ownerID: owner,
            plateNumber: "51A-204.34",
            VIN: "1HGBH41JXMN109186",
            manufacturer: "Honda",
            model: "City 2022",
            modelYear: 2022,
            vehicleType: .car,
            propulsionType: .gasoline,
            registrationDate: calendar.date(byAdding: .year, value: -4, to: today) ?? today,
            registrationExpiry: calendar.date(byAdding: .year, value: 1, to: today) ?? today,
            insuranceExpiry: calendar.date(byAdding: .month, value: 7, to: today) ?? today,
            odometer: 24_850,
            imageName: "car.fill",
            createdAt: today,
            updatedAt: today
        )
        self.user = UserProfile(fullName: "Ngô Thành Đạt", email: "an@example.com", phone: "+84 912 345 678")
        self.vehicles = [vehicle]
        self.selectedVehicleID = vehicle.id
    }

    var selectedVehicle: Vehicle? {
        vehicles.first { $0.id == selectedVehicleID }
    }

    func addVehicle(_ vehicle: Vehicle) {
        vehicles.insert(vehicle, at: 0)
        selectedVehicleID = vehicle.id
    }
}
