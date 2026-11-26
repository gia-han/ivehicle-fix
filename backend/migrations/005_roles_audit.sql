-- Garage roles split: staff = dispatch, warehouse = parts and stock, admin = everything plus accounts. Sensitive actions go to an audit log.

alter table users drop constraint users_role_check;
alter table users add constraint users_role_check check (role in ('customer', 'staff', 'warehouse', 'technician', 'admin'));

-- Append-only: who did what to which record. Details hold names and roles, never phone numbers, locations or photos.
create table audit_log (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  actor_id uuid references users(id) on delete set null,
  action text not null,
  target text not null default '',
  detail text not null default '',
  occurred_at timestamptz not null default now()
);
create index audit_log_seq on audit_log(seq desc);
