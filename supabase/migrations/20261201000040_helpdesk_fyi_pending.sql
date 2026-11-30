-- Help desk answers sent overnight (9pm to 5am) wait here for Paul's one 5am summary text.
alter table public.helpdesk_questions add column if not exists fyi_pending boolean not null default false;
