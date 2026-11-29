-- Sunday evening "next week's roster is up" texts are logged once per carer per week,
-- against that carer's first shift of the week (so the existing unique (shift, kind) stops repeats).
alter table app.text_log drop constraint text_log_kind_check;
alter table app.text_log add constraint text_log_kind_check
  check (kind = any (array['checkin','checkout','notes_1','notes_2','notes_3','booking_ack','booking_alert','roster_up']));
