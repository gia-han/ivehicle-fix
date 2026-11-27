import SwiftUI
import MapKit

struct MapView: View {
    @Environment(AppStore.self) private var store
    @Binding var rescuePresented: Bool
    @State private var position: MapCameraPosition = .region(.init(center: .init(latitude: 10.7769, longitude: 106.7009), span: .init(latitudeDelta: 0.2, longitudeDelta: 0.2)))
    @State private var visibleCenter = CLLocationCoordinate2D(latitude: 10.7769, longitude: 106.7009)
    @State private var parking: CLLocationCoordinate2D?
    @State private var selectedBranchID: String?
    private var selectedBranch: ServiceBranch? { store.branches.first { $0.id == selectedBranchID } }

    var body: some View {
        Map(position: $position, selection: $selectedBranchID) {
            UserAnnotation()
            if let parking { Marker("Vị trí xe đã lưu", systemImage: "parkingsign.circle.fill", coordinate: parking).tint(IVColor.primary) }
            ForEach(store.branches) { branch in
                if let lat = branch.latitude, let lon = branch.longitude { Marker(branch.name, systemImage: "wrench.and.screwdriver.fill", coordinate: .init(latitude: lat, longitude: lon)).tint(IVColor.primaryFill).tag(branch.id) }
            }
        }
        .onMapCameraChange { context in visibleCenter = context.region.center }
        .mapControls { MapUserLocationButton(); MapCompass() }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 10) {
                if let branch = selectedBranch { branchCard(branch) }
                HStack {
                    Button { parking = visibleCenter } label: { Label("Lưu vị trí xe", systemImage: "parkingsign") }.buttonStyle(.bordered)
                    if parking != nil { Button("Tìm xe") { if let parking { position = .region(.init(center: parking, span: .init(latitudeDelta: 0.01, longitudeDelta: 0.01))) } }.buttonStyle(.bordered) }
                }
                RescueButton { rescuePresented = true }
            }.padding().background(.ultraThinMaterial)
        }
        .sensoryFeedback(.selection, trigger: selectedBranchID)
        .sensoryFeedback(.success, trigger: parking.map { "\($0.latitude),\($0.longitude)" })
        .animation(.snappy, value: selectedBranchID)
        .navigationTitle("Bản đồ").navigationBarTitleDisplayMode(.inline).toolbarBackground(.visible, for: .navigationBar)
    }

    private func branchCard(_ branch: ServiceBranch) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(branch.name).font(.iv(.headline, .black))
                    if !branch.address.isEmpty { Text(branch.address).font(.iv(.subheadline)).foregroundStyle(IVColor.muted).lineLimit(2) }
                    Label("Mở cửa \(branch.openingHour):00–\(branch.closingHour):00", systemImage: "clock").font(.iv(.caption, .medium)).foregroundStyle(IVColor.muted)
                }
                Spacer()
                Button { selectedBranchID = nil } label: { Image(systemName: "xmark").font(.iv(.subheadline, .heavy)) }.buttonStyle(.ivChip).accessibilityLabel("Đóng")
            }
            HStack {
                if let lat = branch.latitude, let lon = branch.longitude, let url = URL(string: "https://maps.apple.com/?daddr=\(lat),\(lon)") {
                    Link(destination: url) { Label("Chỉ đường", systemImage: "arrow.triangle.turn.up.right.diamond.fill").frame(maxWidth: .infinity) }.buttonStyle(.bordered)
                }
                NavigationLink { BookingFlowView(branch: branch) } label: { Label("Đặt lịch", systemImage: "calendar.badge.plus").frame(maxWidth: .infinity) }.buttonStyle(.borderedProminent)
            }
            Text("Vị trí chi nhánh là tạm thời, có thể lệch khoảng 3 km.").font(.iv(.caption2)).foregroundStyle(IVColor.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading).ivSurface()
        .transition(.move(edge: .bottom).combined(with: .opacity))
    }
}
