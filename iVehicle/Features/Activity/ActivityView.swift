import SwiftUI

struct ActivityView: View {
    @Environment(AppStore.self) private var store; @State private var filter: ActivityEvent.Kind?
    var events: [ActivityEvent] { filter.map { value in store.activities.filter { $0.kind == value } } ?? store.activities }
    var body: some View { VStack { Picker("Bộ lọc", selection: $filter) { Text("Tất cả").tag(ActivityEvent.Kind?.none); ForEach(ActivityEvent.Kind.allCases, id: \.self) { Text(label($0)).tag(Optional($0)) } }.pickerStyle(.segmented).padding(.horizontal); if events.isEmpty { IVEmptyState(icon: "clock", title: "Chưa có hoạt động", detail: "Dòng thời gian sẽ xuất hiện tại đây.") } else { List(events.sorted { $0.occurredAt > $1.occurredAt }) { event in HStack(alignment: .top, spacing: 12) { Image(systemName: icon(event.kind)).foregroundStyle(IVColor.primary).frame(width: 28); VStack(alignment: .leading) { Text(event.title).font(.iv(.headline)); Text(event.detail).foregroundStyle(.secondary); Text(event.occurredAt.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, locale: .vi))).font(.iv(.caption)).foregroundStyle(.secondary) } } } } }.navigationTitle("Hoạt động") }
    private func label(_ kind: ActivityEvent.Kind) -> String { switch kind { case .maintenance: "Bảo dưỡng"; case .repair: "Sửa chữa"; case .rescue: "Cứu hộ"; case .payment: "Thanh toán"; case .ai: "AI" } }
    private func icon(_ kind: ActivityEvent.Kind) -> String { switch kind { case .maintenance: "wrench.fill"; case .repair: "gearshape.2.fill"; case .rescue: "cross.case.fill"; case .payment: "creditcard.fill"; case .ai: "sparkles" } }
}

