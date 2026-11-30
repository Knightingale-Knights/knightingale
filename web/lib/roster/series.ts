// Repeating series: Klarra's recurring shift generator (Railway, Fridays) creates the next shift (a week, a fortnight
// or a month on) for every active
// series (public.recurring_shift_templates). A shift joins a series when it is sent to Klarra marked recurring;
// unticking "Repeats weekly" stops the series, and shifts already created stay.
import { sql } from "@/lib/db";

type Link = { template: number | null; active: boolean | null };

async function linkOf(shiftId: string): Promise<Link> {
  const [r] = await sql<Link[]>`
    select ps.recurring_template_id as template, t.active
      from app.shifts s
      left join public.shifts ps on ps.bubble_shift_id = coalesce(s.bubble_id, s.id::text)
      left join public.recurring_shift_templates t on t.id = ps.recurring_template_id
     where s.id = ${shiftId}
     order by ps.recurring_template_id nulls last limit 1`;
  return r ?? { template: null, active: null };
}

export const REPEATS = ["weekly", "fortnightly", "monthly"] as const;
export type Repeat = (typeof REPEATS)[number];
export const asRepeat = (v: unknown): Repeat | null => (REPEATS as readonly unknown[]).includes(v) ? (v as Repeat) : null;

/** What app.shifts.recurring says about the series: "fortnightly"/"monthly", anything else that's set is weekly. */
export const repeatOf = (recurring: string | null): Repeat | null =>
  !recurring ? null : asRepeat(recurring.trim().toLowerCase()) ?? "weekly";

/**
 * Starts, changes or stops the series for this shift (weekly, fortnightly or monthly on the same date).
 * Call before telling Klarra about the shift: Klarra makes the series when it hears the shift is recurring.
 */
export async function setRepeat(shiftId: string, repeat: Repeat | null) {
  const link = await linkOf(shiftId);
  if (repeat) {
    await sql`update app.shifts set recurring = ${repeat} where id = ${shiftId}`;
    if (link.template) await sql`update public.recurring_shift_templates set active = true, frequency = ${repeat} where id = ${link.template}`;
  } else {
    if (link.template && link.active) await sql`update public.recurring_shift_templates set active = false where id = ${link.template}`;
    await sql`update app.shifts set recurring = null where id = ${shiftId}`;
  }
}

/** Kept for callers that only know on/off: on keeps the series' current frequency (weekly if new). */
export async function setWeekly(shiftId: string, on: boolean) {
  if (!on) return setRepeat(shiftId, null);
  const [r] = await sql<{ f: string | null }[]>`
    select t.frequency as f from app.shifts s
      left join public.shifts ps on ps.bubble_shift_id = coalesce(s.bubble_id, s.id::text)
      left join public.recurring_shift_templates t on t.id = ps.recurring_template_id
     where s.id = ${shiftId} order by ps.recurring_template_id nulls last limit 1`;
  return setRepeat(shiftId, asRepeat(r?.f) ?? "weekly");
}
