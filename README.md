# iVehicle iOS

Native SwiftUI MVP cho khách hàng, hỗ trợ iOS 18+. Trọng tâm sản phẩm: bảo dưỡng, sửa chữa minh bạch và cứu hộ dựa trên vị trí điện thoại.

## Đã triển khai

- App shell 5 tab, giao diện sáng/tối theo hệ thống và Dynamic Type.
- Danh sách/chi tiết/thêm xe; OCR ảnh đăng ký bằng Vision, luôn yêu cầu người dùng xác nhận.
- Domain services cho lịch bảo dưỡng, báo giá sửa chữa và ước tính cứu hộ.
- Phê duyệt/từ chối hạng mục sửa chữa; breakdown phụ tùng, nhân công và thuế.
- MapKit, lưu vị trí đỗ xe trong phiên, yêu cầu location theo ngữ cảnh cứu hộ.
- Activity, chi phí, profile và AI assistant demo có cảnh báo giới hạn.
- Đặt lịch dịch vụ 3 bước (gói → chi nhánh, ngày, khung giờ → xác nhận); lịch hẹn chưa gửi tới chi nhánh.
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

