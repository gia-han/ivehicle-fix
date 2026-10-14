-- Money is whole VND in `integer` (max ~2.1 billion), distances in metres: both drivers return them as JS numbers.

create table users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  apple_sub text unique,
  display_name text not null default '',
  role text not null default 'customer' check (role in ('customer', 'staff', 'admin')),
  created_at timestamptz not null default now()
);

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id) on delete cascade,
  plate_number text not null,
  vin text not null default '',
  manufacturer text not null,
  model text not null,
  model_year integer not null check (model_year between 1950 and 2100),
  vehicle_type text not null check (vehicle_type in ('car', 'motorcycle', 'electric')),
  propulsion_type text not null check (propulsion_type in ('gasoline', 'diesel', 'hybrid', 'electric')),
  car_segment text check (car_segment in ('ab', 'cd', 'suv')),
  odometer integer not null default 0 check (odometer >= 0),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index vehicles_owner on vehicles(owner_id);

create table maintenance_records (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  title text not null,
  performed_at timestamptz not null,
  odometer integer not null check (odometer >= 0),
  interval_days integer not null check (interval_days > 0),
  interval_km integer not null check (interval_km > 0),
  cost_vnd integer not null default 0 check (cost_vnd >= 0)
);
create index maintenance_vehicle on maintenance_records(vehicle_id);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  title text not null,
  amount_vnd integer not null check (amount_vnd >= 0),
  spent_at timestamptz not null
);
create index expenses_vehicle on expenses(vehicle_id);

create table repair_proposals (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  component text not null,
  condition text not null,
  severity text not null check (severity in ('good', 'monitor', 'attention', 'critical')),
  recommendation text not null,
  decision text not null default 'pending' check (decision in ('pending', 'approved', 'declined')),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index proposals_vehicle on repair_proposals(vehicle_id);

create table quote_lines (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references repair_proposals(id) on delete cascade,
  title text not null,
  kind text not null check (kind in ('part', 'labor', 'serviceFee', 'tax')),
  quantity integer not null default 1 check (quantity > 0),
  unit_price_vnd integer not null check (unit_price_vnd >= 0)
);

create table activities (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  kind text not null check (kind in ('maintenance', 'repair', 'rescue', 'payment', 'ai')),
  title text not null,
  detail text not null default '',
  occurred_at timestamptz not null default now(),
  seq bigint generated always as identity -- tie-breaker for events at the same instant
);
create index activities_vehicle on activities(vehicle_id, occurred_at desc, seq desc);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  package_id text not null,
  branch_id text not null,
  starts_at timestamptz not null,
  price_vnd integer not null,
  status text not null default 'requested' check (status in ('requested', 'confirmed', 'cancelled', 'completed')),
  created_at timestamptz not null default now()
);
-- A vehicle can't hold two live bookings at the same time.
create unique index bookings_vehicle_slot on bookings(vehicle_id, starts_at) where status <> 'cancelled';

create table rescue_requests (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  problem text not null,
  latitude double precision,
  longitude double precision,
  branch_id text,
  distance_m integer,
  after_hours boolean not null,
  estimate_vnd integer not null,
  status text not null default 'requested' check (status in ('requested', 'dispatched', 'completed', 'cancelled')),
  created_at timestamptz not null default now()
);
