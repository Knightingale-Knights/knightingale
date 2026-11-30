-- How often a repeating NDIS shift series repeats: weekly, fortnightly, or monthly on the same date.
alter table public.recurring_shift_templates
  add column if not exists frequency text not null default 'weekly'
  check (frequency in ('weekly','fortnightly','monthly'));
