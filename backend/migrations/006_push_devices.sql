-- iPhones that receive push notifications (APNs device tokens). A token belongs to whoever signed in on that phone last.
create table push_devices (
  token text primary key,
  user_id uuid not null references users(id) on delete cascade,
  environment text not null check (environment in ('sandbox', 'production')),
  updated_at timestamptz not null default now()
);
create index push_devices_user on push_devices(user_id);
