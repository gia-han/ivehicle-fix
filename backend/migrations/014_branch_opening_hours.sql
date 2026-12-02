create table branch_opening_hours (
  branch_id text primary key,
  weekly_hours jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references users(id) on delete set null,
  check (jsonb_typeof(weekly_hours) = 'array' and jsonb_array_length(weekly_hours) = 7)
);

insert into branch_opening_hours (branch_id, weekly_hours) values
  ('q7', '[[[480,1200]],[[480,1200]],[[480,1200]],[[480,1200]],[[480,1200]],[[480,1200]],[[480,1200]]]'::jsonb),
  ('q10', '[[[0,1440]],[[0,1440]],[[0,1440]],[[0,1440]],[[0,1440]],[[0,1440]],[[0,1440]]]'::jsonb),
  ('binh-tan', '[[],[[480,1080]],[[480,1080]],[[480,1080]],[[480,1080]],[[480,1080]],[[480,1080]]]'::jsonb),
  ('phu-nhuan', '[[[420,1320]],[[420,1320]],[[420,1320]],[[420,1320]],[[420,1320]],[[420,1320]],[[420,1320]]]'::jsonb),
  ('thu-duc', '[[[480,1320]],[[540,1260]],[[540,1260]],[[540,1260]],[[540,1260]],[[540,1260]],[[480,1320]]]'::jsonb);
