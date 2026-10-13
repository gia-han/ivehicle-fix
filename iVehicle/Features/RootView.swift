import SwiftUI

struct RootView: View {
    @Environment(AppStore.self) private var store
    @State private var rescuePresented = false
    @AppStorage("appearance") private var appearance = "system"
    var body: some View {
        Group {
            if case .signedOut = store.session { SignInView() } else {
                TabView {
                    NavigationStack { HomeView(rescuePresented: $rescuePresented) }.tabItem { Label("Trang chủ", systemImage: "house.fill") }
                    NavigationStack { VehicleListView(rescuePresented: $rescuePresented) }.tabItem { Label("Phương tiện", systemImage: "car.fill") }
                    NavigationStack { MapView(rescuePresented: $rescuePresented) }.tabItem { Label("Bản đồ", systemImage: "map.fill") }
                    NavigationStack { ActivityView() }.tabItem { Label("Hoạt động", systemImage: "clock.fill") }
                    NavigationStack { ProfileView() }.tabItem { Label("Cá nhân", systemImage: "person.crop.circle.fill") }
                }.tint(IVColor.primary)
            }
        }.sheet(isPresented: $rescuePresented) { NavigationStack { RescueFlowView() } }
        .preferredColorScheme(appearance == "dark" ? .dark : appearance == "light" ? .light : nil)
        .fontDesign(.rounded)
        .sensoryFeedback(.impact(weight: .heavy), trigger: rescuePresented) { _, opened in opened }
    }
}

struct SignInView: View {
    @Environment(AppStore.self) private var store
    @State private var email = ""
    var body: some View { NavigationStack { VStack(spacing: 24) { Spacer(); Image(systemName: "car.side.fill").font(.system(size: 64)).foregroundStyle(IVColor.primary); Text("iVehicle").font(.largeTitle.bold()); Text("Quản lý bảo dưỡng, sửa chữa minh bạch và cứu hộ.").multilineTextAlignment(.center).foregroundStyle(.secondary); TextField("Email", text: $email).textContentType(.emailAddress).keyboardType(.emailAddress).textFieldStyle(.roundedBorder); Button("Đăng nhập demo") { store.session = .signedIn }.buttonStyle(.ivPrimary); Text("Bản demo cục bộ. Chưa kết nối email, Google, Apple hoặc OTP.").font(.caption).foregroundStyle(.secondary); Spacer() }.padding() } }
}

