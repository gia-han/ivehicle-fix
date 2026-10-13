import SwiftUI

@main
struct iVehicleApp: App {
    @State private var store = AppStore()

    init() {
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
        }
    }
}

