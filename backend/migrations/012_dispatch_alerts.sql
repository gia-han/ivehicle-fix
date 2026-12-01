-- Chuyển cấp cảnh báo: thông báo Web Push tới console của người trực, và nhật ký từng cảnh báo.

-- Mỗi trình duyệt (console) đã bật thông báo là một đăng ký. Không ghi endpoint vào log.
create table web_push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index web_push_subscriptions_user on web_push_subscriptions(user_id);

-- Nhật ký cảnh báo: việc nào / SOS nào, loại gì, mức nào, gửi cho ai, lúc nào, đã xử lý chưa.
-- dedupe_key unique: mỗi mốc chỉ gửi một lần (bộ quét chạy lại cũng không gửi trùng).
create table dispatch_alerts (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  kind text not null check (kind in ('unassigned', 'declined', 'accept_timeout', 'sos', 'no_technician')),
  level text not null check (level in ('on_call', 'admin')),
  job_id uuid references rescue_requests(id) on delete cascade,
  sos_id uuid references sos_alerts(id) on delete cascade,
  text text not null,
  recipient_ids uuid[] not null,
  sent_at timestamptz not null,
  handled_at timestamptz,
  handled_by uuid references users(id) on delete set null
);
create index dispatch_alerts_open on dispatch_alerts(sent_at) where handled_at is null;
create index dispatch_alerts_job on dispatch_alerts(job_id);
