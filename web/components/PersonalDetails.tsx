import { sql } from "@/lib/db";

type Row = { name: string | null; gender: string | null; dob: string | null; address: string | null; phone: string | null; email: string | null; contact_pref: string | null; ndis_number: string | null };

/** The participant's details from their profile and intake. */
export async function personalDetails(participant: string): Promise<[string, string][]> {
  const [r] = await sql<Row[]>`
    with i as (select * from app.intakes where id = coalesce((select intake_form from app.users where id = ${participant}),
                 (select i2.id from app.intakes i2 where i2.participant = ${participant} order by i2.updated_at desc limit 1)))
    select trim(concat_ws(' ', trim(u.first_name), trim(u.last_name))) as name,
           coalesce(nullif(trim(i.gender), ''), initcap(u.sex)) as gender,
           to_char(u.date_of_birth at time zone 'Australia/Melbourne', 'DD/MM/YYYY') as dob,
           u.address->>'address' as address, u.phone_number as phone, u.email,
           (select display from app.option_values where set_key = 'communication_method' and value = i.communication_method) as contact_pref,
           u.ndis_number
      from app.users u left join i on true
     where u.id = ${participant}`;
  if (!r) return [];
  return [
    ["Full name", r.name], ["Gender", r.gender], ["D.O.B", r.dob], ["Address", r.address], ["Phone number", r.phone],
    ["Email", r.email], ["Contact preference", r.contact_pref], ["NDIS number", r.ndis_number],
  ].map(([k, v]) => [k as string, v?.trim() || "-"]);
}

/** "Personal details" at the top of every participant form. */
export async function PersonalDetails({ participant }: { participant: string }) {
  const rows = await personalDetails(participant);
  if (!rows.length) return null;
  return (
    <section className="doc-view personal-details">
      <h2>Personal details</h2>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}
