-- Full technician workflow: decline/timeout, arrival with coordinates, diagnosis, quotes reviewed by dispatch then approved by the customer,
-- customer acceptance, manual payment records, parts returned to the van, and SOS alerts.

alter table rescue_requests drop constraint rescue_requests_status_check;
alter table rescue_requests add constraint rescue_requests_status_check check (status in (
  'requested', 'assigned', 'en_route', 'on_site', 'quote_review', 'quote_sent', 'in_progress', 'awaiting_acceptance', 'completed', 'unresolved', 'cancelled'));
-- Diagnosis at the scene (step 6–7); resolution decides what the quote covers.
alter table rescue_requests add column diagnosis_category text;
alter table rescue_requests add column diagnosis_note text not null default '';
alter table rescue_requests add column safety_note text not null default '';
alter table rescue_requests add column plate_confirmed boolean;
alter table rescue_requests add column resolution text check (resolution in ('repair', 'tow', 'garage', 'out_of_scope'));

-- Where the actor was at each step (arrival is checked against the scene; SLA review).
alter table rescue_events add column latitude double precision;
alter table rescue_events add column longitude double precision;

-- before: scene on arrival (required before quoting); after: finished work (required before handing over). Older photos count as 'during'.
alter table rescue_photos add column stage text not null default 'during' check (stage in ('before', 'during', 'after'));

-- Parts put back on the van (unused) are a positive 'return' movement on the job; the ledger stays append-only.
alter table stock_movements drop constraint stock_movements_reason_check;
alter table stock_movements add constraint stock_movements_reason_check check (reason in ('receive', 'transfer', 'writeOff', 'consume', 'return'));

-- Technician drafts; dispatch reviews (proposed -> sent | rejected); the customer decides (sent -> approved | rejected). A newer quote supersedes older open or approved ones.
create table rescue_quotes (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references rescue_requests(id) on delete cascade,
  version integer not null,
  status text not null check (status in ('proposed', 'sent', 'approved', 'rejected', 'superseded')),
  lines jsonb not null, -- [{ kind: labor|part|travel|towing, title, quantity, unitPriceVnd }]
  total_vnd integer not null check (total_vnd >= 0),
  note text not null default '',
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null,
  reviewed_by uuid references users(id) on delete set null,
  reviewed_at timestamptz,
  decided_by uuid references users(id) on delete set null,
  decided_at timestamptz,
  decision_note text not null default '',
  unique (job_id, version)
);

-- Money collected on the spot (cash or bank transfer), confirmed later by an admin. No payment gateway.
create table rescue_payments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references rescue_requests(id) on delete cascade,
  method text not null check (method in ('cash', 'transfer')),
  amount_vnd integer not null check (amount_vnd > 0),
  reference text not null default '',
  recorded_by uuid references users(id) on delete set null,
  recorded_at timestamptz not null,
  confirmed_by uuid references users(id) on delete set null,
  confirmed_at timestamptz
);
create index rescue_payments_job on rescue_payments(job_id);

create table sos_alerts (
  id uuid primary key default gen_random_uuid(),
  technician_id uuid not null references users(id) on delete cascade,
  job_id uuid references rescue_requests(id) on delete set null,
  latitude double precision,
  longitude double precision,
  note text not null default '',
  created_at timestamptz not null,
  resolved_by uuid references users(id) on delete set null,
  resolved_at timestamptz
);
create index sos_alerts_open on sos_alerts(created_at) where resolved_at is null;
