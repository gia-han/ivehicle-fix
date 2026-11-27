import SwiftUI

extension Booking {
    var statusText: String {
        switch status { case "confirmed": "Đã xác nhận"; case "completed": "Hoàn thành"; case "cancelled": "Đã hủy"; default: "Chờ xác nhận" }
    }
    var canCancel: Bool { startsAt > .now && status != "cancelled" && status != "completed" }
}

struct BookingListView: View {
    @Environment(AppStore.self) private var store
    private var upcoming: [Booking] { store.bookings.filter(\.canCancel).sorted { $0.startsAt < $1.startsAt } }
    private var past: [Booking] { store.bookings.filter { !$0.canCancel }.sorted { $0.startsAt > $1.startsAt } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if store.bookings.isEmpty { IVEmptyState(icon: "calendar", title: "Chưa có lịch hẹn", detail: "Đặt lịch bảo dưỡng hoặc sửa chữa ở Trang chủ.") }
                if !upcoming.isEmpty { IVSectionHeader(title: "Sắp tới"); rows(upcoming) }
                if !past.isEmpty { IVSectionHeader(title: "Đã qua / đã hủy"); rows(past) }
            }.padding()
        }
        .background(IVColor.background)
        .navigationTitle("Lịch hẹn")
        .toolbar { NavigationLink { BookingFlowView() } label: { Label("Đặt lịch mới", systemImage: "plus") } }
    }

    private func rows(_ bookings: [Booking]) -> some View {
        ForEach(bookings) { booking in NavigationLink { BookingDetailView(bookingID: booking.id) } label: { BookingRow(booking: booking) }.buttonStyle(.ivPressable) }
    }
}

struct BookingDetailView: View {
    @Environment(AppStore.self) private var store
    let bookingID: UUID
    @State private var confirmCancel = false

    var body: some View {
        if let booking = store.bookings.first(where: { $0.id == bookingID }) {
            List {
                Section {
                    LabeledContent("Mã lịch hẹn", value: booking.code)
                    LabeledContent("Trạng thái", value: booking.statusText)
                    LabeledContent("Gói", value: booking.package.title)
                    LabeledContent("Giá dự kiến", value: booking.package.priceVND.formatted(.currency(code: "VND")))
                    LabeledContent("Thời gian", value: booking.startsAt.formatted(Date.FormatStyle(date: .complete, time: .shortened, locale: .vi)))
                    if let vehicle = store.vehicles.first(where: { $0.id == booking.vehicleID }) { LabeledContent("Xe", value: "\(vehicle.manufacturer) \(vehicle.model) · \(vehicle.plateNumber)") }
                }
                Section("Chi nhánh") {
                    LabeledContent(booking.branch.name, value: "\(booking.branch.openingHour):00–\(booking.branch.closingHour):00")
                    if !booking.branch.address.isEmpty { Text(booking.branch.address).foregroundStyle(IVColor.muted) }
                    if let lat = booking.branch.latitude, let lon = booking.branch.longitude, let url = URL(string: "https://maps.apple.com/?daddr=\(lat),\(lon)") {
                        Link(destination: url) { Label("Chỉ đường tới chi nhánh", systemImage: "arrow.triangle.turn.up.right.diamond.fill") }
                    }
                }
                if booking.canCancel {
                    Section {
                        Button("Hủy lịch hẹn", role: .destructive) { confirmCancel = true }
                            .confirmationDialog("Hủy lịch \(booking.code)?", isPresented: $confirmCancel, titleVisibility: .visible) {
                                Button("Hủy lịch hẹn", role: .destructive) { Task { await store.attempt { try await store.cancelBooking(booking.id) } } }
                            }
                    } footer: { Text("Chi nhánh sẽ được báo khi bạn hủy.") }
                }
            }
            .ivList().navigationTitle("Chi tiết lịch hẹn")
            .sensoryFeedback(.warning, trigger: booking.status) { _, new in new == "cancelled" }
        } else { IVEmptyState(icon: "calendar", title: "Không tìm thấy lịch hẹn", detail: "Lịch hẹn này không còn tồn tại.") }
    }
}
