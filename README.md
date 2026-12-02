# iVehicle

iVehicle is being consolidated into **one Expo / React Native app** with a shared Fastify API and database. The Expo app lives in `apps/technician/` (the directory name is retained for now) and routes users to customer, technician, dispatch, warehouse, or admin workspaces based on the role returned by the backend.

The former SwiftUI customer app in `iVehicle/` and web console at `/console` remain in the repository as legacy/reference interfaces. They are not separate data stores; online data is shared through `backend/`. Core console functions are now available in the Expo role workspaces; remaining customer flows and production integrations are listed in [`apps/technician/RELEASE.md`](apps/technician/RELEASE.md).

## Run locally on Windows

### Cách đơn giản nhất

Trên Windows, người dùng chỉ cần tải toàn bộ thư mục xuống rồi nhấn đúp:

1. `setup.cmd` — tự cài Node.js nếu thiếu, tạo `.env` và cài toàn bộ dependency.
2. `start.cmd` — tự mở backend và ứng dụng web.

Trong VS Code nhấn **F5** để chạy cấu hình **iVehicle: Chrome (Full Stack)**. VS Code tự chuẩn bị backend, Expo Web và mở Chrome tại `http://localhost:8081` khi sẵn sàng.

### Chạy thủ công

Use two PowerShell terminals. Set up the backend once:

```powershell
Set-Location C:\Project\ivehicle\backend
Copy-Item .env.example .env
# Set SESSION_SECRET in .env, then:
npm install
npm run dev
```

In the second terminal:

```powershell
Set-Location C:\Project\ivehicle\apps\technician
npm install
npm run check:backend
npm run web
```

The default API URL is `http://localhost:8080` for web/iOS Simulator and `http://10.0.2.2:8080` for Android Emulator. Set `EXPO_PUBLIC_API_URL` to a reachable HTTPS URL when using a physical device or production backend.

For a demo, the backend must explicitly set `ALLOW_DEV_LOGIN=true`; login then offers fixed demo accounts for customer, technician, dispatch, warehouse and admin, created the first time each is selected. Never enable this on production. Garage staff can otherwise sign in with a one-time code issued by an admin. iOS customers can use Sign in with Apple when the Apple capability and backend `APPLE_BUNDLE_ID` are configured. Customer production login on Android is not implemented yet.

Android native builds require Android Studio, an SDK, and an AVD. iOS native builds require macOS/Xcode or the Codemagic simulator workflow below. This Windows environment has not verified native builds on physical iOS/Android devices.

## Validation

```powershell
Set-Location C:\Project\ivehicle\apps\technician
npm run typecheck
npm run lint
npm test
```

Backend tests:

```powershell
Set-Location C:\Project\ivehicle\backend
npm test
```

## iOS Simulator demo

The root `codemagic.yaml` runs app checks, generates the Expo iOS project, builds an unsigned simulator app, and packages `AppBuild.zip`. Upload the artifact to Appetize for browser-based demo. It is not a signed IPA for App Store distribution.

## Current scope and known gaps

The Expo app focuses on rescue requests, dispatch and location overview, SOS, customer vehicle records and rescue proposals, fleet/duty, rescue stock, ledger, and admin accounts/audit/payment reconciliation. Appointment booking and scheduled maintenance are not exposed in the active Expo workflows; legacy API routes and stored records remain for compatibility. iOS native APNs registration is connected; it requires APNs credentials on the backend, while Android push still needs FCM credentials. GPS demo coordinates are generated only when the backend explicitly reports `devLogin: true` and are labeled in the UI. Remaining gaps include Android customer authentication, some SwiftUI customer flows, native push on Android and SSE/realtime for garage, production configuration, and device-level validation; see [`apps/technician/RELEASE.md`](apps/technician/RELEASE.md).

See [`apps/technician/README.md`](apps/technician/README.md) for Expo setup and role workflows, [`backend/README.md`](backend/README.md) for API/deployment configuration, and [`docs/SPEC.md`](docs/SPEC.md) for product scope.
