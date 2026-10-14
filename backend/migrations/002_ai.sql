-- Audit of assistant usage for cost and abuse control; message content is not stored.
create table ai_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  vehicle_id uuid references vehicles(id) on delete set null,
  model text,
  input_chars integer not null,
  input_tokens integer,
  output_tokens integer,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index ai_requests_user_time on ai_requests(user_id, created_at desc);
