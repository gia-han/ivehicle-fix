import SwiftUI
import MapKit

struct MapView: View {
    @Environment(AppStore.self) private var store
    @Binding var rescuePresented: Bool
    @State private var position: MapCameraPosition = .region(.init(center: .init(latitude: 10.7769, longitude: 106.7009), span: .init(latitudeDelta: 0.2, longitudeDelta: 0.2)))
    @State private var visibleCenter = CLLocationCoordinate2D(latitude: 10.7769, longitude: 106.7009)
    @State private var parking: CLLocationCoordinate2D?
    var body: some View { Map(position: $position) { UserAnnotation(); if let parking { Marker("Vị trí xe đã lưu", systemImage: "parkingsign.circle.fill", coordinate: parking).tint(IVColor.primary) }; ForEach(store.branches) { branch in if let lat = branch.latitude, let lon = branch.longitude { Marker(branch.name, systemImage: "wrench.and.screwdriver.fill", coordinate: .init(latitude: lat, longitude: lon)).tint(IVColor.accent) } } }.onMapCameraChange { context in visibleCenter = context.region.center }.mapControls { MapUserLocationButton(); MapCompass() }.safeAreaInset(edge: .bottom) { VStack(spacing: 10) { HStack { Button { parking = visibleCenter } label: { Label("Lưu vị trí xe", systemImage: "parkingsign") }.buttonStyle(.bordered); if parking != nil { Button("Tìm xe") { if let parking { position = .region(.init(center: parking, span: .init(latitudeDelta: 0.01, longitudeDelta: 0.01))) } }.buttonStyle(.bordered) } }; RescueButton { rescuePresented = true } }.padding().background(.ultraThinMaterial) }.navigationTitle("Bản đồ") }
}

