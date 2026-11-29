-- Launch-day snapshot tables (22 Nov 2026) had row level security off. Only the server (postgres) reads them.
alter table sync.local_edits_launch enable row level security;
alter table sync.launch_counts enable row level security;
revoke all on sync.local_edits_launch, sync.launch_counts from anon, authenticated;
