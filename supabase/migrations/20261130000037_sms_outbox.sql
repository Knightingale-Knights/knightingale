-- One-off texts to carers (e.g. a message from Paul to everyone on the roster). Rows are queued here and the
-- every-minute texts cron sends them.
create table if not exists app.sms_outbox (
  id bigint generated always as identity primary key,
  carer uuid references app.users(id) on delete set null,
  phone text,
  body text not null,
  status text not null default 'queued' check (status in ('queued','sending','sent','dry_run','no_phone','failed')),
  twilio_sid text,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table app.sms_outbox enable row level security;
