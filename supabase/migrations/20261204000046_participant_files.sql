-- Participant documents uploaded in the new app (Bubble's own files stay as links to Bubble's storage).
-- The file lives in Supabase Storage (bucket "files"); the participant_documents row's doc points at
-- /participant-docs/<document id>, which serves it to staff and to carers who work with the participant.
create table if not exists app.participant_files (
  document uuid primary key references app.participant_documents(id) on delete cascade,
  path text not null,
  file_name text not null,
  mime text not null,
  uploaded_by uuid references app.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table app.participant_files enable row level security;
