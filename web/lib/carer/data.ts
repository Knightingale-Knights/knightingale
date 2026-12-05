import { env } from "@/lib/env";
// Everything a carer can read or change. Every query is scoped to the signed-in carer.
import { sql } from "@/lib/db";
import { addDays, slotsFor, SLOTS } from "@/lib/roster/rules";
import { fromDay, melbDay } from "@/lib/roster/queries";
import { CheckError, NOTE_CLOSED, NOTE_FIELDS, assertCanCheck, noteOpen, onShiftDay, type Position } from "./rules";
import { fillNoteFields } from "./noteFields";

type Tx = typeof sql;

// Shift start and end as real times, worked out in Melbourne local time (safe across daylight saving).
const startAt = () => sql.unsafe(`((s.date at time zone 'Australia/Melbourne') + make_interval(hours => ((s.start_time % 2400) / 100)::int, mins => (s.start_time % 100)::int)) at time zone 'Australia/Melbourne'`);
const endAt = () => sql.unsafe(`((s.date at time zone 'Australia/Melbourne') + make_interval(days => case when s.end_time <= s.start_time % 2400 then 1 else 0 end, hours => (s.end_time / 100)::int, mins => (s.end_time % 100)::int)) at time zone 'Australia/Melbourne'`);

export type CarerShift = {
  id: string; day: string; start_time: number | null; end_time: number | null; start_at: Date | null; end_at: Date | null;
  kind: "ndis" | "residential"; place: string | null; address_text: string | null; address: { lat?: number; lng?: number } | null;
  notes: string | null; cancelled: boolean; attend_start: Date | null; attend_end: Date | null;
  note_id: string | null; note_submitted: boolean;
  participant: string | null; participant_name: string | null; wage: number | null; has_logins: boolean;
  travel_km: number;
};

const shiftSelect = () => sql`
  s.id, ${melbDay("s.date")} as day, s.start_time, s.end_time, ${startAt()} as start_at, ${endAt()} as end_at,
  case when s.participant is null then 'residential' else 'ndis' end as kind,
  coalesce(split_part(p.first_name, ' ', 1), l.name) as place,
  s.address->>'address' as address_text, s.address, s.notes, coalesce(s.cancelled, false) as cancelled,
  s.attend_start, s.attend_end, n.id as note_id, (coalesce(n.submit, false) or coalesce(length(trim(n.summary)), 0) > 0) as note_submitted,
  s.participant, nullif(trim(concat_ws(' ', p.first_name, p.last_name)), '') as participant_name, s.wage::float8 as wage,
  exists (select 1 from app.location_logins ll where ll.location = s.location) as has_logins,
  coalesce((select sum(coalesce(tl.distance, 0)) from app.shift_logs tl
             where tl.shift = s.id or exists (select 1 from app.shifts_travel t where t.shifts_id = s.id and t.shift_logs_id = tl.id)), 0)::float8 as travel_km`;

const shiftJoins = () => sql`
  left join app.users p on p.id = s.participant
  left join app.locations l on l.id = s.location
  left join lateral (select pn.id, pn.submit, pn.summary from app.progress_notes pn where pn.shift = s.id order by pn.created_at desc limit 1) n on true`;

/** The carer's shifts from a week ago to four weeks ahead. */
export async function myShifts(carer: string, today: string): Promise<CarerShift[]> {
  return sql<CarerShift[]>`
    select ${shiftSelect()} from app.shifts s ${shiftJoins()}
     where s.carer = ${carer} and s.date >= ${fromDay(addDays(today, -7))} and s.date < ${fromDay(addDays(today, 28))}
     order by s.date, s.start_time`;
}

/** The carer's shifts from `from` up to (not including) `to`. */
export async function myShiftsBetween(carer: string, from: string, to: string): Promise<CarerShift[]> {
  return sql<CarerShift[]>`
    select ${shiftSelect()} from app.shifts s ${shiftJoins()}
     where s.carer = ${carer} and s.date >= ${fromDay(from)} and s.date < ${fromDay(to)}
     order by s.date, s.start_time`;
}

export async function myShift(carer: string, id: string, tx: Tx = sql): Promise<CarerShift | null> {
  const [s] = await tx<CarerShift[]>`select ${shiftSelect()} from app.shifts s ${shiftJoins()} where s.id = ${id} and s.carer = ${carer}`;
  return s ?? null;
}

export type LeecareLogin = { id: string; username: string | null; password: string | null };

/** Leecare logins for the location of one of the carer's residential shifts, on the day of that shift only. */
export async function myLeecareLogins(carer: string, id: string, now = new Date()): Promise<LeecareLogin[]> {
  const s = await myShift(carer, id);
  if (!s || s.kind !== "residential" || s.cancelled || !onShiftDay(s, now)) return [];
  return sql<LeecareLogin[]>`
    select ll.id, ll.username, ll.password from app.location_logins ll
      join app.shifts sh on sh.location = ll.location
     where sh.id = ${id} and sh.carer = ${carer}
     order by ll.username`;
}

// ---- check in / out ---------------------------------------------------------

export async function checkIn(carer: string, id: string, pos: Position, now = new Date()) {
  return sql.begin(async (tx) => {
    const t = tx as unknown as Tx;
    await t`select 1 from app.shifts where id = ${id} for update`;
    const s = await myShift(carer, id, t);
    if (!s) throw new CheckError("We couldn't find this shift.");
    const distance = assertCanCheck("in", s, pos, now.getTime());
    // Aged care: checking in also records the check-out at the scheduled end, as CarerTexts does.
    const autoOut = s.kind === "residential" ? s.end_at : null;
    await t`
      update app.shifts set attended = true, attend_start = ${now}, check_in_time = ${now},
             attend_end = coalesce(${autoOut}, attend_end), check_out_time = coalesce(${autoOut}, check_out_time)
       where id = ${id}`;
    return { distance, autoCheckedOut: Boolean(autoOut) };
  });
}

export async function checkOut(carer: string, id: string, pos: Position, now = new Date()) {
  return sql.begin(async (tx) => {
    const t = tx as unknown as Tx;
    await t`select 1 from app.shifts where id = ${id} for update`;
    const s = await myShift(carer, id, t);
    if (!s) throw new CheckError("We couldn't find this shift.");
    const distance = assertCanCheck("out", s, pos, now.getTime());
    await t`update app.shifts set attend_end = ${now}, check_out_time = ${now} where id = ${id}`;
    return { distance };
  });
}

// ---- availability -----------------------------------------------------------

export type Slot = { day: string; slot: string; available: boolean; booked: boolean };

export async function myAvailability(carer: string, from: string, days: number): Promise<Slot[]> {
  return sql<Slot[]>`
    select ${melbDay("date")} as day, shift as slot, coalesce(available, false) as available, accepted = 'YES' as booked
      from app.availability
     where carer = ${carer} and date >= ${fromDay(from)} and date < ${fromDay(addDays(from, days))}`;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Ticks or unticks one slot. A slot that's already been booked can't be removed here. */
export async function setAvailability(carer: { id: string; name: string; phone: string | null; roles: string[] | null }, day: string, slot: string, on: boolean, today: string) {
  const meta = SLOTS.find((s) => s.value === slot);
  if (!meta) throw new Error("Unknown time slot.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < today) throw new Error("Choose today or a later day.");
  await sql.begin(async (tx) => {
    const t = tx as unknown as Tx;
    const existing = await t<{ id: string; accepted: string | null }[]>`
      select id, accepted from app.availability
       where carer = ${carer.id} and shift = ${slot} and date >= ${fromDay(day)} and date < ${fromDay(addDays(day, 1))}
       for update`;
    if (existing.some((e) => e.accepted === "YES")) throw new Error("You're already booked for that slot. Contact the office to change it.");
    if (on && !existing.length) {
      const weekday = WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
      await t`
        insert into app.availability (carer, date, shift, shift_text, available, accepted, role, nurse_name, nurse_phone, weekday, priority, created_by)
        values (${carer.id}, ${fromDay(day)}, ${slot}, ${meta.label}, true, 'pending', ${carer.roles?.[0] ?? null},
                ${carer.name.split(" ")[0]}, ${carer.phone}, ${weekday}, 0, ${carer.id})`;
      await t`update app.users set availability_set = true where id = ${carer.id} and not availability_set`;
    } else if (!on && existing.length) {
      await t`delete from app.availability where id = any(${existing.map((e) => e.id)}::uuid[])`;
    }
  });
}

// ---- progress notes ---------------------------------------------------------

/** Saves the carer's summary, links it to the shift, then (best effort) sorts it into the note's fields. */
/** Saves a carer's progress note for their NDIS shift. `anyDate` lifts the 2-day window (notes the carer emailed in). */
export async function submitNote(carer: string, id: string, summary: string, extra: { comms?: string; bestDay?: string; anyDate?: boolean; createdBy?: string } = {}) {
  const text = summary.trim();
  const comms = (extra.comms ?? "").trim().slice(0, 4000) || "Nothing to report.";
  const bestDay = (extra.bestDay ?? "").trim().slice(0, 4000) || null;
  if (text.length < 20) throw new Error("Please write a little more about the shift.");
  if (text.length > 8000) throw new Error("That's too long. Please keep it under 8,000 characters.");
  const noteId = await sql.begin(async (tx) => {
    const t = tx as unknown as Tx;
    const s = await myShift(carer, id, t);
    if (!s) throw new Error("We couldn't find this shift.");
    if (s.kind !== "ndis") throw new Error("Progress notes are only needed for NDIS shifts.");
    if (s.cancelled) throw new Error("This shift has been cancelled.");
    if (s.note_submitted) throw new Error("A progress note has already been submitted for this shift.");
    if (!extra.anyDate && !noteOpen(s)) throw new Error(NOTE_CLOSED);
    const [row] = await t<{ id: string }[]>`
      insert into app.progress_notes (carer, participant, coordinator, shift, date, summary, comms, best_day, submit, created_by)
      select ${carer}, s.participant, s.coordinator, s.id, s.date, ${text}, ${comms}, ${bestDay}, true, ${extra.createdBy ?? carer} from app.shifts s where s.id = ${id}
      returning id`;
    await t`update app.shifts set progress_note = ${row.id} where id = ${id}`;
    return row.id;
  });

  let filled = false;
  try {
    const fields = await fillNoteFields(text);
    if (fields) {
      // The communication book stays exactly as the carer typed it; the AI fills the other fields only.
      const cols = NOTE_FIELDS.filter((f) => f !== "comms");
      await sql`update app.progress_notes set ${sql(fields, ...cols)} where id = ${noteId}`;
      filled = true;
    }
  } catch (e) {
    console.error("note field filling failed", e);
  }
  await commsToChat(noteId, (extra.comms ?? "").trim());
  await analyseNoteSafely(noteId);
  return { noteId, filled };
}

export const slotsForShift = slotsFor;

import { analyseNoteSafely } from "./noteAlert";

/** "Nothing to report", "N/A", "none", "all good" and the like: nothing for the chat. */
export function nothingToReport(text: string) {
  const t = text.trim().toLowerCase().replace(/[.!\s]+$/g, "");
  if (t.length === 0 || t === "-" || t === "–") return true;
  return /^(n\/?a|nil|none|no|nope|nothing|nothing (much|new|else|further|significant|special|notable|major|to (report|add|note|mention|share|say|declare))( to (report|add|note|mention))?|no (comms|communications?|updates?|news|issues|concerns|changes|incidents?|messages?|calls?)( (to report|today|this shift|made|received))?|not applicable|all (good|fine|well|ok|okay)|everything (is )?(good|fine|ok|okay)|nothing to report today|nothing reported)$/.test(t);
}

/** What the carer wrote in the communication book (not the summary, and nothing like "Nothing to report") goes into
 *  the participant's chat, from the carer, and is emailed to Paul. */
async function commsToChat(noteId: string, typed: string) {
  try {
    const [n] = await sql<{ participant: string | null; carer: string | null; first: string | null; carer_name: string | null; participant_name: string | null; day: string | null }[]>`
      select n.participant, n.carer, split_part(trim(c.first_name), ' ', 1) as first,
             nullif(trim(concat_ws(' ', trim(c.first_name), trim(c.last_name))), '') as carer_name,
             nullif(trim(concat_ws(' ', trim(p.first_name), trim(p.last_name))), '') as participant_name,
             to_char(n.date at time zone 'Australia/Melbourne', 'Dy DD Mon YYYY') as day
        from app.progress_notes n left join app.users c on c.id = n.carer left join app.users p on p.id = n.participant
       where n.id = ${noteId}`;
    const text = typed.slice(0, 4000);
    if (!n?.participant || !n.carer || nothingToReport(text)) return;
    await postAs(n.participant, { id: n.carer, firstName: n.first ?? "" }, text);
    await emailComms(n, text);
  } catch (e) {
    console.error("communication book to chat failed", noteId, e);
  }
}

/** Paul gets an email with each communication book entry. */
async function emailComms(n: { participant: string | null; carer_name: string | null; participant_name: string | null; day: string | null }, text: string) {
  if (!env.automationsLive) return;
  try {
    const carer = n.carer_name ?? "A carer";
    const participant = n.participant_name ?? "a participant";
    const page = `https://knightingale.com.au/participants/${n.participant}`;
    await sendPlainEmail({
      to: env.commsEmailTo,
      subject: `Communication book: ${participant} (from ${carer})`,
      text: `${carer} wrote in ${participant}'s communication book${n.day ? ` (shift on ${n.day})` : ""}:\n\n${text}\n\n${page}`,
      html: brandedHtml({
        kind: "Communication book",
        preview: `${carer} wrote in ${participant}'s communication book.`,
        rows: [["Participant", participant], ["Carer", carer], ...(n.day ? [["Shift", n.day] as [string, string]] : [])],
        section: { heading: "What they wrote", text },
        buttons: [{ label: "View participant", href: page }],
      }),
      attachments: [],
    });
  } catch (e) {
    console.error("communication book email failed", e);
  }
}
import { sendPlainEmail } from "@/lib/postmark";
import { brandedHtml } from "@/lib/email/branded";
import { postAs } from "@/lib/chats/data";
