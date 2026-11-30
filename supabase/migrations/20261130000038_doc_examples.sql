-- Reference documents the AI compares an upload against (e.g. real AHPRA certificates of registration, and documents
-- that look similar but are not accepted, like an Ahpra tax invoice or renewal email). Each row points at a file
-- already stored in the app (/files/<id> or a copied Bubble file URL).
create table if not exists app.doc_examples (
  id bigint generated always as identity primary key,
  doc_key text not null,
  accepted boolean not null,
  note text not null,
  url text not null,
  created_at timestamptz not null default now()
);
create index if not exists doc_examples_doc_key on app.doc_examples (doc_key);
alter table app.doc_examples enable row level security;
