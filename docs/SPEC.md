# iVehicle: đặc tả sản phẩm (mô hình gara có điều phối)

Bản này thay đặc tả cũ (sàn thợ tự do, ví iVehiclePay). Nó mô tả đúng những gì code đang làm và đánh dấu phần còn thiếu.

- **[Có]**: đã có trong code.
- **[Thiếu]**: cần làm.
- **[Bỏ]**: có trong đặc tả cũ nhưng không làm, kèm lý do.

## Mô hình

Một gara có nhiều chi nhánh. Khách gửi yêu cầu cứu hộ. Điều phối viên giao việc cho kỹ thuật viên của gara. Kỹ thuật viên lái xe cứu hộ có kho phụ tùng mang theo. Không có thợ tự do, không có ví và không có phí nền tảng.

| Người dùng | Ứng dụng / giao diện | Vị trí code |
|---|---|---|
| Khách hàng, kỹ thuật viên, điều phối, thủ kho, quản trị | App Expo (React Native), workspace theo role từ backend | `apps/technician/` |
| Giao diện cũ tham khảo | SwiftUI khách hàng và web `/console`, `/field` | `iVehicle/`, `backend/public/` |
| Chung | API Fastify, cổng 8080 | `backend/` |

Vai trò: `customer`, `staff` (điều phối), `warehouse` (thủ kho), `technician`, `admin`. App Expo đang port dần các luồng cũ; không xem danh sách role là bằng chứng mọi chức năng đã được hợp nhất đầy đủ. Quyền chi tiết xem `backend/README.md`.

## Vòng đời một ca cứu hộ

Nguồn: `backend/src/rescueFlow.ts`. Cả ba ứng dụng dùng chung bảng trạng thái này.

```text
requested → assigned → en_route → on_site → quote_review → quote_sent → in_progress → awaiting_acceptance → completed
```

| Nhánh | Khi nào |
|---|---|
| `assigned → requested` | Kỹ thuật viên từ chối, hoặc quá 5 phút không nhận |
| `on_site → unresolved` | Không liên lạc được khách, ngoài phạm vi… (bắt buộc ghi lý do) |
| `quote_review → on_site \| in_progress` | Điều phối trả báo giá lại (bắt buộc ghi lý do), về bước đang làm |
| `quote_sent → on_site \| in_progress` | Khách từ chối báo giá, về bước đang làm (báo giá đầu → `on_site`, bổ sung → `in_progress`) |
| `in_progress → quote_review` | Báo giá bổ sung |
| `awaiting_acceptance → in_progress` | Khách báo "vẫn còn vấn đề" |
| `→ cancelled` | Khách hủy khi `requested` hoặc `assigned`. Điều phối hủy được khi ca chưa kết thúc |

Mỗi lần đổi trạng thái đều ghi `rescue_events` kèm toạ độ. Chuyển sai thứ tự sẽ trả mã 409. Chỉ bắt đầu tính phí sau khi khách duyệt báo giá.

## Thiết kế

Nguồn: `iVehicle/Core/DesignSystem/DesignSystem.swift`.

- **Phong cách:** neo-brutalist, viền mực 2pt, bóng lệch, bo góc 22 (thẻ) và 14 (nút). Font Be Vietnam Pro. Có Dark Mode.
- **Màu:**
  - Nền `#F8FAFC` / `#FFFFFF`
  - Chữ `#0F172A`
  - Màu chính `#1D4ED8` (chữ trắng đạt 6.7:1)
  - CTA cam `#F97316` với chữ màu mực (chữ trắng chỉ đạt 2.8:1 nên không dùng)
  - SOS đỏ `#DC2626` (chữ trắng đạt 4.8:1)
- **App kỹ thuật viên** theo HIG của Apple: danh sách inset-grouped, sheet, haptic.

---

## A. App khách hàng (iOS)

### A1. Đăng nhập [Có]
Đăng nhập bằng Apple (`POST /auth/apple`). Bản dev có thêm đăng nhập bằng email (`/auth/dev`).
- [Bỏ] OTP số điện thoại: SMS tốn phí và cần nhà cung cấp riêng. Sign in with Apple đã đủ cho iPhone.
- [Có] Số điện thoại nhập ở Hồ sơ. Màn theo dõi ca nhắc khách thêm số nếu chưa có.

### A2. Trang chủ [Có]
Hiển thị xe đang chọn (đổi được xe), nút "Cứu hộ ngay" màu đỏ, thẻ "Cứu hộ đang xử lý", báo giá chờ duyệt, lịch hẹn sắp tới, chi phí gần đây, lối vào iVehicle AI.
- [Bỏ] Bản đồ thợ rảnh xung quanh: khách không chọn thợ, điều phối chọn.

### A3. Xe của tôi [Có]
Thêm, sửa, xoá xe. Cập nhật ODO (chỉ được tăng). Chọn xe chính. Xem sổ bảo dưỡng và nhắc lịch bảo dưỡng.

### A4. Tạo yêu cầu cứu hộ [Có]
Chọn loại sự cố: không nổ máy, ắc quy, lốp xịt, hết nhiên liệu, hết pin EV, tai nạn, kéo xe, khoá xe, khác. Lấy vị trí, xem giá ước tính và ETA. Giá có phụ phí 22:00–06:00; kéo xe tính theo quãng đường tới chi nhánh gần nhất đang mở. Mỗi chi nhánh có lịch theo từng ngày trong cơ sở dữ liệu (ngày nghỉ, nhiều khung giờ, qua đêm hoặc 24/24); quản trị viên cập nhật được lịch, và máy chủ dùng cùng lịch cho định tuyến lẫn đặt lịch.
- [Thiếu] Đính kèm ảnh ngay lúc tạo yêu cầu. API ảnh đã có, nhưng hiện chỉ gửi được sau khi tạo.

### A5. Theo dõi ca cứu hộ [Có, thiếu một phần]
- **[Có]** Dòng thời gian trạng thái, bản đồ xe cứu hộ (chỉ khi `en_route`/`on_site`), ảnh hiện trường.
- **[Có]** Duyệt hoặc từ chối báo giá ("Đồng ý và bắt đầu sửa" / "Từ chối báo giá"), xem phụ tùng đã dùng.
- **[Có]** Nghiệm thu: "Xác nhận đã xong" hoặc "Vẫn còn vấn đề". Hủy yêu cầu trước khi kỹ thuật viên lên đường.
- **[Có]** Realtime qua `/rescue/stream` (SSE) và thông báo đẩy APNs.
- **[Có]** Thanh tiến trình 5 mốc có nhãn: Đang tới · Đã tới · Báo giá · Đang sửa · Xong (`RescueJob.milestone`). Trước khi thợ lên đường chưa mốc nào sáng.
- **[Có]** Nút **Gọi kỹ thuật viên** (`tel:`). Backend chỉ trả số khi ca ở `assigned` tới `awaiting_acceptance`.
- **[Thiếu]** Nút **Nhắn tin**, mở màn A6.

### A6. Nhắn tin với kỹ thuật viên [Thiếu]
Gồm tin nhắn văn bản và ảnh, gắn theo từng ca. Chỉ nhắn được khi ca chưa kết thúc. Điều phối đọc được toàn bộ.
- Backend: bảng `rescue_messages`, `GET/POST /rescue/requests/:id/messages`, đẩy tin mới qua `/rescue/stream`. Ảnh dùng lại API ảnh hiện có.
- Không ghi nội dung tin nhắn vào log.

### A7. Thanh toán & Đánh giá [Thiếu một phần]
- **[Có]** Khi nghiệm thu, khách thấy tổng tiền theo báo giá đã duyệt: tiền công, phụ tùng, phí di chuyển và kéo xe. Kỹ thuật viên ghi khoản đã thu (tiền mặt hoặc chuyển khoản), admin đối soát.
- **[Có]** Đánh giá 1–5 sao và nhận xét ngắn, hiện ngay sau "Xác nhận đã xong". Khách được bỏ qua.
  - Backend: `POST /rescue/requests/:id/review { stars, comment? }` (migration 009), mỗi ca một lần, chỉ chủ xe, chỉ khi `completed`. Ca trả về `review`.
- **[Bỏ]** Trừ tiền từ ví: xem A8.

### A8. Ví iVehiclePay [Bỏ]
Tự giữ tiền của khách cần giấy phép trung gian thanh toán của Ngân hàng Nhà nước. Thay bằng tiền mặt, hoặc chuyển khoản do kỹ thuật viên ghi nhận. Nếu sau này cần thanh toán trong app, dùng cổng có sẵn (VNPay/MoMo) để cổng đó giữ tiền.

### A9. Có trong code, không có trong đặc tả cũ [Có]
Đặt lịch dịch vụ (gói, chi nhánh, giờ theo lịch mở cửa ngày đã chọn), báo giá sửa chữa ngoài cứu hộ, trang Hoạt động, trợ lý iVehicle AI, hồ sơ và xoá tài khoản.

---

## B. App kỹ thuật viên (Expo)

### B1. Đăng nhập [Có]
Dùng mã một lần do admin cấp (`POST /auth/code`). Tài khoản không phải kỹ thuật viên sẽ bị chặn.

### B2. Danh sách ca [Có]
Hiển thị ca được giao cho mình. Kỹ thuật viên nhận ca và lên đường, hoặc từ chối kèm lý do. Quá 5 phút không nhận thì ca tự trả về hàng chờ.
- [Bỏ] Công tắc "Đang rảnh" và nhận đơn trong 30 giây: điều phối giao việc trực tiếp.

### B3. Dẫn đường & Đến nơi [Có]
Mở Apple Maps hoặc Google Maps. App gửi vị trí xe cứu hộ định kỳ. Chỉ ghi "đã tới" được khi trong bán kính 100 m quanh xe khách, nếu xa hơn phải ghi lý do.
- [Có] Nút **Gọi khách** trong chi tiết ca. Kỹ thuật viên nhập số của mình ở mục Thông tin.
- [Thiếu] Nhắn tin với khách (dùng chung backend với A6).

### B4. Chẩn đoán & Báo giá [Có]
Chẩn đoán gồm loại sự cố, khớp biển số, hướng xử lý (sửa tại chỗ · kéo xe · chuyển xưởng · ngoài phạm vi) và ghi chú an toàn. Báo giá gồm tiền công, phụ tùng, phí di chuyển và phí kéo xe; cần có ảnh "hiện trạng" trước khi gửi. Báo giá chuyển cho điều phối duyệt rồi mới tới khách. Có báo giá bổ sung khi đang sửa.

### B5. Sửa & Bàn giao [Có]
Ghi vật tư cứu hộ đã dùng bằng thao tác một chạm (mỗi lần trừ một đơn vị; máy chủ kiểm tra tồn và báo giá khách đã duyệt), hoàn vật tư không dùng về xe, chụp ảnh "sau xử lý", bàn giao cho khách nghiệm thu, thu tiền.

### B6. SOS cho kỹ thuật viên [Có]
Phát cảnh báo khẩn tới điều phối kèm vị trí.

### B7. Kho trên xe [Có]
Kho tập trung vật tư cứu hộ; tên vật tư được tự phân nhóm, SKU tự sinh theo nhóm và có QR để in nhãn. Kỹ thuật viên xem tồn kho xe mình lái và ghi vật tư dùng trực tiếp từ danh sách có icon.

---

## C. Console gara (`/console` và workspace Expo)

| Khu | Vai trò | Chức năng | Trạng thái |
|---|---|---|---|
| Hàng đợi, bản đồ, chi tiết việc | staff | Giao việc, đổi người, duyệt báo giá, quyết thay khách (có ghi audit), hủy | [Có] |
| SOS | staff | Xem và đóng SOS | [Có] |
| Đội xe cứu hộ | staff | Thêm xe, gán kỹ thuật viên | [Có] |
| Khách & xe | staff | Tìm xe theo biển số, xem hồ sơ và báo giá cứu hộ | [Có] |
| Tồn kho, cần bổ sung, sổ kho | warehouse | Nhập, xuất hủy, chuyển kho giữa chi nhánh và xe cứu hộ (sổ chỉ thêm dòng) | [Có] |
| Tài khoản, nhật ký | admin | Cấp mã, đổi hoặc thu hồi quyền, xem audit | [Có] |
| Đối soát thu tiền | admin | Xác nhận khoản kỹ thuật viên đã thu | [Có] |
| Báo cáo | admin | Số ca theo ngày/tuần/tháng, doanh thu đã đối soát, thời gian tới nơi trung bình, điểm đánh giá trung bình, top phụ tùng | [Thiếu] |
| Đọc tin nhắn ca | staff | Xem hội thoại khách ↔ kỹ thuật viên | [Thiếu, đi cùng A6] |

Workspace Expo đã port các tab theo role cho hàng đợi/sơ đồ vị trí, hồ sơ xe/báo giá cứu hộ, đội xe/ca trực/SOS, tồn kho/chuyển/xuất hủy/sổ kho và tổng quan/tài khoản/audit/đối soát. Đặt lịch hẹn và lịch bảo dưỡng định kỳ không thuộc phạm vi app Expo hiện tại; API/backend cũ vẫn được giữ để tương thích dữ liệu. Dữ liệu workspace gara tự làm mới mỗi 15 giây; SSE và APNs native chưa nối vào Expo. Web Push hiện vẫn chỉ có trên console web.

- [Bỏ] Nhập khẩn liên tiệm: các chi nhánh thuộc cùng một gara, nên đã có chuyển kho nội bộ.
- [Bỏ] Ví thợ và phí nền tảng 25%: kỹ thuật viên là nhân viên gara, không chia doanh thu qua app.

---

## Việc cần làm, theo thứ tự

1. ~~**Gọi điện**~~ (A5, B3): đã làm. Có `users.phone` (migration 008), mỗi người tự nhập số của mình, và chỉ thấy số của bên kia khi ca đang chạy.
2. ~~**Thanh tiến trình 5 mốc**~~ (A5): đã làm.
3. ~~**Đánh giá sao**~~ (A7): đã làm.
4. **Nhắn tin** (A6, B3, C): việc lớn nhất trong danh sách.
5. **Ảnh lúc tạo yêu cầu** (A4).
6. **Báo cáo** (C): làm sau khi đã có đánh giá.

## Nguồn dữ liệu

Trong workspace này, app iOS, app kỹ thuật viên và console dùng chung API Fastify trong `backend/` (cổng 8080). Repo `ivehicle-backend` chứa một backend Prisma cũ với API và vòng đời ca khác; các app trong workspace không gọi backend đó.
