import { sql } from "@/lib/db";
import { classOf, type ShiftClass, type Usual, type UsualTimes } from "./autofill";

export async function usualTimes(): Promise<UsualTimes> {
  const rows = await sql<{ location: string; track: string; start_time: number; end_time: number; hours: number | null; n: number }[]>`
    select s.location::text as location, r.track, s.start_time::int as start_time, s.end_time::int as end_time,
           s.hours::float8 as hours, count(*)::int as n
      from app.shifts s join app.residential_prices r on r.id = s.res_pricing
     where s.location is not null and s.date > now() - interval '180 days' and not coalesce(s.cancelled, false)
       and s.start_time is not null and s.end_time is not null
     group by 1, 2, 3, 4, 5`;
  const best: Record<string, { n: number; u: Usual }> = {};
  for (const r of rows) {
    const key = `${r.location}|${r.track}|${classOf(r.start_time)}`;
    if (!best[key] || r.n > best[key].n) best[key] = { n: r.n, u: { start: r.start_time, end: r.end_time, hours: r.hours } };
  }
  const out: UsualTimes = {};
  for (const [key, { u }] of Object.entries(best)) {
    const [loc, track, cls] = key.split("|");
    ((out[loc] ??= {})[track] ??= {})[cls as ShiftClass] = u;
  }
  return out;
}
