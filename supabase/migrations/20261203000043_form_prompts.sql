-- Which requested form a carer was asked about on a shift (one form per shift), and when they tapped OK.
-- The form at check-in (next step) is the one recorded here for that shift.
create table if not exists app.form_prompts (
  shift uuid primary key references app.shifts(id) on delete cascade,
  carer uuid not null references app.users(id) on delete cascade,
  participant uuid not null references app.users(id) on delete cascade,
  form text not null,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  completed_at timestamptz
);
create index if not exists form_prompts_participant on app.form_prompts (participant, form);
alter table app.form_prompts enable row level security;

update app.form_popups set message = replace(message, 'completed a {{form}}', 'completed an {{form}}') where form = 'intake';
