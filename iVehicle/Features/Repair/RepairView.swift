import SwiftUI

struct RepairView: View {
    @Environment(AppStore.self) private var store
    let vehicleID: UUID?
    @State private var askingAI = false
    var body: some View { List(store.proposals.filter { $0.vehicleID == vehicleID }) { proposal in Section { LabeledContent("Tình trạng", value: proposal.condition); LabeledContent("Mức độ", value: proposal.severity.rawValue); Text(proposal.recommendation).foregroundStyle(.secondary); ForEach(proposal.lines) { line in LabeledContent(line.title, value: line.total.formatted(.currency(code: "VND"))) }; LabeledContent("Tổng", value: proposal.total.formatted(.currency(code: "VND"))).font(.headline); if proposal.decision == .pending { HStack { Button("Từ chối", role: .destructive) { store.decide(proposal.id, .declined) }.buttonStyle(.bordered); Spacer(); Button("Hỏi AI") { askingAI = true }.buttonStyle(.bordered); Button("Phê duyệt") { store.decide(proposal.id, .approved) }.buttonStyle(.ivPrimary) } } else { IVStatusBadge(text: proposal.decision == .approved ? "Đã phê duyệt" : "Đã từ chối", color: proposal.decision == .approved ? IVColor.success : IVColor.sosText) } } header: { Text(proposal.component) } footer: { Text("Garage chỉ tiếp tục hạng mục sau khi khách hàng phê duyệt.") } }.overlay { if !store.proposals.contains(where: { $0.vehicleID == vehicleID }) { IVEmptyState(icon: "gearshape.2", title: "Chưa có báo giá", detail: "Báo giá từ garage sẽ xuất hiện tại đây để bạn duyệt.") } }.sensoryFeedback(.success, trigger: store.proposals.map(\.decision)).navigationTitle("Sửa chữa minh bạch").navigationDestination(isPresented: $askingAI) { AIAssistantView() } }
}

struct ExpenseView: View { @Environment(AppStore.self) private var store; let vehicleID: UUID?; private var expenses: [Expense] { store.expenses.filter { $0.vehicleID == vehicleID }.sorted { $0.date > $1.date } }; var body: some View { List { Section("Tổng chi phí") { Text(expenses.reduce(0) { $0 + $1.amountVND }.formatted(.currency(code: "VND"))).font(.largeTitle.bold()) }; ForEach(expenses) { expense in LabeledContent(expense.title, value: expense.amountVND.formatted(.currency(code: "VND"))) } }.navigationTitle("Chi phí") } }

