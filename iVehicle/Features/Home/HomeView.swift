import SwiftUI

struct HomeView: View {
    @Environment(AppStore.self) private var store
    @Binding var rescuePresented: Bool
    /// The most urgent current maintenance item: overdue first, then fewest days left.
    var nextService: (record: MaintenanceRecord, due: MaintenanceDue)? {
        guard let vehicle = store.selectedVehicle else { return nil }
        return store.currentMaintenance(for: vehicle.id).map { ($0, MaintenanceScheduler.calculate(record: $0, currentOdometer: vehicle.odometer)) }
            .min { ($0.due.isOverdue ? 0 : 1, $0.due.remainingDays) < ($1.due.isOverdue ? 0 : 1, $1.due.remainingDays) }
    }
    var pendingProposal: RepairProposal? { store.proposals.first { $0.decision == .pending && $0.vehicleID == store.selectedVehicle?.id } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                if store.offline { Label("Đang xem dữ liệu lưu lúc \(store.lastUpdated.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, locale: .vi)))", systemImage: "wifi.slash").font(.iv(.caption)).foregroundStyle(IVColor.accentText) }
                if let job = store.rescues.first(where: \.isOpen) { NavigationLink { RescueJobView(jobID: job.id) } label: { activeRescueCard(job) }.buttonStyle(.ivPressable) }
                if let vehicle = store.selectedVehicle { vehicleCard(vehicle) } else { AddFirstVehiclePrompt() }
                NavigationLink { BookingFlowView() } label: { bookingCTA }.buttonStyle(.ivPressable)
                if let pendingProposal { approvalCard(pendingProposal) }
                IVSectionHeader(title: "Tiện ích nhanh")
                HStack(spacing: 10) {
                    NavigationLink { MaintenanceView(vehicleID: store.selectedVehicle?.id) } label: { ActionTile(title: "Bảo dưỡng", icon: "wrench.fill", chip: IVColor.accent, iconColor: IVColor.onAccent) }
                    NavigationLink { RepairView(vehicleID: store.selectedVehicle?.id) } label: { ActionTile(title: "Sửa chữa", icon: "gearshape.2.fill", chip: IVColor.primaryFill, iconColor: .white) }
                    Button { rescuePresented = true } label: { ActionTile(title: "Cứu hộ 24/7", icon: "sos", chip: IVColor.sos, iconColor: .white, labelColor: IVColor.sosText) }.accessibilityHint("Mở quy trình yêu cầu cứu hộ")
                    NavigationLink { ActivityView() } label: { ActionTile(title: "Lịch sử", icon: "clock.arrow.circlepath", chip: Color(hex: 0x4ADE80), iconColor: IVColor.onAccent) }
                }.buttonStyle(.ivPressable)
                HStack { IVSectionHeader(title: "Lịch hẹn gần nhất"); Spacer(); NavigationLink("Tất cả") { BookingListView() }.font(.iv(.subheadline, .bold)) }
                if let booking = store.nextBooking { NavigationLink { BookingDetailView(bookingID: booking.id) } label: { BookingRow(booking: booking) }.buttonStyle(.ivPressable).contextMenu { Button("Hủy lịch hẹn", systemImage: "xmark.circle", role: .destructive) { Task { await store.attempt { try await store.cancelBooking(booking.id) } } } } } else { Text("Chưa có lịch hẹn sắp tới.").foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading).ivSurface() }
                NavigationLink { ExpenseView(vehicleID: store.selectedVehicle?.id) } label: { VStack(alignment: .leading, spacing: 8) {
                    HStack { Label("Chi phí gần đây".uppercased(), systemImage: "chart.line.uptrend.xyaxis").font(.iv(.caption, .heavy)); Spacer(); Image(systemName: "chevron.right").font(.iv(.caption, .heavy)).accessibilityHidden(true) }
                    Text(store.expenses.filter { $0.vehicleID == store.selectedVehicle?.id }.reduce(0) { $0 + $1.amountVND }.formatted(.currency(code: "VND"))).font(.iv(.title, .black))
                    Text(store.isConnected ? "Tổng chi phí đã ghi nhận cho xe này." : "Dữ liệu demo cục bộ, không phải giao dịch ngân hàng.").font(.iv(.caption)).foregroundStyle(.secondary)
                }.foregroundStyle(IVColor.ink).frame(maxWidth: .infinity, alignment: .leading).ivSurface() }.buttonStyle(.ivPressable)
                NavigationLink { AIAssistantView() } label: { Label("Hỏi iVehicle AI", systemImage: "sparkles").font(.iv(.headline, .heavy)).foregroundStyle(IVColor.ink).frame(maxWidth: .infinity).padding(.vertical, 14).ivBrutal(IVColor.primary.opacity(0.15), radius: IVRadius.control) }.buttonStyle(.ivPressable)
            }
            .padding().padding(.bottom, 72) // room for the floating SOS button
        }
        .background(IVColor.background)
        .refreshable { await store.refresh() }
        .navigationTitle("Trang chủ")
        .overlay(alignment: .bottomTrailing) { SOSFloatingButton { rescuePresented = true }.padding() }
    }

    private func vehicleCard(_ vehicle: Vehicle) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Xe đang chọn".uppercased()).font(.iv(.caption, .heavy)).tracking(0.8).foregroundStyle(.secondary)
                    Text("\(vehicle.manufacturer) \(vehicle.model)").font(.iv(.title, .black)).lineLimit(2).minimumScaleFactor(0.8)
                    PlateChip(plate: vehicle.plateNumber)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 10) {
                    VehicleSwitchMenu()
                    Image(systemName: vehicle.vehicleType == .motorcycle ? "motorcycle.fill" : "car.side.fill").font(.system(size: 34)).foregroundStyle(.white)
                        .frame(width: 76, height: 64).ivBrutal(IVColor.primaryFill, radius: IVRadius.control, shadow: 3).accessibilityHidden(true)
                }
            }
            HStack(spacing: 12) {
                NavigationLink { VehicleDetailView(vehicleID: vehicle.id, rescuePresented: $rescuePresented) } label: { StatTile(icon: "gauge.with.dots.needle.67percent", title: "ODO thực tế", value: "\(vehicle.odometer.formatted()) km") }.accessibilityHint("Mở chi tiết xe để cập nhật ODO")
                if let (record, due) = nextService { NavigationLink { MaintenanceView(vehicleID: vehicle.id) } label: {
                    let urgent = due.isOverdue ? IVColor.sos : due.remainingDays < 30 || due.remainingKilometres < 1_000 ? IVColor.accent : Color(hex: 0x16A34A)
                    StatTile(icon: "calendar", title: "Bảo dưỡng tiếp theo", value: due.isOverdue ? "Đã quá hạn" : "\(due.remainingDays) ngày\n\(due.remainingKilometres.formatted()) km", valueColor: due.isOverdue ? IVColor.sosText : IVColor.ink) {
                        IVRing(progress: min(1, max(0, Double(record.intervalKilometres - due.remainingKilometres) / Double(record.intervalKilometres))), color: urgent)
                    }
                } } else { NavigationLink { MaintenanceView(vehicleID: vehicle.id) } label: { StatTile(icon: "calendar", title: "Bảo dưỡng tiếp theo", value: "Ghi lần đầu") } }
            }.buttonStyle(.ivPressable).fixedSize(horizontal: false, vertical: true)
        }.ivSurface()
    }

    private func activeRescueCard(_ job: RescueJob) -> some View {
        HStack(spacing: 12) {
            Image(systemName: "sos").font(.iv(.title3, .black)).foregroundStyle(.white).frame(width: 46, height: 46).ivBrutal(IVColor.sos, radius: 12, shadow: 0).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text("Cứu hộ đang xử lý".uppercased()).font(.iv(.caption, .heavy)).foregroundStyle(IVColor.sosText)
                Text(job.statusTitle).font(.iv(.headline, .black)).foregroundStyle(IVColor.ink)
                Text(job.problem.rawValue).font(.iv(.subheadline)).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").font(.iv(.headline, .black)).foregroundStyle(IVColor.ink).accessibilityHidden(true)
        }.ivSurface()
    }

    private var bookingCTA: some View {
        HStack(spacing: 14) {
            Image(systemName: "calendar.badge.plus").font(.iv(.title2, .bold)).foregroundStyle(IVColor.primaryFill).frame(width: 52, height: 52).ivBrutal(.white, radius: IVRadius.control, shadow: 0)
            VStack(alignment: .leading, spacing: 4) { Text("Đặt lịch dịch vụ").font(.iv(.title3, .black)); Text("Chọn gói, chi nhánh và giờ hẹn").font(.iv(.subheadline, .medium)).lineLimit(2) }
            Spacer(minLength: 0)
            Image(systemName: "arrow.up.right").font(.iv(.headline, .black)).foregroundStyle(IVColor.primaryFill).frame(width: 44, height: 44).ivBrutal(.white, radius: 22, shadow: 0).accessibilityHidden(true)
        }
        .foregroundStyle(.white).padding(IVSpacing.md)
        .ivBrutal(IVColor.primaryFill)
    }

    private func approvalCard(_ proposal: RepairProposal) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Cần bạn phê duyệt".uppercased(), systemImage: "exclamationmark.circle.fill").font(.iv(.caption, .heavy)).foregroundStyle(IVColor.onAccent).padding(.horizontal, 10).padding(.vertical, 5).background(IVColor.accent, in: Capsule())
            Text("Báo giá: \(proposal.component)").font(.iv(.title3, .black))
            HStack(alignment: .firstTextBaseline) { Text("Chi phí ước tính").font(.iv(.subheadline)).opacity(0.8); Text(proposal.total.formatted(.currency(code: "VND"))).font(.iv(.title, .black)).foregroundStyle(IVColor.accent) }
            NavigationLink { RepairView(vehicleID: proposal.vehicleID) } label: { Label("Xem & duyệt ngay", systemImage: "arrow.right") }.buttonStyle(.ivPrimary)
        }
        .foregroundStyle(.white).padding(IVSpacing.md).frame(maxWidth: .infinity, alignment: .leading)
        .ivBrutal(Color(hex: 0x0F172A))
    }
}

struct VehicleSwitchMenu: View {
    @Environment(AppStore.self) private var store
    var body: some View {
        if store.vehicles.count > 1 {
            Menu { ForEach(store.vehicles) { vehicle in Button { store.selectedVehicleID = vehicle.id } label: { if vehicle.id == store.selectedVehicle?.id { Label("\(vehicle.manufacturer) \(vehicle.model)", systemImage: "checkmark") } else { Text("\(vehicle.manufacturer) \(vehicle.model)") } } } } label: { Label("Đổi xe", systemImage: "arrow.left.arrow.right") }.buttonStyle(.ivChip)
        }
    }
}

/// Styled like a real plate: white, black outline, monospaced.
struct PlateChip: View { let plate: String; var body: some View { Text(plate).font(.subheadline.monospaced().weight(.black)).foregroundStyle(Color(hex: 0x0F172A)).padding(.horizontal, 10).padding(.vertical, 5).background(.white, in: RoundedRectangle(cornerRadius: 6)).overlay { RoundedRectangle(cornerRadius: 6).strokeBorder(IVColor.ink, lineWidth: 2) }.accessibilityLabel("Biển số \(plate)") } }

struct StatTile<Accessory: View>: View {
    let icon: String; let title: String; let value: String; var valueColor: Color = IVColor.ink
    @ViewBuilder var accessory: () -> Accessory
    var body: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 6) {
                Image(systemName: icon).font(.iv(.headline)).foregroundStyle(IVColor.primary).accessibilityHidden(true)
                Text(title).font(.iv(.caption, .medium)).foregroundStyle(.secondary)
                Text(value).font(.iv(.headline, .black)).monospacedDigit().foregroundStyle(valueColor).lineLimit(2).minimumScaleFactor(0.8)
            }
            Spacer(minLength: 0)
            accessory()
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(12)
            .background(IVColor.background, in: RoundedRectangle(cornerRadius: IVRadius.control)).overlay { RoundedRectangle(cornerRadius: IVRadius.control).strokeBorder(IVColor.ink, lineWidth: 1.5) }
            .accessibilityElement(children: .combine)
    }
}
extension StatTile where Accessory == EmptyView {
    init(icon: String, title: String, value: String, valueColor: Color = IVColor.ink) { self.init(icon: icon, title: title, value: value, valueColor: valueColor) { EmptyView() } }
}

struct BookingRow: View {
    let booking: Booking
    var body: some View {
        HStack(spacing: 14) {
            VStack(spacing: 2) { Text(booking.startsAt.formatted(.dateTime.weekday(.abbreviated).locale(.vi))).font(.iv(.caption2, .heavy)); Text(booking.startsAt.formatted(.dateTime.day())).font(.iv(.title2, .black)) }.foregroundStyle(.white).frame(width: 58, height: 62).ivBrutal(IVColor.primaryFill, radius: IVRadius.control, shadow: 3)
            VStack(alignment: .leading, spacing: 4) {
                HStack { IVStatusBadge(text: booking.statusText, color: booking.status == "cancelled" ? IVColor.sosText : booking.status == "confirmed" ? IVColor.success : IVColor.accentText); Spacer(); Text(booking.code).font(.caption.monospaced().weight(.bold)).foregroundStyle(.secondary) }
                Text(booking.package.title).font(.iv(.headline, .heavy)).lineLimit(2)
                Label(booking.startsAt.formatted(Date.FormatStyle(date: .omitted, time: .shortened, locale: .vi)), systemImage: "clock").font(.iv(.subheadline)).foregroundStyle(.secondary)
                Label(booking.branch.name, systemImage: "mappin.and.ellipse").font(.iv(.subheadline)).foregroundStyle(.secondary).lineLimit(1)
            }
        }.ivSurface().accessibilityElement(children: .combine)
    }
}

struct ActionTile: View {
    let title: String; let icon: String; let chip: Color; let iconColor: Color; var labelColor: Color = IVColor.ink
    var body: some View {
        VStack(spacing: 10) {
            Image(systemName: icon).font(.iv(.title3, .bold)).foregroundStyle(iconColor).frame(width: 46, height: 46).ivBrutal(chip, radius: 12, shadow: 0)
            Text(title).font(.iv(.caption, .heavy)).foregroundStyle(labelColor).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.75)
        }.frame(maxWidth: .infinity, minHeight: 104).padding(.horizontal, 4).ivBrutal(radius: 16, shadow: 3)
    }
}
