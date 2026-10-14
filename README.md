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

## Ranh giới xác minh

Máy tạo project chỉ có Command Line Tools, chưa có Xcode.app nên chưa thể chạy `xcodebuild` hoặc Simulator. Đăng nhập, backend PostgreSQL, đồng bộ, payment, push notification, AI provider và realtime rescue hiện là abstraction/demo, không phải tích hợp production.

Trước khi phát hành cần kiểm tra lại trên Xcode/iPhone thật: compile, permission copy, VoiceOver, Dynamic Type, dark/light, network/offline, privacy manifest, signing và App Store requirements.

