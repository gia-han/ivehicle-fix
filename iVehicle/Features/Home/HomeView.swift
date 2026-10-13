import SwiftUI

struct HomeView: View {
    @Environment(AppStore.self) private var store
    @Binding var rescuePresented: Bool
    var record: MaintenanceRecord? { store.selectedVehicle.flatMap { vehicle in store.maintenance.first { $0.vehicleID == vehicle.id } } }
    var due: MaintenanceDue? { guard let vehicle = store.selectedVehicle, let record else { return nil }; return MaintenanceScheduler.calculate(record: record, currentOdometer: vehicle.odometer) }
    var pendingProposal: RepairProposal? { store.proposals.first { $0.decision == .pending && $0.vehicleID == store.selectedVehicle?.id } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                if store.offline { Label("Đang xem dữ liệu lưu lúc \(store.lastUpdated.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, locale: .vi)))", systemImage: "wifi.slash").font(.caption).foregroundStyle(IVColor.accentText) }
                if let vehicle = store.selectedVehicle { vehicleCard(vehicle) }
                NavigationLink { BookingFlowView() } label: { bookingCTA }.buttonStyle(.plain)
                if let pendingProposal { approvalCard(pendingProposal) }
                IVSectionHeader(title: "Tiện ích nhanh")
                HStack(spacing: 10) {
                    NavigationLink { MaintenanceView() } label: { ActionTile(title: "Bảo dưỡng", icon: "wrench.fill") }
                    NavigationLink { RepairView() } label: { ActionTile(title: "Sửa chữa", icon: "gearshape.2.fill") }
                    Button { rescuePresented = true } label: { ActionTile(title: "Cứu hộ 24/7", icon: "sos", color: IVColor.sosText) }.accessibilityHint("Mở quy trình yêu cầu cứu hộ")
                    NavigationLink { ActivityView() } label: { ActionTile(title: "Lịch sử", icon: "clock.arrow.circlepath") }
                }.buttonStyle(.plain)
                IVSectionHeader(title: "Lịch hẹn gần nhất")
                if let booking = store.nextBooking { BookingRow(booking: booking) } else { Text("Chưa có lịch hẹn sắp tới.").foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading).ivSurface() }
                VStack(alignment: .leading, spacing: 10) { Label("Chi phí gần đây", systemImage: "chart.line.uptrend.xyaxis").font(.headline); Text(store.expenses.reduce(0) { $0 + $1.amountVND }.formatted(.currency(code: "VND"))).font(.title2.bold()); Text("Dữ liệu demo cục bộ, không phải giao dịch ngân hàng.").font(.caption).foregroundStyle(.secondary) }.frame(maxWidth: .infinity, alignment: .leading).ivSurface()
                NavigationLink { AIAssistantView() } label: { Label("Hỏi iVehicle AI", systemImage: "sparkles").frame(maxWidth: .infinity).padding() }.buttonStyle(.bordered)
            }.padding()
        }
        .background(IVColor.background)
        .navigationTitle("Trang chủ")
    }

    private func vehicleCard(_ vehicle: Vehicle) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Xe đang chọn".uppercased()).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                    Text("\(vehicle.manufacturer) \(vehicle.model)").font(.title2.bold())
                    PlateChip(plate: vehicle.plateNumber)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 10) {
                    VehicleSwitchMenu()
                    Image(systemName: vehicle.vehicleType == .motorcycle ? "motorcycle.fill" : "car.side.fill").font(.system(size: 40)).foregroundStyle(IVColor.primary).accessibilityHidden(true)
                }
            }
            HStack(spacing: 10) {
                StatTile(icon: "gauge.with.dots.needle.67percent", title: "ODO thực tế", value: "\(vehicle.odometer.formatted()) km")
                if let due, let record {
                    StatTile(icon: "calendar", title: "Bảo dưỡng tiếp theo", value: due.isOverdue ? "Đã quá hạn" : "\(due.remainingDays) ngày · \(due.remainingKilometres.formatted()) km", valueColor: due.isOverdue ? IVColor.sosText : IVColor.ink, progress: min(1, max(0, Double(record.intervalKilometres - due.remainingKilometres) / Double(record.intervalKilometres))))
                }
            }.fixedSize(horizontal: false, vertical: true)
        }.ivSurface()
    }

    private var bookingCTA: some View {
        HStack(spacing: 14) {
            Image(systemName: "calendar.badge.plus").font(.title2).frame(width: 52, height: 52).background(.white, in: RoundedRectangle(cornerRadius: IVRadius.control)).foregroundStyle(IVColor.primaryFill)
            VStack(alignment: .leading, spacing: 4) { Text("Đặt lịch dịch vụ").font(.title3.bold()); Text("Chọn gói bảo dưỡng, chi nhánh và giờ hẹn").font(.subheadline).lineLimit(2) }
            Spacer(minLength: 0)
            Image(systemName: "arrow.up.right").font(.headline).frame(width: 44, height: 44).background(.white, in: Circle()).foregroundStyle(IVColor.primaryFill).accessibilityHidden(true)
        }
        .foregroundStyle(.white).padding(IVSpacing.md)
        .background(IVColor.primaryFill, in: RoundedRectangle(cornerRadius: IVRadius.card, style: .continuous))
    }

    private func approvalCard(_ proposal: RepairProposal) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Cần bạn phê duyệt".uppercased(), systemImage: "exclamationmark.circle.fill").font(.caption.weight(.bold)).foregroundStyle(IVColor.accent)
            Text("Báo giá: \(proposal.component)").font(.title3.bold())
            HStack(alignment: .firstTextBaseline) { Text("Chi phí ước tính").font(.subheadline).opacity(0.8); Text(proposal.total.formatted(.currency(code: "VND"))).font(.title.bold()).foregroundStyle(IVColor.accent) }
            NavigationLink { RepairView() } label: { Label("Xem & duyệt ngay", systemImage: "arrow.right") }.buttonStyle(.ivPrimary)
        }
        .foregroundStyle(.white).padding(IVSpacing.md).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(hex: 0x0F172A), in: RoundedRectangle(cornerRadius: IVRadius.card, style: .continuous))
        .overlay { RoundedRectangle(cornerRadius: IVRadius.card, style: .continuous).stroke(IVColor.border) }
    }
}

struct VehicleSwitchMenu: View {
    @Environment(AppStore.self) private var store
    var body: some View {
        if store.vehicles.count > 1 {
            Menu { ForEach(store.vehicles) { vehicle in Button { store.selectedVehicleID = vehicle.id } label: { if vehicle.id == store.selectedVehicle?.id { Label("\(vehicle.manufacturer) \(vehicle.model)", systemImage: "checkmark") } else { Text("\(vehicle.manufacturer) \(vehicle.model)") } } } } label: { Label("Đổi xe", systemImage: "arrow.left.arrow.right").font(.subheadline.weight(.semibold)) }.buttonStyle(.bordered)
        }
    }
}

struct PlateChip: View { let plate: String; var body: some View { Text(plate).font(.subheadline.monospaced().weight(.bold)).padding(.horizontal, 10).padding(.vertical, 4).overlay { RoundedRectangle(cornerRadius: 6).stroke(IVColor.ink, lineWidth: 1.5) }.accessibilityLabel("Biển số \(plate)") } }

struct StatTile: View {
    let icon: String; let title: String; let value: String; var valueColor: Color = IVColor.ink; var progress: Double?
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: icon).foregroundStyle(IVColor.primary).accessibilityHidden(true)
            Text(title).font(.caption).foregroundStyle(.secondary)
            Text(value).font(.subheadline.bold()).foregroundStyle(valueColor).lineLimit(2).minimumScaleFactor(0.8)
            if let progress { ProgressView(value: progress).tint(IVColor.primary) }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(12).background(IVColor.background, in: RoundedRectangle(cornerRadius: IVRadius.control)).accessibilityElement(children: .combine)
    }
}

struct BookingRow: View {
    let booking: Booking
    var body: some View {
        HStack(spacing: 14) {
            VStack(spacing: 2) { Text(booking.startsAt.formatted(.dateTime.weekday(.abbreviated).locale(.vi))).font(.caption2.weight(.bold)); Text(booking.startsAt.formatted(.dateTime.day())).font(.title2.bold()) }.frame(width: 56, height: 60).foregroundStyle(.white).background(IVColor.primaryFill, in: RoundedRectangle(cornerRadius: IVRadius.control))
            VStack(alignment: .leading, spacing: 4) {
                HStack { IVStatusBadge(text: "Chờ xác nhận", color: IVColor.accentText); Spacer(); Text(booking.code).font(.caption.monospaced()).foregroundStyle(.secondary) }
                Text(booking.package.title).font(.headline).lineLimit(2)
                Label(booking.startsAt.formatted(Date.FormatStyle(date: .omitted, time: .shortened, locale: .vi)), systemImage: "clock").font(.subheadline).foregroundStyle(.secondary)
                Label(booking.branch.name, systemImage: "mappin.and.ellipse").font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
            }
        }.ivSurface().accessibilityElement(children: .combine)
    }
}

struct ActionTile: View { let title: String; let icon: String; var color: Color = IVColor.primary; var body: some View { VStack(spacing: 10) { Image(systemName: icon).font(.title2).foregroundStyle(color); Text(title).font(.caption.weight(.semibold)).foregroundStyle(color == IVColor.primary ? IVColor.ink : color).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.75) }.frame(maxWidth: .infinity, minHeight: 92).padding(.horizontal, 4).background(IVColor.surface, in: RoundedRectangle(cornerRadius: 18)).overlay { RoundedRectangle(cornerRadius: 18).stroke(IVColor.border) } } }
