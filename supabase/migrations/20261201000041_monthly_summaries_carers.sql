-- Monthly support summaries also go to the carers who wrote that month's progress notes.
alter table app.monthly_summaries
  add column if not exists carers_sent_at timestamptz,
  add column if not exists carers_claimed_at timestamptz,
  add column if not exists carers_attempts integer not null default 0;
