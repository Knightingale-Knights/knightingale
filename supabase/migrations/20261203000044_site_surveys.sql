-- Site surveys: 1 hour before a residential shift ends, Klarra texts the site to rate the carer (7 questions).
-- One survey per site per shift end time, and only one open survey per phone number at a time.

-- The mobile Klarra texts the survey to. Sites without one get no survey.
alter table app.locations add column if not exists survey_phone text;

update app.locations set survey_phone = '+61413874706' where name ilike 'port melbourne%' and survey_phone is null;
update app.locations set survey_phone = '+61413874703' where name ilike 'mclean lodge%' and survey_phone is null;
update app.locations set survey_phone = '+61417552213' where name ilike 'williamstown%' and survey_phone is null;
update app.locations set survey_phone = '+61409413160' where name ilike 'ron con%' and survey_phone is null;
update app.locations set survey_phone = '+61407535380' where name ilike 'brotherhood of st%' and survey_phone is null;

create table if not exists app.site_surveys (
  id uuid primary key default gen_random_uuid(),
  shift uuid not null unique references app.shifts(id) on delete cascade,
  location uuid not null references app.locations(id) on delete cascade,
  carer uuid references app.users(id) on delete set null,
  ends_at timestamptz not null,
  phone text not null,
  test boolean not null default false,
  first_ever boolean not null default false,
  -- open: waiting on the site. done, declined, expired, failed: closed.
  status text not null default 'open' check (status in ('open','done','declined','expired','failed')),
  -- 0 = waiting on Y/N to the opener, 1 to 7 = that question was asked.
  step int not null default 0,
  retries int not null default 0,
  practice_score int, practice_comment text,
  rapport_score int, rapport_comment text,
  team_score int, team_comment text,
  would_return boolean, would_return_text text,
  transcript jsonb not null default '[]'::jsonb,
  error text,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  finished_at timestamptz,
  emailed_at timestamptz
);
create unique index if not exists site_surveys_one_per_end on app.site_surveys (location, ends_at, test);
create unique index if not exists site_surveys_one_open_per_phone on app.site_surveys (phone) where status = 'open';
create index if not exists site_surveys_carer on app.site_surveys (carer, created_at desc);
alter table app.site_surveys enable row level security;
