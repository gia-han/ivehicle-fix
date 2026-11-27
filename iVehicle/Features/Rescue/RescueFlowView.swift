import SwiftUI
import CoreLocation

@MainActor final class LocationRequester: NSObject, ObservableObject, @preconcurrency CLLocationManagerDelegate {
    private let manager = CLLocationManager(); private var wanted = false; @Published var location: CLLocation?; @Published var denied = false; @Published var locating = false; @Published var failed = false
    override init() { super.init(); manager.delegate = self }
    func request() { wanted = true; locating = true; failed = false; if manager.authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() } else { manager.requestLocation() } }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) { location = locations.last; locating = false }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { locating = false; denied = (error as? CLError)?.code == .denied; failed = !denied }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { let status = manager.authorizationStatus; denied = status == .denied || status == .restricted; if denied { locating = false }; if wanted, status == .authorizedWhenInUse || status == .authorizedAlways { manager.requestLocation() } }
}

struct RescueFlowView: View {
    @Environment(AppStore.self) private var store; @Environment(\.dismiss) private var dismiss
    @StateObject private var locator = LocationRequester(); @State private var problem = RescueProblem.wontStart
    @State private var distance: Decimal = 5; @State private var confirmed = false; @State private var sending = false; @State private var confirmedEstimate: Decimal?; @State private var confirmedJobID: UUID?
    /// Nearest branch to the phone's location; towing goes there.
    var nearest: (branch: ServiceBranch, roadKM: Double)? { locator.location.flatMap { BranchLocator.nearest(latitude: $0.coordinate.latitude, longitude: $0.coordinate.longitude, in: store.branches) } }
    /// Auto distance (rounded up to 0.1 km, kept exact as Decimal) when located, otherwise what the customer typed.
    var towKM: Decimal { nearest.map { Decimal(Int(($0.roadKM * 10).rounded(.up))) / 10 } ?? distance }
    var estimate: Decimal { RescuePricingEngine.estimate(.init(distanceKM: towKM, vehicleType: store.selectedVehicle?.vehicleType ?? .car, problem: problem, isAfterHours: RescuePricingEngine.isAfterHours(.now))) }
    var body: some View { Form { if confirmed { Section { ContentUnavailableView("Đã tiếp nhận yêu cầu", systemImage: "checkmark.circle.fill", description: Text("Điều phối viên iVehicle sẽ giao việc cho kỹ thuật viên gần nhất. Bạn theo dõi từng bước ở mục Theo dõi tiến độ.")); LabeledContent("Ước tính", value: (confirmedEstimate ?? estimate).formatted(.currency(code: "VND"))); if let confirmedJobID { NavigationLink { RescueJobView(jobID: confirmedJobID) } label: { Label("Theo dõi tiến độ", systemImage: "point.topleft.down.to.point.bottomright.curvepath") } } } } else { Section("Vị trí điện thoại") { Button { locator.request() } label: { Label(locator.locating ? "Đang lấy vị trí…" : locator.location == nil ? "Cho phép và lấy vị trí" : "Đã lấy vị trí · lấy lại", systemImage: "location.fill") }.disabled(locator.locating); if locator.failed { Text("Chưa xác định được vị trí. Ra chỗ thoáng rồi thử lại, hoặc nhập quãng đường bên dưới.").foregroundStyle(IVColor.accentText) }; if locator.denied { Text("Quyền vị trí bị từ chối. Bật lại để tự tính quãng đường kéo xe, hoặc nhập quãng đường bên dưới.").foregroundStyle(IVColor.accentText); OpenSettingsButton() } }; Section("Sự cố") { Picker("Loại sự cố", selection: $problem) { ForEach(RescueProblem.allCases, id: \.self) { Text($0.rawValue).tag($0) } }; if RescuePricingEngine.needsTowing(problem) {
                    if let nearest {
                        LabeledContent("Kéo về", value: nearest.branch.name)
                        LabeledContent("Quãng đường ước tính", value: "≈ \(towKM.formatted(.number.precision(.fractionLength(1)).locale(.vi))) km")
                        Text("Tự tính từ vị trí của bạn tới chi nhánh gần nhất. Vị trí chi nhánh đang là tạm nên có thể lệch khoảng 3 km.").font(.iv(.caption)).foregroundStyle(IVColor.muted)
                    } else {
                        LabeledContent("Quãng đường kéo (km)") { TextField("Quãng đường kéo (km)", value: $distance, format: .number).keyboardType(.decimalPad).multilineTextAlignment(.trailing) }
                        Text("Cho phép lấy vị trí ở trên để tự tính quãng đường tới chi nhánh iVehicle gần nhất.").font(.iv(.caption)).foregroundStyle(IVColor.muted)
                    }
                } }; Section("Chi phí") { LabeledContent("Phí ước tính", value: estimate.formatted(.currency(code: "VND"))); if RescuePricingEngine.isAfterHours(.now) { Text("Đã gồm phụ phí ngoài giờ (22:00–06:00).").font(.iv(.caption)).foregroundStyle(IVColor.accentText) }; Text("Giá cuối cùng do gara xác nhận theo quãng đường, thời điểm và dịch vụ phát sinh.").font(.iv(.caption)).foregroundStyle(IVColor.muted); if store.selectedVehicle == nil { AddFirstVehiclePrompt(detail: "Cần biết loại xe để điều xe cứu hộ phù hợp. Thêm xe rồi gửi yêu cầu.").listRowInsets(.init()).listRowBackground(Color.clear) } else { Button(sending ? "Đang gửi…" : "Xác nhận yêu cầu") { send() }.disabled(sending).buttonStyle(.ivPrimary) } } } }.scrollDismissesKeyboard(.immediately).ivList().navigationTitle("Cứu hộ").toolbar { Button("Đóng") { dismiss() } } }

    /// The server (or, offline, the app) settles the price; show that one after sending.
    private func send() {
        guard let vehicleID = store.selectedVehicle?.id else { return }
        Task {
            sending = true; defer { sending = false }
            await store.attempt {
                let result = try await store.requestRescue(vehicleID: vehicleID, problem: problem, latitude: locator.location?.coordinate.latitude, longitude: locator.location?.coordinate.longitude, distanceKM: towKM)
                confirmedEstimate = result.estimate; confirmedJobID = result.jobID; confirmed = true
            }
        }
    }
}
