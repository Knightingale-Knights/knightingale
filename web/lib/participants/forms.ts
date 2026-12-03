// Which participant forms each active participant has signed (admin Forms dashboard).
// A form counts as done once its row (the participant's link field, else their newest row) has a signature.
import { sql } from "@/lib/db";

export type FormKey = "consent" | "service" | "emergency" | "risk" | "support" | "info" | "intake";

export const FORMS: { key: FormKey; title: string; table: string; link: string; sigs: string[]; date: string }[] = [
  { key: "consent", title: "Consent", table: "consents", link: "consent", sigs: ["participant_signature"], date: "signed_date" },
  { key: "service", title: "Service Agreement", table: "service_agreements", link: "service_agreement", sigs: ["participant_signature", "representative_signature"], date: "signed_date" },
  { key: "emergency", title: "Emergency Plan", table: "emergency_plans", link: "emergency_plan", sigs: ["participant_signature"], date: "signed_date" },
  { key: "risk", title: "Risk Assessment", table: "risk_assessments", link: "risk_assessment", sigs: ["participant_signature"], date: "signature_date" },
  { key: "support", title: "Support Plan", table: "support_plans", link: "support_plan", sigs: ["participant_signature"], date: "signed_date" },
  { key: "info", title: "Info Booklet", table: "info_book_signoffs", link: "info_book", sigs: ["participant_signature", "representative_signature"], date: "signed_date" },
  { key: "intake", title: "Intake", table: "intakes", link: "intake_form", sigs: ["participant_signature", "representative_signature"], date: "signature_date" },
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

export async function formsTable(): Promise<FormRow[]> {
  const rows = await sql<Record<string, unknown>[]>`
    select u.id, trim(concat_ws(' ', u.first_name, u.last_name)) as name, ${sql.unsafe(COLS)}
      from app.users u
     where u.account_type = 'participant' and coalesce(u.active, false)
     order by u.first_name, u.last_name`;
  return rows.map((r) => ({
    id: r.id as string,
    name: (r.name as string) || "(no name)",
    forms: Object.fromEntries(FORMS.map((f) => [f.key, { signed: Boolean(r[`${f.key}_signed`]), date: (r[`${f.key}_date`] as string | null) ?? null }])) as Record<FormKey, FormStatus>,
  }));
}
