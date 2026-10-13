import SwiftUI

struct MaintenanceView: View {
    @Environment(AppStore.self) private var store
    var body: some View { List { if store.maintenance.isEmpty { IVEmptyState(icon: "wrench", title: "Chưa có bảo dưỡng", detail: "Thêm lịch sử để tính kỳ tiếp theo.") } else { ForEach(store.maintenance) { record in VStack(alignment: .leading, spacing: 8) { HStack { Text(record.title).font(.headline); Spacer(); Text(record.costVND.formatted(.currency(code: "VND"))).font(.subheadline) }; Text("Thực hiện: \(record.performedAt.formatted(Date.FormatStyle(date: .abbreviated, time: .omitted, locale: .vi))) · \(record.odometer.formatted()) km").foregroundStyle(.secondary); if let vehicle = store.vehicles.first(where: { $0.id == record.vehicleID }) { let due = MaintenanceScheduler.calculate(record: record, currentOdometer: vehicle.odometer); Text(due.isOverdue ? "Quá hạn" : "Còn \(due.remainingDays) ngày / \(due.remainingKilometres) km").foregroundStyle(due.isOverdue ? IVColor.sosText : IVColor.success) } } } } }.navigationTitle("Bảo dưỡng") }
}

