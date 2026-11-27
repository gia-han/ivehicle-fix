import SwiftUI

struct ActivityView: View {
    @Environment(AppStore.self) private var store; @State private var filter: ActivityEvent.Kind?
    var events: [ActivityEvent] { filter.map { value in store.activities.filter { $0.kind == value } } ?? store.activities }
    var body: some View { VStack { ScrollView(.horizontal, showsIndicators: false) { HStack { chip(nil, "Tất cả"); ForEach(ActivityEvent.Kind.allCases, id: \.self) { chip($0, label($0)) } }.padding(.horizontal) }.accessibilityLabel("Bộ lọc"); if events.isEmpty { IVEmptyState(icon: "clock", title: "Chưa có hoạt động", detail: "Bảo dưỡng, lịch hẹn và cứu hộ của xe sẽ ghi lại ở đây.") } else { List(events.sorted { $0.occurredAt > $1.occurredAt }) { event in NavigationLink { destination(event) } label: { row(event) } }.ivList() } }.background(IVColor.background).navigationTitle("Hoạt động") }
    private func row(_ event: ActivityEvent) -> some View { HStack(alignment: .top, spacing: 12) { Image(systemName: icon(event.kind)).foregroundStyle(IVColor.primary).frame(width: 28); VStack(alignment: .leading) { Text(event.title).font(.iv(.headline)); Text(event.detail).foregroundStyle(IVColor.muted); Text(event.occurredAt.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, locale: .vi))).font(.iv(.caption)).foregroundStyle(IVColor.muted) } } }
    /// Where each kind of event lives; bookings are logged as maintenance events, so their code sends them to the booking list.
    @ViewBuilder private func destination(_ event: ActivityEvent) -> some View {
        switch event.kind {
        case .maintenance where event.title.contains("lịch IV-"): BookingListView()
        case .maintenance: MaintenanceView(vehicleID: event.vehicleID)
        case .repair: RepairView(vehicleID: event.vehicleID)
        case .payment: ExpenseView(vehicleID: event.vehicleID)
        case .ai: AIAssistantView()
        case .rescue: RescueListView()
        }
    }
    private func chip(_ kind: ActivityEvent.Kind?, _ title: String) -> some View {
        Button(title) { filter = kind }.font(.iv(.subheadline, filter == kind ? .bold : .regular)).buttonStyle(.bordered).buttonBorderShape(.capsule)
            .tint(filter == kind ? IVColor.primary : IVColor.muted).accessibilityAddTraits(filter == kind ? .isSelected : [])
    }
    private func label(_ kind: ActivityEvent.Kind) -> String { switch kind { case .maintenance: "Bảo dưỡng"; case .repair: "Sửa chữa"; case .rescue: "Cứu hộ"; case .payment: "Thanh toán"; case .ai: "AI" } }
    private func icon(_ kind: ActivityEvent.Kind) -> String { switch kind { case .maintenance: "wrench.fill"; case .repair: "gearshape.2.fill"; case .rescue: "sos.circle.fill"; case .payment: "creditcard.fill"; case .ai: "bubble.left.and.text.bubble.right.fill" } }
}
