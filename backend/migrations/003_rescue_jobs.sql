-- Rescue requests become dispatchable jobs: staff (dispatch) assign a technician, who moves the job through the field statuses.

alter table users drop constraint users_role_check;
alter table users add constraint users_role_check check (role in ('customer', 'staff', 'technician', 'admin'));

alter table rescue_requests drop constraint rescue_requests_status_check;
update rescue_requests set status = 'assigned' where status = 'dispatched';
alter table rescue_requests add constraint rescue_requests_status_check check (status in ('requested', 'assigned', 'en_route', 'on_site', 'completed', 'cancelled'));
alter table rescue_requests add column technician_id uuid references users(id) on delete set null;
alter table rescue_requests add column updated_at timestamptz not null default now();
create index rescue_requests_status on rescue_requests(status, created_at);
create index rescue_requests_technician on rescue_requests(technician_id);

-- Every status change, append-only: the job timeline, time spent in each leg, and the audit trail.
create table rescue_events (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  job_id uuid not null references rescue_requests(id) on delete cascade,
  status text not null,
  actor_id uuid references users(id) on delete set null,
  note text not null default '',
  occurred_at timestamptz not null default now()
);
create index rescue_events_job on rescue_events(job_id, occurred_at, seq);

-- Requests made before this migration start their timeline at creation.
insert into rescue_events (job_id, status, occurred_at) select id, 'requested', created_at from rescue_requests;
