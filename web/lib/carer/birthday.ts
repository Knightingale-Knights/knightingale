import { sql } from "@/lib/db";

export type BirthdayMoment = { name: string; day: string; belated: boolean };

/** How long after a birthday the belated celebration still shows if the carer hasn't opened the app since. */
const BELATED_DAYS = 60;

/**
 * The carer's birthday celebration, if one is waiting: their most recent birthday (Melbourne), as long as
 * they haven't seen its celebration yet and it was within the last 60 days. On the day it's "Happy Birthday";
 * after the day it's belated. A 29 February birthday falls on 28 February in other years.
 */
export async function birthdayMoment(id: string): Promise<BirthdayMoment | null> {
  const [r] = await sql<{ first_name: string | null; day: string; belated: boolean }[]>`
    with t as (select (now() at time zone 'Australia/Melbourne')::date as today),
    b as (
      select u.first_name, u.bday_seen_on, t.today,
             (date_of_birth at time zone 'Australia/Melbourne')::date as dob
        from app.users u, t where u.id = ${id} and u.date_of_birth is not null),
    occ as (
      select first_name, bday_seen_on, today,
             make_date(extract(year from today)::int, extract(month from dob)::int,
                       least(extract(day from dob)::int, extract(day from (date_trunc('month', make_date(extract(year from today)::int, extract(month from dob)::int, 1)) + interval '1 month - 1 day'))::int)) as this_year,
             make_date(extract(year from today)::int - 1, extract(month from dob)::int,
                       least(extract(day from dob)::int, extract(day from (date_trunc('month', make_date(extract(year from today)::int - 1, extract(month from dob)::int, 1)) + interval '1 month - 1 day'))::int)) as last_year
        from b)
    select first_name, to_char(d, 'YYYY-MM-DD') as day, d < today as belated
      from (select *, case when this_year <= today then this_year else last_year end as d from occ) x
     where today - d <= ${BELATED_DAYS} and (bday_seen_on is null or bday_seen_on < d)`;
  if (!r) return null;
  return { name: (r.first_name ?? "").trim() || "you", day: r.day, belated: r.belated };
}

/** The carer has seen this birthday's celebration, so it won't show again. */
export async function markBirthdaySeen(id: string, day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
  await sql`update app.users set bday_seen_on = ${day}::date where id = ${id} and (bday_seen_on is null or bday_seen_on < ${day}::date)`;
}
