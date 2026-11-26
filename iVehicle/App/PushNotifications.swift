import UIKit
import UserNotifications

/// Registers this iPhone with APNs and routes taps on notifications (push and local reminders share the delegate).
@MainActor final class PushDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    /// Set by the app once its store exists; a tap that launched the app waits here until then.
    var store: AppStore? { didSet { if let store, let pending { store.openPush(pending); self.pending = nil } } }
    private var pending: [String: String]?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self // before launch ends, so a tap that opened the app is delivered
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        Task { await store?.registerDevice(hex) }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: any Error) {
        #if DEBUG
        print("[iVehicle] Push registration failed: \(error.localizedDescription)") // e.g. no Push capability in the signing profile
        #endif
    }

    // Shown as a banner even while the app is open; the live stream has usually updated the screen already.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        var info: [String: String] = [:]
        for (key, value) in response.notification.request.content.userInfo { if let key = key as? String, let value = value as? String { info[key] = value } }
        await open(info)
    }

    private func open(_ info: [String: String]) {
        if let store { store.openPush(info) } else { pending = info }
    }
}
