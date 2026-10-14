# iVehicle API

REST API cho app iVehicle: tài khoản, xe, bảo dưỡng, báo giá sửa chữa, đặt lịch, cứu hộ. Server là nơi quyết định giá (`src/catalog.ts`, cùng số liệu với app; nguồn giá ở `../docs/PRICING_SOURCES.md`).

- Node ≥ 22.18 (chạy TypeScript trực tiếp, không cần build), Fastify, PostgreSQL.
- Máy dev không cần cài Postgres: `DATABASE_URL=pglite:./data/dev` chạy Postgres trong tiến trình (PGlite). Production dùng `postgres://…`.

## Chạy

```bash
cp .env.example .env        # điền SESSION_SECRET: openssl rand -base64 48
npm install
npm run dev                 # http://localhost:8080, tự chạy migrations
npm test                    # test trên PGlite trong bộ nhớ
npm run typecheck
```

## Đăng nhập

- `POST /auth/apple { identityToken, displayName? }`: kiểm tra token Sign in with Apple (chữ ký, issuer, audience = `APPLE_BUNDLE_ID`), trả `{ token, user }`.
- `POST /auth/dev { email, role? }`: chỉ khi `ALLOW_DEV_LOGIN=true`, để dev/test. **Không bật ở production.**
- Các API còn lại gửi `Authorization: Bearer <token>` (JWT HS256, 30 ngày).

Vai trò: `customer` chỉ thấy xe của mình; `staff` (nhân viên gara) xem mọi xe và tạo báo giá; chỉ chủ xe được duyệt báo giá.

## API

| Method | Path | Ghi chú |
|---|---|---|
| GET | `/health` | |
| GET/PATCH/DELETE | `/me` | PATCH đổi `displayName`; DELETE xóa tài khoản cùng toàn bộ dữ liệu |
| GET | `/catalog/packages?serviceClass=` | công khai |
| GET | `/catalog/branches` | công khai |
| GET/POST | `/vehicles` | xe đầu tiên tự là xe chính |
| PATCH | `/vehicles/:id` | `odometer` (chỉ tăng), `carSegment`, `isPrimary: true` |
| DELETE | `/vehicles/:id` | |
| GET/POST | `/vehicles/:id/maintenance` | POST thêm chi phí, hoạt động, cập nhật ODO |
| GET | `/vehicles/:id/expenses`, `/vehicles/:id/activities` | |
| GET/POST | `/vehicles/:id/proposals` | POST chỉ `staff` |
| POST | `/proposals/:id/decision` | `approved` / `declined`, một lần |
| GET/POST | `/bookings` | giá lấy từ server; gói phải đúng loại xe; giờ tròn, trong giờ mở cửa, tương lai, ≤ 30 ngày |
| POST | `/bookings/:id/cancel` | |
| POST | `/ai/chat` | iVehicle AI qua Google Gemini. Server thêm thông tin xe và bảng giá đúng phân khúc vào câu hỏi; tối đa `AI_HOURLY_LIMIT` câu/giờ/người; chỉ ghi số ký tự và token, không lưu nội dung |
| POST | `/rescue/quote`, `/rescue/requests` | kéo xe: có `latitude/longitude` thì tự tính quãng đường tới chi nhánh gần nhất; phụ phí 22:00–06:00 |

Lỗi trả `{ "error": "<thông báo tiếng Việt>" }` với mã 400/401/403/404/409/422.

## iVehicle AI

Đặt `GEMINI_API_KEY` trong `.env` (chỉ ở server, không bao giờ đưa vào app). `GEMINI_MODELS` là danh sách thử lần lượt: model quá tải (429/5xx) được thử lại một lần, model treo quá 12 giây hoặc đã ngừng (404) thì chuyển ngay sang model sau. Log ghi model nào trả lời và mất bao lâu.

## Chưa làm (theo `docs/IMPLEMENTATION_PLAN.md`)

Lưu file/tài liệu (signed URL), APNs, theo dõi cứu hộ realtime, trang quản trị cho gara, triển khai lên server (cần chọn nơi chạy và có thể phát sinh chi phí).
