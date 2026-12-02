# iVehicle iOS

Native SwiftUI MVP cho khách hàng, hỗ trợ iOS 18+. Trọng tâm sản phẩm: bảo dưỡng, sửa chữa minh bạch và cứu hộ dựa trên vị trí điện thoại.

## Đã triển khai

- App shell 5 tab, giao diện sáng/tối theo hệ thống và Dynamic Type.
- Danh sách/chi tiết/thêm xe; OCR ảnh đăng ký bằng Vision, luôn yêu cầu người dùng xác nhận.
- Domain services cho lịch bảo dưỡng, báo giá sửa chữa và ước tính cứu hộ.
- Phê duyệt/từ chối hạng mục sửa chữa; breakdown phụ tùng, nhân công và thuế.
- MapKit, lưu vị trí đỗ xe trong phiên, yêu cầu location theo ngữ cảnh cứu hộ.
- Activity, chi phí, profile.
- Cá nhân: đổi tên hiển thị, nhắc lịch bảo dưỡng bằng thông báo trên máy (trước 7 ngày và đúng ngày, 9:00), trang Quyền riêng tư và xóa tài khoản.
- Trang xe: đổi phân khúc (đổi bảng giá) và xóa xe.
- iVehicle AI: hỏi đáp qua backend (Google Gemini), trả lời dựa trên dữ liệu xe và bảng giá; offline thì trả lời demo.
- Font Be Vietnam Pro (SIL OFL, `iVehicle/Resources/Fonts`), co giãn theo Dynamic Type.
- Backend Node/PostgreSQL trong `backend/` (xem `backend/README.md`); bản Debug kết nối `http://127.0.0.1:8080`.
- Đặt lịch dịch vụ 3 bước (gói → chi nhánh, ngày, khung giờ → xác nhận); lịch hẹn chưa gửi tới chi nhánh.
- 5 chi nhánh tạm (Q.7, Q.10, Bình Tân, Phú Nhuận, Thủ Đức) trên bản đồ; cứu hộ kéo xe tự tính quãng đường tới chi nhánh gần nhất. Giá tham khảo thị trường: `docs/PRICING_SOURCES.md`.
- Thêm lần bảo dưỡng, cập nhật ODO (chỉ tăng); bảo dưỡng, sửa chữa, chi phí lọc theo từng xe.
- Dữ liệu lưu cục bộ dạng JSON trong Application Support khi app vào nền; file không đọc được được giữ lại, không bị ghi đè.
- Swift Package tests cho OCR mapping, maintenance, quotation, rescue pricing và trạng thái app (`AppStore`: phê duyệt sửa chữa, thêm xe, xe chính, đặt lịch, lưu/đọc dữ liệu, bảo dưỡng, ODO).

## Chạy và kiểm thử

1. Mở `iVehicle.xcodeproj` bằng Xcode 16+.
2. Chọn Development Team và một iPhone/Simulator iOS 18+.
3. Build/Run scheme `iVehicle`.
4. Tests chạy bằng `./test.sh` (tự thêm đường dẫn framework Testing khi chỉ có Command Line Tools; nhận mọi tham số của `swift test`).

## Build iOS Simulator trên Codemagic và Appetize

`codemagic.yaml` ở thư mục gốc chạy Swift Package tests, build target `iVehicle` cho iOS Simulator (không cần ký app), rồi đóng gói `AppBuild.zip`. Workflow chạy khi push hoặc khi có Pull Request nhắm vào `main`. Dùng bản Release để app trong simulator trên cloud gọi API production thay vì `localhost` của máy cá nhân.

Để bật CI, kết nối repository GitHub với Codemagic, chọn cấu hình `codemagic.yaml` từ nhánh `main` và tạo webhook trong phần Webhooks của ứng dụng Codemagic. Sau khi build thành công, tải `AppBuild.zip` trong Artifacts rồi tải lên Appetize để chạy thử. Đây là app dành cho iOS Simulator, không phải IPA để phát hành App Store.

## Một workspace, một API dùng chung

- `iVehicle/`: app khách hàng iOS.
- `apps/technician/`: app kỹ thuật viên Expo; hướng dẫn chạy ở [`apps/technician/README.md`](apps/technician/README.md).
- `backend/`: API và cơ sở dữ liệu dùng chung cho app khách, app kỹ thuật viên và console gara.

Hai app phải trỏ tới cùng URL API để đọc/ghi cùng một nguồn dữ liệu. Không chạy backend thay thế trong repo `ivehicle-backend`; repo đó được giữ riêng để đối chiếu, còn ứng dụng kỹ thuật viên đã nằm trong workspace này.

Chạy backend trong PowerShell từ thư mục gốc:

```powershell
Set-Location backend
Copy-Item .env.example .env
# Điền SESSION_SECRET trong .env rồi:
npm install
npm run dev
```

Sau đó chạy app kỹ thuật viên theo hướng dẫn trong README của app và giữ `EXPO_PUBLIC_API_URL` trỏ cùng backend (mặc định local là `http://localhost:8080` cho simulator).

## Ranh giới xác minh

Khi đăng nhập online, app khách và app kỹ thuật viên đọc/ghi dữ liệu nghiệp vụ qua cùng API; dữ liệu chỉ đồng bộ giữa các máy khi chúng cùng trỏ tới một backend và một cơ sở dữ liệu. Dữ liệu demo/offline không đồng bộ. Môi trường phát triển mặc định dùng PGlite cục bộ; triển khai production cần PostgreSQL bền vững và cấu hình đúng secrets.

Máy hiện tại là Windows, không có Xcode/iOS Simulator nên không thể build hoặc chạy app SwiftUI; trước khi phát hành cần kiểm tra compile, quyền riêng tư, VoiceOver, Dynamic Type, dark/light, mạng/offline, privacy manifest và signing trên Xcode/iPhone thật. Backend còn các phần cần hoàn thiện/cấu hình production như OTP khách qua nhà cung cấp SMS, object storage cho ảnh, realtime khi chạy nhiều instance, thanh toán và push; xem `backend/README.md`.

