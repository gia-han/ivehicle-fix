# Implementation plan

## Hiện tại — native local MVP

Domain thuần Swift được tách khỏi View; SwiftUI gọi state store và domain services. Backend, AI và realtime có protocol để thay implementation mà không đưa secret vào iPhone.

## Bước tiếp theo

1. Bổ sung Keychain session store và REST client sau khi API contract được chốt.
2. Xây Node.js/TypeScript/PostgreSQL theo module, migrations, RBAC và signed media URLs.
3. Thay demo repository bằng REST repository; thêm retry, cache SwiftData và timestamp đồng bộ.
4. Tích hợp Sign in with Apple trước; email/Google/OTP theo nhà cung cấp đã duyệt.
5. Thêm backend AI gateway, policy an toàn và audit; tuyệt đối không nhúng API key vào app.
6. Thêm APNs, booking, document storage và rescue event stream sau khi có môi trường staging.

Mỗi bước phải lặp lại: build iOS 18, unit/UI tests, kiểm tra quyền riêng tư, accessibility và diff.

