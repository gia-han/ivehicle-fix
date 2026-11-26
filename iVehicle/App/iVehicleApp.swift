import SwiftUI

@main
struct iVehicleApp: App {
    @State private var store = AppStore(storeURL: AppStore.defaultURL, api: APIConfig.baseURL.map { APIClient(baseURL: $0) }, keychain: KeychainTokenStore())
    @Environment(\.scenePhase) private var scenePhase
    @UIApplicationDelegateAdaptor(PushDelegate.self) private var push

    init() {
        IVFont.register()
        #if DEBUG
        print("[iVehicle] App initialized")
        #endif
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .task { push.store = store }
                .onAppear {
                    #if DEBUG
                    print("[iVehicle] Root view appeared")
                    #endif
                }
                // Live updates (rescue jobs, and notices when the garage changes a booking, quote or service log) while the app is open.
                .task(id: scenePhase == .active && store.isConnected) {
                    guard scenePhase == .active && store.isConnected else { return }
                    await store.refresh() // catch up on what changed while the app was in the background
                    await store.followRescues()
                }
                // shortcut: saves when the app leaves the foreground, so a crash loses unsaved changes; save per change once a backend sync exists
                .onChange(of: scenePhase) { _, phase in
                    guard phase != .active else { return }
                    do { try store.save() } catch {
                        #if DEBUG
                        print("[iVehicle] Save failed: \(error)")
                        #endif
                    }
                }
        }
    }
}

