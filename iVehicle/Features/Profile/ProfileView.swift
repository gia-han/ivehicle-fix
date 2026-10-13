import SwiftUI

struct ProfileView: View {
    @Environment(AppStore.self) private var store; @AppStorage("appearance") private var appearance = "system"
    var body: some View { List { Section("Tài khoản") { Label("Thông tin cá nhân", systemImage: "person.text.rectangle"); Label("Xác thực", systemImage: "lock.shield"); Label("Tài liệu", systemImage: "doc.text") }; Section("Ứng dụng") { Picker("Giao diện", selection: $appearance) { Text("Hệ thống").tag("system"); Text("Sáng").tag("light"); Text("Tối").tag("dark") }; Label("Thông báo", systemImage: "bell"); Label("Quyền riêng tư", systemImage: "hand.raised") }; Section { Button("Đăng xuất", role: .destructive) { store.session = .signedOut } }; Section { Text("Bản MVP cục bộ. Đăng nhập, đồng bộ, push và thanh toán chưa kết nối dịch vụ production.").font(.caption).foregroundStyle(.secondary) } }.navigationTitle("Cá nhân").preferredColorScheme(appearance == "dark" ? .dark : appearance == "light" ? .light : nil) }
}

