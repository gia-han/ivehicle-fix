# Ứng dụng iVehicle (Expo)

React Native (Expo SDK 58, TypeScript), một app native đa vai trò dùng **API và cơ sở dữ liệu chung** trong `../../backend` (cổng 8080). App hiện có workspace kỹ thuật viên, khách hàng, điều phối, kho và quản trị; quyền thật do backend quyết định. Không chạy backend riêng. Repo `ivehicle-backend` không được app này sử dụng.

## Chạy

Khởi động API dùng chung trong `backend/` trước. Từ PowerShell tại thư mục gốc repo:

```powershell
Set-Location apps/technician
npm install
npm run check:backend
npm run web
```

Trên iOS Simulator và web, app mặc định gọi `http://localhost:8080`. Trên Android Emulator, app tự dùng `http://10.0.2.2:8080` để truy cập backend trên máy Windows. Với điện thoại thật hoặc API ở máy khác, đặt `$env:EXPO_PUBLIC_API_URL` thành URL/IP phù hợp trước khi chạy Expo.

```bash
npm install
npm run check:backend                      # chỉ đọc: /health và /catalog/branches
EXPO_PUBLIC_API_URL=http://<IP máy dev>:8080 npx expo start --ios
```

- Máy thật không gọi được `localhost` của máy dev; dùng IP LAN của máy dev hoặc URL server.
- iOS khách hàng: **Sign in with Apple** (`POST /auth/apple`); bundle ID phải khớp `APPLE_BUNDLE_ID` phía backend.
- Nhân viên gara: email và mã đăng nhập một lần do quản trị viên cấp (`POST /auth/code`).
- Tài khoản demo 5 role chỉ hiện khi `/health` trả `devLogin: true` (backend `ALLOW_DEV_LOGIN=true`); tài khoản được tạo ở lần chọn đầu. Không bật trên production.
- Android khách hàng chưa có phương thức đăng nhập production; hiện đăng nhập được bằng chế độ demo khi backend bật dev login. Không dùng mã demo thay cho xác thực thật.
- `EXPO_PUBLIC_DEV_EMAIL` / `EXPO_PUBLIC_DEV_CODE` chỉ điền sẵn form nhân viên khi phát triển. Đừng đặt mã thật trong tệp được commit.

## Android Emulator trên Windows

1. Cài Android Studio, rồi trong SDK Manager cài Android SDK Platform-Tools và Android Emulator.
2. Trong Device Manager tạo Android Virtual Device (AVD), tải system image và khởi động AVD ít nhất một lần.
3. Trong VS Code Settings tìm `Emulator Configuration` → `Emulator Path Windows` và điền thư mục emulator, thường là:

   `C:\Users\<WindowsUser>\AppData\Local\Android\Sdk\emulator`

   Có thể kiểm tra bằng PowerShell:

   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -list-avds
   ```

4. Chạy backend, mở AVD bằng extension, rồi từ `apps/technician/` chạy `npm run android`. Lần đầu Android/Gradle có thể cần tải thêm SDK components.

## Workspace và luồng làm việc

| Vai trò | Chức năng hiện có trong app |
|---|---|
| Khách hàng | Quản lý xe, gửi cứu hộ, theo dõi trạng thái/báo giá, nghiệm thu/đánh giá |
| Kỹ thuật viên | Nhận ca, chẩn đoán, báo giá, ghi phụ tùng/thanh toán, chia sẻ vị trí và gửi SOS |
| Điều phối | Hàng đợi và sơ đồ vị trí, giao/đổi kỹ thuật viên, xử lý SOS, hồ sơ xe, đội xe và quyết định cứu hộ thay khách |
| Kho | Tồn kho theo chi nhánh/xe, cảnh báo sắp hết, nhập/chuyển/xuất hủy, tạo phụ tùng và sổ giao dịch |
| Quản trị | Toàn bộ workspace điều phối/kho, tổng quan, tài khoản/mã đăng nhập, thu hồi quyền, nhật ký kiểm toán và đối soát khoản thu |

Settings chỉ cho chuyển vai trò demo khi backend bật dev login.
Khi GPS không sẵn sàng, tọa độ ngẫu nhiên chỉ được dùng nếu `/health` xác nhận `devLogin: true`; app hiển thị cảnh báo “tọa độ demo”. Backend production không bật dev login thì app yêu cầu vị trí GPS thật.

Backend quyết định trạng thái: `requested → assigned → en_route → on_site → quote_review → quote_sent → in_progress → awaiting_acceptance → completed` (có nhánh từ chối, hết hạn nhận ca, `unresolved` và `cancelled`); chuyển sai thứ tự trả 409.

| Trạng thái | Việc làm được trong app | API |
|---|---|---|
| `assigned` | Nhận ca hoặc từ chối kèm lý do | `POST .../accept`, `POST .../decline` |
| `en_route` / `on_site` | Dẫn đường, chia sẻ vị trí, chụp ảnh hiện trạng, chẩn đoán | `POST .../status`, `POST .../photos`, `POST .../diagnosis` |
| `quote_review` / `quote_sent` | Chờ điều phối duyệt rồi chờ khách quyết định báo giá | `POST .../quote` |
| `in_progress` | Ghi phụ tùng từ kho xe, hoàn phụ tùng, báo giá bổ sung, chụp ảnh sau xử lý và bàn giao | `POST .../parts`, `POST .../parts/return`, `POST .../result` |
| `awaiting_acceptance` | Ghi nhận khoản đã thu; khách nghiệm thu hoặc báo còn vấn đề | `POST .../payments`; khách gọi `POST .../acceptance` |

Kỹ thuật viên chỉ thấy ca được giao. App còn có vào/ra ca, xem tồn kho xe và gửi SOS tới điều phối. Phụ tùng không vượt phần phụ tùng trong báo giá đã duyệt; ảnh hiện trạng/sau xử lý là điều kiện cho báo giá/bàn giao.

## Giới hạn hiện tại

- Đây chưa phải bản production hoàn chỉnh: Android chưa có đăng nhập khách production; một số luồng khách hàng từ SwiftUI cũ như iVehicle AI, OCR và hồ sơ xe nâng cao chưa được port hết.
- Sign in with Apple cần capability Apple và bundle ID `com.ivehicle.customer`; chỉ xác minh được khi build native và cấu hình đúng backend.
- App iOS đăng ký APNs token sau khi cấp quyền và nhận cảnh báo native cả khi đang mở; máy chủ cần `APNS_KEY_FILE`, `APNS_KEY_ID`, `APNS_TEAM_ID`. Android chưa có FCM credentials nên cảnh báo vẫn làm mới khi app đang mở.
- Workspace gara làm mới dữ liệu định kỳ mỗi 15 giây; chưa kết nối SSE trực tiếp. Web Push trên console cần cấu hình VAPID riêng.
- Chưa có nhắn tin khách–kỹ thuật viên.
- Thanh toán chỉ ghi nhận tiền mặt/chuyển khoản tại chỗ, chưa tích hợp cổng thanh toán.
- Cần build native và kiểm tra quyền GPS/camera, APNs, VoiceOver, Dynamic Type, Dark Mode, mạng yếu và luồng đăng xuất trên thiết bị thật.
- Ảnh tối đa 5 MB và 20 ảnh mỗi ca (giới hạn của server).

## Kiểm thử

```bash
npm test          # tests logic, GPS demo fallback và hợp đồng API
npm run typecheck
```

Chưa kiểm thử với tài khoản kỹ thuật viên thật vì cần mã đăng nhập do quản trị viên cấp. Đã kiểm trên Simulator: màn đăng nhập gọi được backend thật và hiện đúng lỗi tiếng Việt của server khi sai mã.

## Giao diện theo HIG của Apple

Rà soát theo bảy nguyên tắc: rõ ràng, nhường chỗ cho nội dung, chiều sâu, nhất quán, phản hồi, người dùng chủ động, toàn vẹn thẩm mỹ gồm trợ năng.

| Nguyên tắc | Cách làm |
|---|---|
| Rõ ràng | Mỗi bước có một câu chỉ việc tiếp theo (`HINT`); trạng thái = chấm màu + chữ; số tiền dùng chữ số đều |
| Nhường chỗ cho nội dung | Màu hệ thống (`PlatformColor`), nền inset-grouped, một màu nhấn duy nhất |
| Chiều sâu | Sheet `pageSheet` cho hoàn tất và phụ tùng; thanh hành động ghim đáy |
| Nhất quán | Một bộ thành phần `src/ui.tsx`: thanh điều hướng, Large Title, hàng danh sách, nút 50pt, action sheet gốc |
| Phản hồi | Haptic khi thành công/lỗi, nút có trạng thái đang xử lý, kéo xuống để làm mới |
| Người dùng chủ động | Hộp xác nhận trước việc không hoàn tác (hoàn tất, đăng xuất); sheet có "Huỷ" và kéo xuống để đóng |
| Trợ năng | Dark Mode, Dynamic Type (tiêu đề co vừa khung, hàng xếp dọc khi chữ rất lớn), vùng chạm ≥ 44pt, nhãn trợ năng |

Chưa làm: vuốt cạnh trái để quay lại và Large Title thu gọn khi cuộn (cần `@react-navigation/native-stack`), Reduce Motion.

## Chạy trên iOS Simulator

- Bàn phím phần cứng của giả lập có thể ở bố cục AZERTY nên gõ `@` và số dễ sai; dùng `EXPO_PUBLIC_DEV_EMAIL`.
- Đặt vị trí giả lập: `xcrun simctl location booted set 10.78,106.70`. Chọn "Allow While Using App" khi được hỏi quyền vị trí.
- Chạy `expo start` với `CI=1` thì Metro không theo dõi file: sửa mã xong phải khởi động lại Metro (thêm `--clear`) và `xcrun simctl terminate booted host.exp.Exponent` trước khi mở lại.
- Kiểm tra giao diện: `xcrun simctl ui booted appearance dark` và `... content_size accessibility-extra-large` (trả về `light` và `large`).
