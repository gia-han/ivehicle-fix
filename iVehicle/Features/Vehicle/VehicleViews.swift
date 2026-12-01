import SwiftUI
import PhotosUI
import Vision

struct VehicleListView: View {
    @Environment(AppStore.self) private var store
    @Binding var rescuePresented: Bool
    @State private var adding = false
    var body: some View {
        List {
            ForEach(store.vehicles) { vehicle in
                NavigationLink {
                    VehicleDetailView(vehicleID: vehicle.id, rescuePresented: $rescuePresented)
                } label: {
                    HStack(spacing: 14) {
                        Image(systemName: vehicle.vehicleType == .motorcycle ? "motorcycle.fill" : "car.side.fill")
                            .font(.iv(.title2))
                            .foregroundStyle(IVColor.primary)
                            .frame(width: 44)
                        VStack(alignment: .leading) {
                            HStack {
                                Text("\(vehicle.manufacturer) \(vehicle.model)").font(.iv(.headline))
                                if vehicle.isPrimary {
                                    Image(systemName: "star.fill")
                                        .foregroundStyle(.yellow)
                                        .accessibilityLabel("Xe chính")
                                }
                            }
                            Text("\(vehicle.plateNumber) · \(String(vehicle.modelYear)) · \(vehicle.odometer.formatted()) km")
                                .font(.iv(.subheadline))
                                .foregroundStyle(IVColor.muted)
                        }
                    }
                }
                .swipeActions {
                    Button("Xe chính") { Task { await store.attempt { try await store.setPrimary(vehicle.id) } } }
                        .tint(IVColor.primary)
                }
            }
        }
        .contentMargins(.bottom, 88, for: .scrollContent) // keep the last row clear of the SOS button
        .overlay(alignment: .bottomTrailing) { if !store.rescues.contains(where: \.isOpen) { SOSFloatingButton { rescuePresented = true }.padding() } }
        .ivList().navigationTitle("Phương tiện")
        .toolbar {
            Button { adding = true } label: { Label("Thêm xe", systemImage: "plus") }
        }
        .sheet(isPresented: $adding) { NavigationStack { AddVehicleView() }.tint(IVColor.primary) }
    }
}

struct AddVehicleView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var photo: PhotosPickerItem?
    @State private var plate = ""
    @State private var vin = ""
    @State private var manufacturer = ""
    @State private var model = ""
    @State private var year: Int? // no default: a preset year gets saved unchecked
    @State private var odometer = 0
    @State private var type = VehicleType.car
    @State private var propulsion = PropulsionType.gasoline
    @State private var segment = CarSegment.ab
    @State private var isScanning = false
    @State private var error: String?
    var body: some View { Form { Section("Quét đăng ký xe") { PhotosPicker(selection: $photo, matching: .images) { Label("Chọn ảnh đăng ký", systemImage: "doc.viewfinder") }.disabled(isScanning).onChange(of: photo) { _, item in Task { await recognize(item) } }; if isScanning { ProgressView("Đang nhận dạng...") }; Text("OCR chỉ điền nháp. Hãy kiểm tra và xác nhận trước khi lưu.").font(.iv(.caption)).foregroundStyle(IVColor.muted); if let error { Text(error).foregroundStyle(IVColor.sosText) } }
        Section("Thông tin đã kiểm tra") { TextField("Biển số", text: $plate).textInputAutocapitalization(.characters); TextField("VIN / số khung", text: $vin).textInputAutocapitalization(.characters); TextField("Hãng", text: $manufacturer); TextField("Mẫu xe", text: $model); Picker("Năm sản xuất", selection: $year) { Text("Chọn năm").tag(Int?.none); ForEach((1980...Calendar.current.component(.year, from: .now) + 1).reversed(), id: \.self) { Text(String($0)).tag(Int?.some($0)) } }; LabeledContent("ODO (km)") { TextField("ODO (km)", value: $odometer, format: .number).keyboardType(.numberPad).multilineTextAlignment(.trailing) }; Picker("Loại xe", selection: $type) { ForEach(VehicleType.allCases, id: \.self) { Text($0.rawValue).tag($0) } }; Picker("Động lực", selection: $propulsion) { ForEach(PropulsionType.allCases, id: \.self) { Text($0.rawValue).tag($0) } }; if type == .car { Picker("Phân khúc", selection: $segment) { ForEach(CarSegment.allCases, id: \.self) { Text($0.rawValue).tag($0) } } } }
    }.scrollDismissesKeyboard(.immediately).ivList().navigationTitle("Thêm phương tiện").navigationBarTitleDisplayMode(.inline).toolbar { ToolbarItem(placement: .cancellationAction) { Button("Hủy") { dismiss() } }; ToolbarItem(placement: .confirmationAction) { Button("Xác nhận") { let vehicle = Vehicle(ownerID: store.vehicles.first?.ownerID ?? UUID(), plateNumber: plate, vin: vin, manufacturer: manufacturer, model: model, modelYear: year ?? 0, vehicleType: type, propulsionType: propulsion, odometer: odometer, carSegment: type == .car ? segment : nil); Task { if await store.attempt({ try await store.addVehicle(vehicle) }) { dismiss() } } }.disabled(plate.trimmingCharacters(in: .whitespaces).isEmpty || manufacturer.isEmpty || model.isEmpty || year == nil) } } }
    private func recognize(_ item: PhotosPickerItem?) async { guard let item else { return }; error = nil; isScanning = true; defer { isScanning = false }
        do {
            guard let data = try await item.loadTransferable(type: Data.self) else { throw CocoaError(.fileReadCorruptFile) }
            // Vision is synchronous and slow; keep it off the main thread so the form stays responsive.
            let text = try await Task.detached { let request = VNRecognizeTextRequest(); request.recognitionLevel = .accurate; request.recognitionLanguages = ["vi-VN", "en-US"]; try VNImageRequestHandler(data: data).perform([request]); return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n") }.value
            let result = VehicleRegistrationParser.parse(text)
            if result.plateNumber == nil, result.vin == nil, result.manufacturer == nil { error = "Không nhận dạng được thông tin. Vui lòng nhập thủ công."; return }
            plate = result.plateNumber ?? plate; vin = result.vin ?? vin; manufacturer = result.manufacturer ?? manufacturer
        } catch { self.error = "Không thể đọc ảnh. Vui lòng nhập thủ công." }
    }
}

struct VehicleDetailView: View {
    @Environment(AppStore.self) private var store
    let vehicleID: UUID; @Binding var rescuePresented: Bool
    @State private var newOdometer = ""
    @State private var odometerError: String?
    @State private var confirmDelete = false
    @FocusState private var odometerFocused: Bool
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        if let vehicle = store.vehicles.first(where: { $0.id == vehicleID }) {
            List {
                Section { LabeledContent("Biển số", value: vehicle.plateNumber); LabeledContent("VIN", value: vehicle.vin.isEmpty ? "Chưa cập nhật" : vehicle.vin); LabeledContent("ODO", value: "\(vehicle.odometer.formatted()) km"); LabeledContent("Động lực", value: vehicle.propulsionType.rawValue) } header: { Text("Tổng quan") }
                Section {
                    HStack { TextField("ODO mới (km)", text: $newOdometer).onChange(of: newOdometer) { _, text in let digits = text.filter(\.isASCII).filter(\.isNumber); if digits != text { newOdometer = digits } }.keyboardType(.numberPad).focused($odometerFocused); Button("Cập nhật") { odometerFocused = false; update(vehicle) }.buttonStyle(.bordered).disabled(Int(newOdometer) == nil) }
                    if let odometerError { Text(odometerError).font(.iv(.footnote)).foregroundStyle(IVColor.sosText) }
                } header: { Text("Cập nhật ODO") } footer: { Text("Lịch bảo dưỡng theo km được tính lại từ số này.") }
                Section("Hồ sơ") { NavigationLink("Bảo dưỡng") { MaintenanceView(vehicleID: vehicleID) }; NavigationLink("Sửa chữa & báo giá") { RepairView(vehicleID: vehicleID) }; NavigationLink("Chi phí") { ExpenseView(vehicleID: vehicleID) }; NavigationLink("Tài liệu") { IVEmptyState(icon: "doc.text", title: "Chưa có tài liệu", detail: "Lưu bảo hiểm, đăng kiểm và hóa đơn sẽ có ở bản sau.") }; NavigationLink("Hỏi AI về xe này") { AIAssistantView(vehicleID: vehicleID) } }
                if vehicle.vehicleType == .car {
                    Section {
                        Picker("Phân khúc", selection: Binding(get: { vehicle.carSegment ?? .ab }, set: { segment in Task { await store.attempt { try await store.updateCarSegment(vehicleID, to: segment) } } })) {
                            ForEach(CarSegment.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                        }
                    } header: { Text("Bảng giá dịch vụ") } footer: { Text("Đang dùng bảng giá \(vehicle.serviceClass.title).") }
                }
                Section {
                    Button("Xóa xe", role: .destructive) { confirmDelete = true }
                        // Attached to the button so the iPad/popover form points at it.
                        .confirmationDialog("Xóa \(vehicle.manufacturer) \(vehicle.model)?", isPresented: $confirmDelete, titleVisibility: .visible) {
                            Button("Xóa xe", role: .destructive) { Task { if await store.attempt({ try await store.deleteVehicle(vehicleID) }) { dismiss() } } }
                        } message: { Text("Không thể hoàn tác.") }
                } footer: { Text("Xóa cả lịch sử bảo dưỡng, chi phí, báo giá và lịch hẹn của xe này.") }
                // Rescue pricing uses the selected vehicle, so select this one first.
                Section { RescueButton { store.selectedVehicleID = vehicleID; rescuePresented = true }.listRowInsets(.init()).listRowBackground(Color.clear) }
            }.scrollDismissesKeyboard(.immediately).ivList().navigationTitle("\(vehicle.manufacturer) \(vehicle.model)")
        } else { IVEmptyState(icon: "car", title: "Không tìm thấy xe", detail: "Xe này đã bị xóa.") }
    }

    private func update(_ vehicle: Vehicle) {
        guard let kilometres = Int(newOdometer) else { return }
        Task {
            do { try await store.updateOdometer(vehicleID, to: kilometres); newOdometer = ""; odometerError = nil }
            catch { odometerError = error.localizedDescription }
        }
    }
}

/// Shown wherever a feature needs a vehicle and the account has none yet.
struct AddFirstVehiclePrompt: View {
    var detail = "Thêm xe để đặt lịch, theo dõi bảo dưỡng và gọi cứu hộ."
    @State private var adding = false
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Chưa có xe", systemImage: "car.badge.gearshape").font(.iv(.title3, .black))
            Text(detail).font(.iv(.subheadline)).foregroundStyle(IVColor.muted)
            Button { adding = true } label: { Label("Thêm xe", systemImage: "plus") }.buttonStyle(.ivPrimary)
        }
        .frame(maxWidth: .infinity, alignment: .leading).ivSurface()
        .sheet(isPresented: $adding) { NavigationStack { AddVehicleView() }.tint(IVColor.primary) }
    }
}
