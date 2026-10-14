import SwiftUI

@main
struct iVehicleApp: App {
    @State private var store = AppStore(storeURL: AppStore.defaultURL, api: APIConfig.baseURL.map { APIClient(baseURL: $0) }, keychain: KeychainTokenStore())
    @Environment(\.scenePhase) private var scenePhase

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
                .onAppear {
                    #if DEBUG
                    print("[iVehicle] Root view appeared")
                    #endif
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

