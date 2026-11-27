import SwiftUI

struct MaintenanceView: View {
    @Environment(AppStore.self) private var store
    let vehicleID: UUID?
    @State private var adding = false
    private var current: Set<UUID> { Set(store.currentMaintenance(for: vehicleID).map(\.id)) }
    private var records: [MaintenanceRecord] { store.maintenance.filter { $0.vehicleID == vehicleID }.sorted { $0.performedAt > $1.performedAt } }

    var body: some View {
        List {
            if vehicleID == nil { AddFirstVehiclePrompt(detail: "Thêm xe để ghi lịch sử và nhận nhắc bảo dưỡng.").listRowInsets(.init()).listRowBackground(Color.clear) }
            else if records.isEmpty { IVEmptyState(icon: "wrench", title: "Chưa có bảo dưỡng", detail: "Thêm lịch sử để tính kỳ tiếp theo.") }
            ForEach(records) { record in
                VStack(alignment: .leading, spacing: 8) {
                    HStack { Text(record.title).font(.iv(.headline)); Spacer(); Text(record.costVND.formatted(.currency(code: "VND"))).font(.iv(.subheadline)) }
                    Text("Thực hiện: \(record.performedAt.formatted(Date.FormatStyle(date: .abbreviated, time: .omitted, locale: .vi))) · \(record.odometer.formatted()) km").foregroundStyle(IVColor.muted)
                    if !current.contains(record.id) { Text("Đã có lần bảo dưỡng mới hơn").font(.iv(.caption)).foregroundStyle(IVColor.muted) }
                    else if let vehicle = store.vehicles.first(where: { $0.id == record.vehicleID }) {
                        let due = MaintenanceScheduler.calculate(record: record, currentOdometer: vehicle.odometer)
                        Text(due.isOverdue ? "Quá hạn" : "Còn \(due.remainingDays) ngày / \(due.remainingKilometres.formatted()) km").foregroundStyle(due.isOverdue ? IVColor.sosText : IVColor.success)
                    }
                }
            }
        }
        .ivList().navigationTitle("Bảo dưỡng")
        .toolbar { if vehicleID != nil { Button { adding = true } label: { Label("Thêm lần bảo dưỡng", systemImage: "plus") } } }
        .sheet(isPresented: $adding) { if let vehicleID { NavigationStack { AddMaintenanceView(vehicleID: vehicleID) }.tint(IVColor.primary) } }
    }
}

struct AddMaintenanceView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let vehicleID: UUID
    @State private var title = ""
    @State private var performedAt = Date.now
    @State private var odometer: Int?
    @State private var intervalDays = 180
    @State private var intervalKilometres = 5_000
    @State private var cost: Decimal?

    var body: some View {
        Form {
            Section("Hạng mục") {
                TextField("Ví dụ: Dầu động cơ", text: $title)
                DatePicker("Ngày thực hiện", selection: $performedAt, in: ...Date.now, displayedComponents: .date).environment(\.locale, .vi)
                LabeledContent("ODO lúc làm (km)") { TextField("km", value: $odometer, format: .number).keyboardType(.numberPad).multilineTextAlignment(.trailing) }
                LabeledContent("Chi phí (₫)") { TextField("0", value: $cost, format: .number).keyboardType(.numberPad).multilineTextAlignment(.trailing) }
            }
            Section { Stepper("Mỗi \(intervalDays) ngày", value: $intervalDays, in: 30...730, step: 30); Stepper("Hoặc mỗi \(intervalKilometres.formatted()) km", value: $intervalKilometres, in: 1_000...40_000, step: 1_000) } header: { Text("Chu kỳ") } footer: { Text("Đến hạn khi chạm mốc nào trước.") }
        }
        .scrollDismissesKeyboard(.immediately)
        .ivList().navigationTitle("Thêm bảo dưỡng").navigationBarTitleDisplayMode(.inline)
        .onAppear { odometer = odometer ?? store.vehicles.first { $0.id == vehicleID }?.odometer }
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Hủy") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) {
                Button("Lưu") {
                    let record = MaintenanceRecord(vehicleID: vehicleID, title: title.trimmingCharacters(in: .whitespaces), performedAt: performedAt, odometer: odometer ?? 0, intervalDays: intervalDays, intervalKilometres: intervalKilometres, costVND: max(0, cost ?? 0))
                    Task { if await store.attempt({ try await store.addMaintenance(record) }) { dismiss() } }
                }.disabled(title.trimmingCharacters(in: .whitespaces).isEmpty || (odometer ?? 0) <= 0)
            }
        }
    }
}
