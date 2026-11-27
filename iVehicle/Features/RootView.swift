import SwiftUI
import UIKit
import AuthenticationServices

struct RootView: View {
    @Environment(AppStore.self) private var store
    @State private var rescuePresented = false
    @AppStorage("appearance") private var appearance = "system"
    @AppStorage("maintenanceReminders") private var remindersOn = false
    var body: some View {
        Group {
            if case .signedOut = store.session { SignInView() } else {
                TabView {
                    NavigationStack { HomeView(rescuePresented: $rescuePresented) }.tabItem { Label("Trang chủ", systemImage: "house.fill") }
                    NavigationStack { VehicleListView(rescuePresented: $rescuePresented) }.tabItem { Label("Phương tiện", systemImage: "car.fill") }
                    NavigationStack { MapView(rescuePresented: $rescuePresented) }.tabItem { Label("Bản đồ", systemImage: "map.fill") }
                    NavigationStack { ActivityView() }.tabItem { Label("Hoạt động", systemImage: "clock.fill") }
                    NavigationStack { ProfileView() }.tabItem { Label("Cá nhân", systemImage: "person.crop.circle.fill") }
                }
            }
        }.tint(IVColor.primary) // on the root so sheets get it too
        .sheet(isPresented: $rescuePresented) { NavigationStack { RescueFlowView() }.tint(IVColor.primary) }
        .task(id: store.session == .signedIn) { await store.refresh() }
        // Push: ask once after sign-in (server accounts only), then iOS hands the device token to PushDelegate.
        .task(id: store.session == .signedIn && store.isConnected) {
            guard store.session == .signedIn, store.isConnected, await ReminderScheduler.requestPermission() else { return }
            UIApplication.shared.registerForRemoteNotifications()
        }
        .overlay { PushTargetSheet() }
        // Keep local reminders in step with the data (new record, ODO change, vehicle removed, sign-out).
        .task(id: ReminderKey(on: remindersOn && store.session == .signedIn, reminders: store.maintenanceReminders)) {
            if remindersOn && store.session == .signedIn { await ReminderScheduler.reschedule(store.maintenanceReminders) } else { await ReminderScheduler.cancelAll() }
        }
        .alert("Không thực hiện được", isPresented: Binding(get: { store.errorMessage != nil }, set: { if !$0 { store.errorMessage = nil } })) { Button("OK", role: .cancel) {} } message: { Text(store.errorMessage ?? "") }
        .preferredColorScheme(appearance == "dark" ? .dark : appearance == "light" ? .light : nil)
        .font(.iv(.body)) // default for text without an explicit style (lists, forms, buttons)
        .sensoryFeedback(.impact(weight: .heavy), trigger: rescuePresented) { _, opened in opened }
    }
}

/// Opens what a tapped push notification is about: the rescue job, or the vehicle (bookings, quotes, service log).
private struct PushTargetSheet: View {
    @Environment(AppStore.self) private var store
    @State private var rescuePresented = false
    var body: some View {
        @Bindable var store = store
        Color.clear.allowsHitTesting(false).sheet(item: $store.pushTarget) { target in
            NavigationStack {
                Group {
                    switch target {
                    case .rescue(let id): RescueJobView(jobID: id)
                    case .vehicle(let id): VehicleDetailView(vehicleID: id, rescuePresented: $rescuePresented)
                    }
                }.toolbar { ToolbarItem(placement: .cancellationAction) { Button("Đóng") { store.pushTarget = nil } } }
            }.tint(IVColor.primary).sheet(isPresented: $rescuePresented) { NavigationStack { RescueFlowView() }.tint(IVColor.primary) }
        }
    }
}

private struct ReminderKey: Equatable { let on: Bool; let reminders: [MaintenanceReminder] }

struct SignInView: View {
    @Environment(AppStore.self) private var store
    @State private var email = ""
    @State private var busy = false

    var body: some View {
        NavigationStack {
            VStack(spacing: 20) {
                Spacer()
                Image(systemName: "car.side.fill").font(.system(size: 56)).foregroundStyle(.white).frame(width: 110, height: 90).ivBrutal(IVColor.primaryFill, radius: IVRadius.card)
                Text("iVehicle").font(.iv(.largeTitle, .black))
                Text("Sổ bảo dưỡng, báo giá sửa chữa và gọi cứu hộ cho xe của bạn.").multilineTextAlignment(.center).foregroundStyle(IVColor.muted)
                if store.isConnected {
                    SignInWithAppleButton(.signIn) { $0.requestedScopes = [.fullName, .email] } onCompletion: { result in
                        guard case .success(let auth) = result, let credential = auth.credential as? ASAuthorizationAppleIDCredential,
                              let tokenData = credential.identityToken, let token = String(data: tokenData, encoding: .utf8) else {
                            if case .failure(let error) = result, (error as? ASAuthorizationError)?.code != .canceled { store.errorMessage = "Không đăng nhập được với Apple." }
                            return
                        }
                        let name = [credential.fullName?.familyName, credential.fullName?.givenName].compactMap { $0 }.joined(separator: " ")
                        Task { busy = true; await store.attempt { try await store.signInWithApple(identityToken: token, displayName: name) }; busy = false }
                    }
                    .frame(height: 50).clipShape(RoundedRectangle(cornerRadius: IVRadius.control))
                    #if DEBUG
                    VStack(spacing: 10) {
                        TextField("Email (máy chủ dev)", text: $email).textContentType(.emailAddress).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled().textFieldStyle(.roundedBorder)
                        Button { Task { busy = true; await store.attempt { try await store.signIn(email: email.trimmingCharacters(in: .whitespaces)) }; busy = false } } label: { Text(busy ? "Đang đăng nhập…" : "Đăng nhập bằng email (dev)") }
                            .buttonStyle(.ivPrimary).disabled(busy || !email.contains("@"))
                    }
                    #endif
                    Button("Dùng bản demo offline") { store.useOfflineDemo() }.font(.iv(.footnote))
                } else {
                    Button("Vào bản demo") { store.session = .signedIn }.buttonStyle(.ivPrimary)
                    Text("Bản demo cục bộ, chưa kết nối máy chủ.").font(.iv(.caption)).foregroundStyle(IVColor.muted)
                }
                Spacer()
            }.padding()
        }
    }
}
