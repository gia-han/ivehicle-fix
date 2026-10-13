import SwiftUI
import CoreLocation

@MainActor final class LocationRequester: NSObject, ObservableObject, @preconcurrency CLLocationManagerDelegate {
    private let manager = CLLocationManager(); private var wanted = false; @Published var location: CLLocation?; @Published var denied = false
    override init() { super.init(); manager.delegate = self }
    func request() { wanted = true; if manager.authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() } else { manager.requestLocation() } }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) { location = locations.last }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { denied = (error as? CLError)?.code == .denied }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { let status = manager.authorizationStatus; denied = status == .denied || status == .restricted; if wanted, status == .authorizedWhenInUse || status == .authorizedAlways { manager.requestLocation() } }
}

struct RescueFlowView: View {
    @Environment(AppStore.self) private var store; @Environment(\.dismiss) private var dismiss
    @StateObject private var locator = LocationRequester(); @State private var problem = RescueProblem.wontStart
    @State private var distance: Decimal = 5; @State private var confirmed = false
    var estimate: Decimal { RescuePricingEngine.estimate(.init(distanceKM: distance, vehicleType: store.selectedVehicle?.vehicleType ?? .car, problem: problem, isAfterHours: false)) }
    var body: some View { Form { if confirmed { Section { ContentUnavailableView("Đã tiếp nhận yêu cầu", systemImage: "checkmark.circle.fill", description: Text("Đang chờ điều phối viên xác nhận. Theo dõi trực tiếp chỉ bật khi backend realtime được kết nối.")); LabeledContent("Ước tính", value: estimate.formatted(.currency(code: "VND"))) } } else { Section("Vị trí điện thoại") { Button { locator.request() } label: { Label(locator.location == nil ? "Cho phép và lấy vị trí" : "Đã lấy vị trí", systemImage: "location.fill") }; if locator.denied { Text("Quyền vị trí bị từ chối. Bạn có thể mở Cài đặt hoặc mô tả địa điểm cho tổng đài.").foregroundStyle(IVColor.accentText) } }; Section("Sự cố") { Picker("Loại sự cố", selection: $problem) { ForEach(RescueProblem.allCases, id: \.self) { Text($0.rawValue).tag($0) } }; LabeledContent("Khoảng cách (km)") { TextField("Khoảng cách ước tính (km)", value: $distance, format: .number).keyboardType(.decimalPad).multilineTextAlignment(.trailing) } }; Section("Giá minh bạch") { LabeledContent("Phí ước tính", value: estimate.formatted(.currency(code: "VND"))); Text("Giá cuối cùng cần được backend xác nhận theo khoảng cách, thời điểm và dịch vụ phát sinh.").font(.caption).foregroundStyle(.secondary); Button("Xác nhận yêu cầu") { confirmed = true; if let id = store.selectedVehicle?.id { store.activities.insert(.init(vehicleID: id, kind: .rescue, title: "Yêu cầu cứu hộ", detail: problem.rawValue), at: 0) } }.buttonStyle(.ivPrimary) } } }.navigationTitle("Cứu hộ").toolbar { Button("Đóng") { dismiss() } } }
}

