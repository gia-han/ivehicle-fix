import SwiftUI

struct HomeView: View {
    @Environment(AppStore.self) private var store
    @Binding var rescuePresented: Bool
    var record: MaintenanceRecord? { store.selectedVehicle.flatMap { vehicle in store.maintenance.first { $0.vehicleID == vehicle.id } } }
    var due: MaintenanceDue? { guard let vehicle = store.selectedVehicle, let record = store.maintenance.first(where: { $0.vehicleID == vehicle.id }) else { return nil }; return MaintenanceScheduler.calculate(record: record, currentOdometer: vehicle.odometer) }
    var body: some View { ScrollView { LazyVStack(alignment: .leading, spacing: 18) {
        if store.offline { Label("Đang xem dữ liệu lưu lúc \(store.lastUpdated.formatted(date: .abbreviated, time: .shortened))", systemImage: "wifi.slash").font(.caption).foregroundStyle(.orange) }
        if let vehicle = store.selectedVehicle { VStack(alignment: .leading, spacing: 8) { HStack { Image(systemName: vehicle.vehicleType == .motorcycle ? "motorcycle.fill" : "car.side.fill").font(.largeTitle).foregroundStyle(.cyan); Spacer(); IVStatusBadge(text: "Hoạt động", color: .green) }; Text("\(vehicle.manufacturer) \(vehicle.model)").font(.title2.bold()); Text("\(vehicle.plateNumber) · \(vehicle.odometer.formatted()) km").foregroundStyle(.secondary) }.ivSurface() }
        if let due, let record { VStack(alignment: .leading, spacing: 8) { Label("Bảo dưỡng tiếp theo", systemImage: "wrench.and.screwdriver.fill").font(.headline); Text(due.isOverdue ? "Đã quá hạn" : "Còn \(due.remainingDays) ngày hoặc \(due.remainingKilometres) km").font(.title3.bold()).foregroundStyle(due.isOverdue ? .red : .primary); ProgressView(value: min(1, max(0, Double(record.intervalKilometres - due.remainingKilometres) / Double(record.intervalKilometres)))) }.ivSurface() }
        RescueButton { rescuePresented = true }
        Text("Tác vụ chính").font(.headline)
        HStack { NavigationLink { MaintenanceView() } label: { ActionTile(title: "Bảo dưỡng", icon: "wrench.fill") }; NavigationLink { RepairView() } label: { ActionTile(title: "Sửa chữa", icon: "gearshape.2.fill") }; Button { rescuePresented = true } label: { ActionTile(title: "Cứu hộ", icon: "cross.case.fill", color: .red) } }.buttonStyle(.plain)
        VStack(alignment: .leading, spacing: 10) { Label("Chi phí gần đây", systemImage: "chart.line.uptrend.xyaxis").font(.headline); Text(store.expenses.reduce(0) { $0 + $1.amountVND }.formatted(.currency(code: "VND"))).font(.title2.bold()); Text("Dữ liệu demo cục bộ, không phải giao dịch ngân hàng.").font(.caption).foregroundStyle(.secondary) }.ivSurface()
        NavigationLink { AIAssistantView() } label: { Label("Hỏi iVehicle AI", systemImage: "sparkles").frame(maxWidth: .infinity).padding() }.buttonStyle(.bordered)
    }.padding() }.navigationTitle("iVehicle") }
}

struct ActionTile: View { let title: String; let icon: String; var color: Color = .cyan; var body: some View { VStack(spacing: 10) { Image(systemName: icon).font(.title2).foregroundStyle(color); Text(title).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75) }.frame(maxWidth: .infinity, minHeight: 86).background(.thinMaterial, in: RoundedRectangle(cornerRadius: 18)) } }

