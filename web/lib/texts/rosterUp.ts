import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { normalizePhone } from "./rules";
import { sendSms, type Sender } from "./sms";

/** Plain ASCII (straight apostrophes) so it stays one 160 character segment for most first names. */
export const rosterUpText = (firstName: string | null) =>
  `Hi ${firstName?.trim() || "there"}, it's Klarra. Next week's roster is up and has been finalised. ` +
  `Please check your shifts and let Paul know if anything looks off. Be well =)`;

/**
 * Sunday evening: one text to every carer with a shift next week (Monday to Sunday, not cancelled).
 * Logged against the carer's first shift of that week, so a carer is only ever texted once a week.
 */
export async function sendRosterUp(nextMonday: string, send: Sender = sendSms) {
  const carers = await sql<{ carer: string; first_name: string | null; phone: string | null; shift: string }[]>`
    select distinct on (s.carer) s.carer::text as carer, c.first_name, c.phone_number as phone, s.id::text as shift
      from app.shifts s join app.users c on c.id = s.carer
     where not coalesce(s.cancelled, false) and coalesce(c.active, true)
       and s.date >= (${nextMonday}::date::timestamp at time zone 'Australia/Melbourne')
       and s.date < ((${nextMonday}::date + 7)::timestamp at time zone 'Australia/Melbourne')
     order by s.carer, s.date, s.start_time`;
  const out = { carers: carers.length, sent: 0, dryRun: 0, noPhone: 0, failed: 0, skipped: 0 };
  for (const c of carers) {
    const phone = normalizePhone(c.phone);
    if (env.onlyPhone && phone !== normalizePhone(env.onlyPhone)) { out.skipped++; continue; } // test switch: nothing logged
    const body = rosterUpText(c.first_name);
    const [claim] = await sql<{ id: number }[]>`
      insert into app.text_log (shift, kind, carer, phone, body, status)
      values (${c.shift}, 'roster_up', ${c.carer}, ${phone}, ${body}, ${phone ? "claimed" : "no_phone"})
      on conflict (shift, kind) do nothing returning id`;
    if (!claim) { out.skipped++; continue; } // already texted this week
    if (!phone) { out.noPhone++; continue; }
    try {
      const r = await send(phone, body);
      await sql`update app.text_log set status = ${r.dryRun ? "dry_run" : "sent"}, twilio_sid = ${r.sid}, sent_at = now() where id = ${claim.id}`;
      if (r.dryRun) out.dryRun++; else out.sent++;
    } catch (e) {
      await sql`update app.text_log set status = 'failed', error = ${String((e as Error).message ?? e)} where id = ${claim.id}`;
      out.failed++;
    }
  }
  return out;
}

/** Sends queued one-off texts (app.sms_outbox), claiming each row first so overlapping runs never double-send. */
export async function sendOutbox(send: Sender = sendSms, limit = 40) {
  const out = { sent: 0, dryRun: 0, noPhone: 0, failed: 0, skipped: 0 };
  const rows = await sql<{ id: number; phone: string | null; body: string }[]>`
    update app.sms_outbox set status = 'sending'
     where id in (select id from app.sms_outbox where status = 'queued' order by id limit ${limit} for update skip locked)
     returning id, phone, body`;
  for (const r of rows) {
    const phone = normalizePhone(r.phone);
    if (!phone) { await sql`update app.sms_outbox set status = 'no_phone' where id = ${r.id}`; out.noPhone++; continue; }
    if (env.onlyPhone && phone !== normalizePhone(env.onlyPhone)) { await sql`update app.sms_outbox set status = 'queued' where id = ${r.id}`; out.skipped++; continue; }
    try {
      const s = await send(phone, r.body);
      await sql`update app.sms_outbox set status = ${s.dryRun ? "dry_run" : "sent"}, phone = ${phone}, twilio_sid = ${s.sid}, sent_at = now() where id = ${r.id}`;
      if (s.dryRun) out.dryRun++; else out.sent++;
    } catch (e) {
      await sql`update app.sms_outbox set status = 'failed', error = ${String((e as Error).message ?? e)} where id = ${r.id}`;
      out.failed++;
    }
  }
  return out;
}
