import SwiftUI

struct ProfileView: View {
    @Environment(AppStore.self) private var store
    @AppStorage("appearance") private var appearance = "system"
    @AppStorage("maintenanceReminders") private var remindersOn = false
    @State private var name = ""
    @State private var remindersBlocked = false
    @State private var phone = ""
    @FocusState private var nameFocused: Bool

    var body: some View {
        List {
            Section {
                if let account = store.account {
                    LabeledContent("Email", value: account.email ?? "Ẩn qua Apple")
                    HStack {
                        Text("Tên").frame(width: 92, alignment: .leading); TextField("Tên hiển thị", text: $name).textContentType(.name).focused($nameFocused).submitLabel(.done)
                        Button("Lưu") { nameFocused = false; Task { await store.attempt { try await store.updateDisplayName(name) } } }
                            .buttonStyle(.bordered).disabled(name.trimmingCharacters(in: .whitespaces) == account.displayName)
                    }
                    HStack {
                        Text("Điện thoại").frame(width: 92, alignment: .leading); TextField("Số điện thoại", text: $phone).keyboardType(.phonePad).textContentType(.telephoneNumber).focused($nameFocused)
                        Button("Lưu") { nameFocused = false; Task { await store.attempt { try await store.updatePhone(PhoneNumber.normalized(phone) ?? "") } } }
                            .buttonStyle(.bordered).disabled((PhoneNumber.normalized(phone) == nil && !phone.isEmpty) || (PhoneNumber.normalized(phone) ?? "") == (account.phone ?? ""))
                    }
                } else {
                    Label(store.isConnected ? "Đang tải tài khoản…" : "Bản demo offline, chưa có tài khoản", systemImage: "person.crop.circle")
                }
            } header: { Text("Tài khoản") } footer: { Text("Kỹ thuật viên được giao việc cứu hộ của bạn sẽ thấy số này để gọi, chỉ trong lúc xử lý.") }
            Section {
                Picker("Giao diện", selection: $appearance) { Text("Hệ thống").tag("system"); Text("Sáng").tag("light"); Text("Tối").tag("dark") }
                Toggle(isOn: $remindersOn) { Label("Nhắc lịch bảo dưỡng", systemImage: "bell.badge") }
                if remindersBlocked { Text("Thông báo đang bị tắt cho iVehicle. Bật lại trong Cài đặt > Thông báo > iVehicle.").font(.iv(.footnote)).foregroundStyle(IVColor.accentText); OpenSettingsButton() }
            } header: { Text("Ứng dụng") } footer: { Text("Nhắc trước 7 ngày và đúng ngày đến hạn, lúc 9:00. Mốc theo km chỉ ghi kèm trong lời nhắc, vì máy không biết lúc nào bạn chạy tới số km đó.") }
            Section { NavigationLink { PrivacyView() } label: { Label("Quyền riêng tư & dữ liệu", systemImage: "hand.raised") } }
            Section { Button("Đăng xuất", role: .destructive) { store.signOut() } }
            Section { Text("iVehicle \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") · \(store.isConnected ? "Đã kết nối máy chủ" : "Chế độ demo offline")").font(.iv(.caption)).foregroundStyle(IVColor.muted) }
        }
        .scrollDismissesKeyboard(.immediately)
        .ivList().navigationTitle("Cá nhân")
        .sensoryFeedback(.success, trigger: store.account?.displayName)
        .onAppear { name = store.account?.displayName ?? ""; phone = store.account?.phone ?? "" }
        .onChange(of: store.account?.phone) { _, new in phone = new ?? "" }
        .onChange(of: store.account?.displayName) { _, new in name = new ?? "" }
        .onChange(of: remindersOn) { _, on in
            guard on else { return }
            Task { if !(await ReminderScheduler.requestPermission()) { remindersOn = false; remindersBlocked = true } else { remindersBlocked = false } }
        }
    }
}

struct PrivacyView: View {
    @Environment(AppStore.self) private var store
    @State private var confirmDelete = false

    var body: some View {
        List {
            Section("iVehicle lưu gì") {
                Label("Thông tin xe, lịch sử bảo dưỡng, chi phí, báo giá và lịch hẹn của bạn.", systemImage: "car")
                Label("Vị trí chỉ được lấy khi bạn bấm lấy vị trí lúc gọi cứu hộ, để tính quãng đường kéo xe.", systemImage: "location")
                Label("Câu hỏi gửi iVehicle AI được chuyển tới Google Gemini để trả lời; máy chủ iVehicle không lưu nội dung, chỉ đếm số câu hỏi để giới hạn sử dụng.", systemImage: "bubble.left.and.text.bubble.right")
                Label("Ảnh giấy đăng ký chỉ được đọc trên máy để điền thông tin, không tải lên.", systemImage: "doc.viewfinder")
            }
            if store.isConnected && store.account != nil {
                Section {
                    Button("Xóa tài khoản", role: .destructive) { confirmDelete = true }
                } footer: { Text("Xóa vĩnh viễn tài khoản cùng toàn bộ xe, lịch sử, báo giá và lịch hẹn trên máy chủ. Không thể hoàn tác.") }
            }
        }
        .ivList().navigationTitle("Quyền riêng tư")
        .confirmationDialog("Xóa tài khoản iVehicle?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Xóa vĩnh viễn", role: .destructive) { Task { await store.attempt { try await store.deleteAccount() } } }
        } message: { Text("Toàn bộ dữ liệu của bạn sẽ bị xóa và không khôi phục được.") }
    }
}
