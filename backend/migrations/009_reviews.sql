-- The owner's rating of a finished rescue job: one per job, 1–5 stars and an optional comment.
create table rescue_reviews (
  job_id uuid primary key references rescue_requests(id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);
