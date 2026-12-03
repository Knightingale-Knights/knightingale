-- Participant forms Paul has asked carers to get completed (admin Participants > Forms).
-- A carer only sees a form's popup, and the form at check-in, while it is requested here and still unsigned.
create table if not exists app.form_requests (
  participant uuid not null references app.users(id) on delete cascade,
  form text not null,
  requested_at timestamptz not null default now(),
  requested_by uuid,
  primary key (participant, form)
);
alter table app.form_requests enable row level security;

-- The popup message carers see for each form. Placeholders: {{carer}}, {{participant}}, {{her}}, {{form}}.
create table if not exists app.form_popups (
  form text primary key,
  message text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table app.form_popups enable row level security;

insert into app.form_popups (form, message)
select f, 'Hi {{carer}} we noticed that {{participant}} hasn''t completed a {{form}}. Please inform {{her}} that we need this completed to stay on top of our reporting obligations to the NDIS. Any concerns or refusals, please text or call Paul straight away.'
  from unnest(array['consent','service','emergency','risk','support','info','intake']) f
on conflict (form) do nothing;
