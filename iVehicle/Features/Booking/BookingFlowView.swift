import SwiftUI

struct BookingFlowView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var step = 1
    @State private var package: ServicePackage?
    @State private var branch: ServiceBranch?
    @State private var day = Calendar.current.startOfDay(for: .now)
    @State private var slot: Date?
    @State private var booked: Booking?
    @State private var sending = false
    /// Opened from a branch on the map: that branch is already picked in step 2.
    init(branch: ServiceBranch? = nil) { _branch = State(initialValue: branch) }

    private var days: [Date] { (0..<7).compactMap { Calendar.current.date(byAdding: .day, value: $0, to: Calendar.current.startOfDay(for: .now)) } }
    private var slots: [Date] { branch.map { BookingScheduler.slots(on: day, at: $0) } ?? [] }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let booked {
                    ContentUnavailableView { Label { Text("Đã gửi yêu cầu đặt lịch").font(.iv(.title2, .black)) } icon: { Image(systemName: "checkmark.seal.fill").foregroundStyle(IVColor.success).symbolEffect(.bounce, options: .nonRepeating, value: booked.id) } } description: { Text("Mã \(booked.code) · \(booked.startsAt.bookingTimeText)\n\(store.isConnected ? "Chi nhánh sẽ xác nhận lịch hẹn với bạn." : "Bản demo cục bộ: lịch hẹn chưa được gửi tới chi nhánh.")") }.transition(.scale(scale: 0.9).combined(with: .opacity))
                    BookingRow(booking: booked)
                } else {
                    StepIndicator(step: step) { if $0 < step { step = $0 } }
                    switch step {
                    case 1: packageStep
                    case 2: scheduleStep
                    default: confirmStep
                    }
                }
            }.padding()
        }
        .background(IVColor.background)
        // Open on the first day that still has a slot, not on a fully booked today.
        .onChange(of: branch, initial: true) { if slots.isEmpty, let open = days.first(where: { date in branch.map { !BookingScheduler.slots(on: date, at: $0).isEmpty } ?? false }) { day = open } }
        .navigationTitle("Đặt lịch dịch vụ").navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) {
            Group {
                if booked != nil { Button("Xong") { dismiss() } }
                else if step == 1 { Button("Tiếp tục") { step = 2 }.disabled(package == nil) }
                else if step == 2 { Button("Tiếp tục") { step = 3 }.disabled(slot == nil) }
                else { Button(sending ? "Đang gửi…" : "Xác nhận đặt lịch") { confirm() }.disabled(sending) }
            }.buttonStyle(.ivPrimary).padding().background(.bar)
        }
        .sensoryFeedback(.selection, trigger: [package?.id, branch?.id, slot.map { "\($0)" }])
        .sensoryFeedback(.success, trigger: booked?.id)
        // Switching to a vehicle with a different price list invalidates the chosen package.
        .onChange(of: store.selectedVehicle?.serviceClass) { _, newClass in if package?.serviceClass != newClass { package = nil; step = 1 } }
        .onChange(of: branch) { slot = nil }
        .onChange(of: day) { slot = nil }
    }

    private var packageStep: some View {
        VStack(alignment: .leading, spacing: 12) {
            IVSectionHeader(title: "Chọn gói dịch vụ")
            if store.selectedVehicle == nil { AddFirstVehiclePrompt(detail: "Bảng giá tùy loại xe. Thêm xe để chọn gói dịch vụ.") }
            if let vehicle = store.selectedVehicle { Text("Bảng giá cho \(vehicle.serviceClass.title) · \(vehicle.manufacturer) \(vehicle.model)").font(.iv(.subheadline)).foregroundStyle(IVColor.muted) }
            ForEach(store.selectedVehicle.map(store.packages(for:)) ?? []) { item in
                Button { package = item } label: { PackageCard(package: item, selected: package == item) }.buttonStyle(.plain)
            }
        }
    }

    private var scheduleStep: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let vehicle = store.selectedVehicle {
                VStack(alignment: .leading, spacing: 10) {
                    HStack { IVSectionHeader(title: "Phương tiện áp dụng"); Spacer(); VehicleSwitchMenu() }
                    HStack(spacing: 12) {
                        Image(systemName: vehicle.vehicleType == .motorcycle ? "motorcycle.fill" : "car.side.fill").font(.iv(.title2)).foregroundStyle(IVColor.primary).accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 4) { Text("\(vehicle.manufacturer) \(vehicle.model)").font(.iv(.headline)); HStack { PlateChip(plate: vehicle.plateNumber); Text("ODO: \(vehicle.odometer.formatted()) km").font(.iv(.subheadline)).foregroundStyle(IVColor.muted) } }
                    }
                }.ivSurface()
            }
            if let package {
                VStack(alignment: .leading, spacing: 10) {
                    HStack { IVSectionHeader(title: "Gói dịch vụ đã chọn"); Spacer(); Button("Sửa đổi") { step = 1 }.buttonStyle(.ivChip) }
                    PackageCard(package: package, selected: false)
                }
            }
            VStack(alignment: .leading, spacing: 10) {
                IVSectionHeader(title: "Chọn chi nhánh tiếp nhận")
                ForEach(store.branches) { item in
                    Button { branch = item } label: {
                        HStack(alignment: .top, spacing: 12) {
                            Image(systemName: branch == item ? "mappin.circle.fill" : "mappin.circle").font(.iv(.title2)).foregroundStyle(IVColor.primary)
                            VStack(alignment: .leading, spacing: 4) { Text(item.name).font(.iv(.headline)); Text(item.address).font(.iv(.subheadline)).foregroundStyle(IVColor.muted); Text("Giờ mở: \(item.openingHour):00 – \(item.closingHour):00").font(.iv(.caption)).foregroundStyle(IVColor.muted) }
                            Spacer(minLength: 0)
                        }.selectableCard(branch == item)
                    }.buttonStyle(.plain).accessibilityAddTraits(branch == item ? .isSelected : [])
                }
            }
            if branch != nil {
                VStack(alignment: .leading, spacing: 10) {
                    IVSectionHeader(title: "Chọn ngày & khung giờ")
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(days, id: \.self) { date in
                                Button { day = date } label: {
                                    VStack(spacing: 2) { Text(Calendar.current.isDateInToday(date) ? "Hôm nay" : date.formatted(.dateTime.weekday(.abbreviated).locale(.vi))).font(.iv(.caption, .semibold)); Text(date.formatted(.dateTime.day())).font(.iv(.title3, .bold)) }.frame(width: 72, height: 60).selectableCard(day == date, padding: 0)
                                }.buttonStyle(.plain).accessibilityAddTraits(day == date ? .isSelected : [])
                            }
                        }
                    }
                    if slots.isEmpty { Text("Hết khung giờ trong ngày này. Vui lòng chọn ngày khác.").font(.iv(.subheadline)).foregroundStyle(IVColor.muted) }
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 76))], spacing: 8) {
                        ForEach(slots, id: \.self) { time in
                            Button { slot = time } label: { Text(time.formatted(Date.FormatStyle(date: .omitted, time: .shortened, locale: .vi))).font(.iv(.subheadline, .semibold)).frame(maxWidth: .infinity, minHeight: 44).selectableCard(slot == time, padding: 0) }.buttonStyle(.plain).accessibilityAddTraits(slot == time ? .isSelected : [])
                        }
                    }
                }
            }
        }
    }

    private var confirmStep: some View {
        VStack(alignment: .leading, spacing: 10) {
            IVSectionHeader(title: "Xác nhận lịch hẹn")
            VStack(spacing: 10) {
                if let vehicle = store.selectedVehicle { LabeledContent("Xe", value: "\(vehicle.manufacturer) \(vehicle.model) · \(vehicle.plateNumber)") }
                if let package { LabeledContent("Gói", value: package.title) }
                if let branch { LabeledContent("Chi nhánh", value: branch.name) }
                if let slot { LabeledContent("Thời gian", value: slot.bookingTimeText) }
                Divider()
                if let package { LabeledContent("Giá tham khảo") { Text(package.priceVND.formatted(.currency(code: "VND"))).font(.iv(.title3, .bold)) } }
            }.ivSurface()
            Text("Giá cuối cùng do chi nhánh xác nhận sau khi kiểm tra xe.").font(.iv(.caption)).foregroundStyle(IVColor.muted)
        }
    }

    private func confirm() {
        guard let vehicle = store.selectedVehicle, let package, let branch, let slot else { return }
        Task {
            sending = true; defer { sending = false }
            await store.attempt {
                let booking = try await store.book(vehicleID: vehicle.id, package: package, branch: branch, startsAt: slot)
                withAnimation(.spring(duration: 0.35)) { booked = booking }
            }
        }
    }
}

private struct StepIndicator: View {
    let step: Int; let onSelect: (Int) -> Void
    private let titles = ["Gói dịch vụ", "Thời gian & Trạm", "Xác nhận"]
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Bước \(step) / 3").font(.iv(.caption, .semibold)).foregroundStyle(IVColor.muted)
            HStack(alignment: .top, spacing: 0) {
                ForEach(1...3, id: \.self) { index in
                    // Only finished steps are tappable; .disabled() would also dim the current step.
                    if index < step { Button { onSelect(index) } label: { item(index) }.buttonStyle(.plain).accessibilityLabel("Bước \(index): \(titles[index - 1]), đã xong") }
                    else { item(index).accessibilityElement(children: .ignore).accessibilityLabel("Bước \(index): \(titles[index - 1])\(index == step ? ", hiện tại" : "")") }
                }
            }
        }.ivSurface()
    }

    private func item(_ index: Int) -> some View {
        VStack(spacing: 6) {
            ZStack {
                Circle().fill(index < step ? IVColor.primaryFill : index == step ? IVColor.accent : IVColor.surface).overlay { Circle().strokeBorder(IVColor.ink.opacity(index > step ? 0.3 : 1), lineWidth: 2) }
                if index < step { Image(systemName: "checkmark").font(.iv(.headline)).foregroundStyle(.white) } else { Text("\(index)").font(.iv(.headline)).foregroundStyle(index == step ? IVColor.onAccent : IVColor.muted) }
            }.frame(width: 40, height: 40)
            Text(titles[index - 1]).font(.iv(.caption, index == step ? .bold : .regular)).foregroundStyle(index > step ? IVColor.muted : IVColor.ink).multilineTextAlignment(.center)
        }.frame(maxWidth: .infinity)
    }
}

private struct PackageCard: View {
    let package: ServicePackage; let selected: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(package.title).font(.iv(.headline))
            Text(package.detail).font(.iv(.subheadline)).foregroundStyle(IVColor.muted)
            Divider()
            HStack { Text("Giá tham khảo").font(.iv(.subheadline)); Spacer(); Text(package.priceVND.formatted(.currency(code: "VND"))).font(.iv(.headline)).foregroundStyle(IVColor.primary) }
        }.selectableCard(selected).accessibilityElement(children: .combine).accessibilityAddTraits(selected ? .isSelected : [])
    }
}

private extension View {
    /// Selected cards pop out with a hard shadow; the rest sit flat.
    func selectableCard(_ selected: Bool, padding: CGFloat = IVSpacing.md) -> some View {
        self.padding(padding)
            .ivBrutal(selected ? IVColor.primary.opacity(0.18) : IVColor.surface, radius: IVRadius.control, shadow: selected ? 4 : 0)
            .animation(.snappy(duration: 0.18), value: selected)
    }
}

extension Date {
    /// "9:00 · Thứ Hai, 30/11/2026": time first, the way people say an appointment.
    var bookingTimeText: String {
        let vi = Locale(identifier: "vi_VN")
        return "\(formatted(Date.FormatStyle(date: .omitted, time: .shortened, locale: vi))) · \(formatted(.dateTime.weekday(.wide).locale(vi))), \(formatted(.dateTime.day(.twoDigits).month(.twoDigits).year().locale(vi)))"
    }
}
