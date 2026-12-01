-- Ca trực: thợ và điều phối tự vào ca / hết ca. Thợ chọn xe khi vào ca, thay cho việc điều phối gán xe cố định.
-- users.on_duty_since: null = đang hết ca. rescue_vehicles.technician_id giữ nghĩa "người đang lái xe trong ca hiện tại";
-- ràng buộc unique có sẵn trên cột đó chặn hai thợ cùng chọn một xe.

alter table users add column on_duty_since timestamptz;

-- Lịch sử ca: mỗi lần vào ca một dòng; ended_at null = ca đang mở.
create table duty_shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  vehicle_id uuid references rescue_vehicles(id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz,
  ended_by uuid references users(id) on delete set null -- khác user_id khi quản trị buộc kết thúc ca
);
create unique index duty_shifts_one_open_per_user on duty_shifts(user_id) where ended_at is null;
create unique index duty_shifts_one_open_per_vehicle on duty_shifts(vehicle_id) where ended_at is null and vehicle_id is not null;

-- Bỏ gán xe cố định cũ: mọi người bắt đầu ở trạng thái hết ca (đã được chủ dự án duyệt).
update rescue_vehicles set technician_id = null, latitude = null, longitude = null, located_at = null;
