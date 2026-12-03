// Which participant forms each active participant has signed (admin Forms dashboard).
// A form counts as done once its row (the participant's link field, else their newest row) has a signature.
import { sql } from "@/lib/db";

export type FormKey = "consent" | "service" | "emergency" | "risk" | "support" | "info" | "intake";

export const FORMS: { key: FormKey; title: string; long: string; table: string; link: string; sigs: string[]; date: string }[] = [
  { key: "consent", long: "Privacy Consent Form", title: "Consent", table: "consents", link: "consent", sigs: ["participant_signature"], date: "signed_date" },
  { key: "service", long: "Service Agreement", title: "Service Agreement", table: "service_agreements", link: "service_agreement", sigs: ["participant_signature", "representative_signature"], date: "signed_date" },
  { key: "emergency", long: "Emergency Plan", title: "Emergency Plan", table: "emergency_plans", link: "emergency_plan", sigs: ["participant_signature"], date: "signed_date" },
  { key: "risk", long: "Risk Assessment", title: "Risk Assessment", table: "risk_assessments", link: "risk_assessment", sigs: ["participant_signature"], date: "signature_date" },
  { key: "support", long: "Support Plan", title: "Support Plan", table: "support_plans", link: "support_plan", sigs: ["participant_signature"], date: "signed_date" },
  { key: "info", long: "Information Booklet sign-off", title: "Info Booklet", table: "info_book_signoffs", link: "info_book", sigs: ["participant_signature", "representative_signature"], date: "signed_date" },
  { key: "intake", long: "Intake Form", title: "Intake", table: "intakes", link: "intake_form", sigs: ["participant_signature", "representative_signature"], date: "signature_date" },
];

/** Admin link to a participant's form. */
export const formHref = (participant: string, key: FormKey) => `/participants/${participant}/${key}`;

export type FormStatus = { signed: boolean; date: string | null };
export type FormRow = { id: string; name: string; forms: Record<FormKey, FormStatus> };

// One column pair per form: is it signed, and when (Melbourne date). Built from the constants above only.
const COLS = FORMS.map((f) => {
  const row = `coalesce((select x.id from app.${f.table} x where x.id = u.${f.link}),
    (select x.id from app.${f.table} x where x.participant = u.id order by x.updated_at desc limit 1))`;
  const sig = f.sigs.map((s) => `nullif(x.${s}, '')`).join(", ");
  return `(select coalesce(${sig}) is not null from app.${f.table} x where x.id = ${row}) as ${f.key}_signed,
    (select to_char(x.${f.date} at time zone 'Australia/Melbourne', 'DD/MM/YYYY') from app.${f.table} x where x.id = ${row}) as ${f.key}_date`;
}).join(",\n");

export async function formsTable(participant?: string): Promise<FormRow[]> {
  const rows = await sql<Record<string, unknown>[]>`
    select u.id, trim(concat_ws(' ', u.first_name, u.last_name)) as name, ${sql.unsafe(COLS)}
      from app.users u
     where u.account_type = 'participant' and (${participant ?? null}::uuid is null and coalesce(u.active, false) or u.id = ${participant ?? null}::uuid)
     order by u.first_name, u.last_name`;
  return rows.map((r) => ({
    id: r.id as string,
    name: (r.name as string) || "(no name)",
    forms: Object.fromEntries(FORMS.map((f) => [f.key, { signed: Boolean(r[`${f.key}_signed`]), date: (r[`${f.key}_date`] as string | null) ?? null }])) as Record<FormKey, FormStatus>,
  }));
}

// ---- Requests: which unsigned forms carers should get completed, and the popup message per form ----

export const isFormKey = (k: string): k is FormKey => FORMS.some((f) => f.key === k);

/** Requested forms per participant (participant id -> set of form keys). */
export async function formRequests(): Promise<Map<string, Set<FormKey>>> {
  const rows = await sql<{ participant: string; form: FormKey }[]>`select participant, form from app.form_requests`;
  const m = new Map<string, Set<FormKey>>();
  for (const r of rows) m.set(r.participant, (m.get(r.participant) ?? new Set()).add(r.form));
  return m;
}

export async function setFormRequest(participant: string, form: FormKey, on: boolean, by: string) {
  if (on) await sql`insert into app.form_requests (participant, form, requested_by) values (${participant}, ${form}, ${by}) on conflict do nothing`;
  else await sql`delete from app.form_requests where participant = ${participant} and form = ${form}`;
}

/** Requests the form for every active participant who hasn't signed it (on), or clears every request for it (off). */
export async function setFormRequestAll(form: FormKey, on: boolean, by: string) {
  if (!on) { await sql`delete from app.form_requests where form = ${form}`; return; }
  const unsigned = (await formsTable()).filter((r) => !r.forms[form].signed).map((r) => r.id);
  if (!unsigned.length) return;
  await sql`insert into app.form_requests ${sql(unsigned.map((participant) => ({ participant, form, requested_by: by })))} on conflict do nothing`;
}

export async function formPopups(): Promise<Record<string, string>> {
  const rows = await sql<{ form: string; message: string }[]>`select form, message from app.form_popups`;
  return Object.fromEntries(rows.map((r) => [r.form, r.message]));
}

export async function saveFormPopup(form: FormKey, message: string, by: string) {
  await sql`insert into app.form_popups (form, message, updated_by) values (${form}, ${message}, ${by})
    on conflict (form) do update set message = excluded.message, updated_at = now(), updated_by = excluded.updated_by`;
}
