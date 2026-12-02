# Tình trạng phát hành iVehicle

Trạng thái hiện tại: **chưa sẵn sàng phát hành production**. App Expo dùng chung API và dữ liệu, đã port các workspace gara chính, nhưng còn thiếu một số luồng khách hàng cũ và chưa xác minh build native trên thiết bị thật.

## Đã tích hợp

- Một ứng dụng Expo cho khách hàng, kỹ thuật viên, điều phối, kho và quản trị; role production lấy từ backend.
- Sign in with Apple trên iOS (`POST /auth/apple`), mã một lần cho nhân viên gara, và role switching chỉ khi backend bật `ALLOW_DEV_LOGIN`.
- Workspace khách hàng cho xe, cứu hộ GPS, báo giá/nghiệm thu và đánh giá.
- Workspace gara theo role: điều phối/hàng đợi/sơ đồ vị trí/giao việc/SOS, hồ sơ xe và báo giá cứu hộ, đội xe/ca trực, tồn kho/chuyển/xuất hủy/sổ kho, quản trị tài khoản/audit/đối soát.
- Đặt lịch hẹn và lịch bảo dưỡng định kỳ không thuộc luồng Expo hiện tại; API backend và dữ liệu cũ được giữ để tương thích.
- Tài khoản demo riêng cho khách, kỹ thuật viên, điều phối, kho và quản trị; chỉ bật khi `ALLOW_DEV_LOGIN=true`.
- App iOS đăng ký APNs token và nhận cảnh báo điều phối/SOS khi foreground hoặc background; cần cấu hình APNs keys trên backend. Android push cần FCM credentials.
- Kỹ thuật viên tự chọn chế độ “Vào ca làm” hoặc “Hết ca”; vào ca yêu cầu chọn xe trống và backend xác nhận mọi chuyển trạng thái.
- Tọa độ demo ngẫu nhiên chỉ dùng khi `/health` trả `devLogin: true`, và UI báo rõ rằng đó không phải GPS thật.
- Phiên lưu bằng `expo-secure-store`; API production chỉ chấp nhận HTTPS.
- Cấu hình định danh iOS/Android là `com.ivehicle.customer`, khớp Apple audience mặc định của backend.

## Còn phải làm trước phát hành

1. Bổ sung phương thức đăng nhập production cho khách Android; hiện role customer trên Android chỉ đăng nhập được bằng demo.
2. Port các luồng khách hàng còn thiếu từ SwiftUI cũ, gồm iVehicle AI, OCR và quản lý hồ sơ xe nâng cao.
3. Cấu hình FCM cho push Android và SSE/realtime cho workspace gara; hiện gara tự tải lại mỗi 15 giây.
4. Cấu hình PostgreSQL bền vững, HTTPS, secrets, lưu trữ ảnh và chính sách quyền riêng tư thực tế.
5. Kiểm tra Sign in with Apple, quyền vị trí/camera, VoiceOver, Dynamic Type, Dark Mode, mạng yếu và luồng đăng xuất trên iPhone/Android thật.
6. Kiểm tra tài khoản demo với dữ liệu mẫu ổn định; không dùng mã một lần đã hết hạn hoặc chia sẻ bí mật trong repo.
7. Thay icon/splash tạm bằng nhận diện thương hiệu đã duyệt và rà soát metadata App Store/Google Play.
8. Các mục trong yêu cầu sản phẩm chưa có tích hợp thực tế: đăng nhập khách bằng SMS OTP; bản đồ khách/thợ và radar tìm thợ 3 phút; chat nội bộ kèm ảnh; ví/nạp-rút/liên kết ngân hàng; đơn nhập khẩn liên tiệm; báo cáo doanh thu KTV. Ví và giao dịch ngân hàng cần chọn nhà cung cấp thanh toán trước khi triển khai.

## Build iOS Simulator trên Codemagic

`codemagic.yaml` chạy test/typecheck/lint cho app Expo, sinh project iOS bằng `expo prebuild`, build app simulator không ký và đóng gói `AppBuild.zip`. Sau khi kết nối repository với Codemagic, tải artifact lên Appetize để demo. Đây không phải IPA ký để phát hành.

Workflow chỉ là bước kiểm tra/demo. Không thể kết luận release-ready cho tới khi hoàn tất các hạng mục trên và kiểm tra trên thiết bị thật.
