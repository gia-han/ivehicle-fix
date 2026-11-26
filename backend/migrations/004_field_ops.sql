-- Field operations: rescue vehicles (vans) and their live position, a parts stock ledger, scene photos, and sign-in codes for staff accounts.

create table rescue_vehicles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plate_number text not null unique,
  technician_id uuid unique references users(id) on delete set null, -- the technician driving it today
  latitude double precision,
  longitude double precision,
  located_at timestamptz,
  created_at timestamptz not null default now()
);

create table parts (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  name text not null,
  unit_price_vnd integer not null check (unit_price_vnd >= 0),
  created_at timestamptz not null default now()
);

-- Append-only ledger: stock on hand at a location is the sum of its movements. Locations: 'branch:<branch id>' or 'van:<rescue vehicle id>'.
create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  part_id uuid not null references parts(id),
  location text not null check (location ~ '^(branch|van):'),
  quantity integer not null check (quantity <> 0),
  reason text not null check (reason in ('receive', 'transfer', 'writeOff', 'consume')),
  job_id uuid references rescue_requests(id) on delete set null,
  unit_price_vnd integer, -- price charged, for parts used on a job
  actor_id uuid references users(id) on delete set null,
  note text not null default '',
  occurred_at timestamptz not null default now()
);
create index stock_movements_part_location on stock_movements(part_id, location);
create index stock_movements_job on stock_movements(job_id);

create table rescue_photos (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references rescue_requests(id) on delete cascade,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/heic')),
  data bytea not null,
  actor_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index rescue_photos_job on rescue_photos(job_id, created_at);

-- One pending one-time sign-in code per account (staff and technicians have no Apple ID tied to the garage).
create table sign_in_codes (
  user_id uuid primary key references users(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0
);
