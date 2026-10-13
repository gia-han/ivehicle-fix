import SwiftUI

struct RepairView: View {
    @Environment(AppStore.self) private var store
    @State private var askingAI = false
    var body: some View { List(store.proposals) { proposal in Section { LabeledContent("Tình trạng", value: proposal.condition); LabeledContent("Mức độ", value: proposal.severity.rawValue); Text(proposal.recommendation).foregroundStyle(.secondary); ForEach(proposal.lines) { line in LabeledContent(line.title, value: line.total.formatted(.currency(code: "VND"))) }; LabeledContent("Tổng", value: proposal.total.formatted(.currency(code: "VND"))).font(.headline); if proposal.decision == .pending { HStack { Button("Từ chối", role: .destructive) { store.decide(proposal.id, .declined) }.buttonStyle(.bordered); Spacer(); Button("Hỏi AI") { askingAI = true }.buttonStyle(.bordered); Button("Phê duyệt") { store.decide(proposal.id, .approved) }.buttonStyle(.ivPrimary) } } else { IVStatusBadge(text: proposal.decision == .approved ? "Đã phê duyệt" : "Đã từ chối", color: proposal.decision == .approved ? IVColor.success : IVColor.sosText) } } header: { Text(proposal.component) } footer: { Text("Garage chỉ tiếp tục hạng mục sau khi khách hàng phê duyệt.") } }.navigationTitle("Sửa chữa minh bạch").navigationDestination(isPresented: $askingAI) { AIAssistantView() } }
}

struct ExpenseView: View { @Environment(AppStore.self) private var store; var body: some View { List { Section("Tổng chi phí") { Text(store.expenses.reduce(0) { $0 + $1.amountVND }.formatted(.currency(code: "VND"))).font(.largeTitle.bold()) }; ForEach(store.expenses) { expense in LabeledContent(expense.title, value: expense.amountVND.formatted(.currency(code: "VND"))) } }.navigationTitle("Chi phí") } }

