// The requested form a carer completes after checking in. It can't be closed until the participant has signed,
// and check-out is refused while it is outstanding.
import { sql } from "@/lib/db";
import { dbValues, melbMidnight, readForm, type Section } from "@/lib/forms/fields";
import { DOCS, docId, saveDoc, signAgreement, type DocDef } from "./docs";
import { saveIntake } from "./intake";
import { FORMS, formsTable, isFormKey, type FormKey } from "./forms";
import { nextRequestedForm } from "./formPrompts";

type ShiftLite = { id: string; participant: string | null; cancelled: boolean; attend_start: Date | null; attend_end: Date | null };

const signed = async (participant: string, form: FormKey) => (await formsTable(participant))[0]?.forms[form].signed ?? false;

/**
 * The form outstanding on this shift, if any: the one recorded for the shift (or, if the carer never opened today,
 * the next requested form, recorded now unless `record` is false). A form signed some other way counts as done.
 */
export async function outstandingForm(carer: string, s: ShiftLite, record: boolean): Promise<FormKey | null> {
  if (!s.participant || s.cancelled || !s.attend_start || s.attend_end) return null;
  const [p] = await sql<{ form: string; completed_at: Date | null }[]>`select form, completed_at from app.form_prompts where shift = ${s.id}`;
  if (p?.completed_at) return null;
  const form = p && isFormKey(p.form) ? p.form : await nextRequestedForm(s.participant);
  if (!form) return null;
  if (await signed(s.participant, form)) {
    if (p && record) await sql`update app.form_prompts set completed_at = now() where shift = ${s.id}`;
    return null;
  }
  if (!p && record) {
    await sql`insert into app.form_prompts (shift, carer, participant, form, seen_at) values (${s.id}, ${carer}, ${s.participant}, ${form}, now()) on conflict (shift) do nothing`;
  }
  return form;
}

/** The first checked-in shift (of these) with a form still to complete. */
export async function checkInFormDue(carer: string, shifts: ShiftLite[], record: boolean) {
  for (const s of shifts) {
    const form = await outstandingForm(carer, s, record);
    if (form) return { shift: s.id, form };
  }
  return null;
}

/** Why check-out is refused, or null. */
export async function checkoutBlock(carer: string, s: ShiftLite): Promise<string | null> {
  const form = await outstandingForm(carer, s, false);
  if (!form) return null;
  return `Please complete the ${FORMS.find((f) => f.key === form)!.long} with the participant before you check out.`;
}

const today = () => melbMidnight(new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne" }).format(new Date()));

/** Saves only the signatures on a document (Info Booklet, Risk Assessment, Support Plan), dated today. */
async function signOnly(d: DocDef, participant: string, f: FormData, by: string) {
  const def = FORMS.find((x) => x.key === d.key)!;
  const sigs: Section[] = [{ title: "Signatures", fields: def.sigs.map((col) => ({ col, label: col, kind: "signature" as const })) }];
  const v: Record<string, unknown> = { ...dbValues(sigs, readForm(sigs, f)), [def.date]: today(), updated_at: new Date() };
  if (def.sigs.includes("representative_signature")) {
    const rep = String(f.get("representative") ?? "").trim();
    if (v.representative_signature && !rep) throw new Error("Please enter the representative's name.");
    if (rep) v.representative = rep;
  }
  const id = await docId(d, participant);
  if (id) { await sql`update ${sql(`app.${d.table}`)} set ${sql(v)} where id = ${id}`; return; }
  await sql.begin(async (tx) => {
    const [row] = await tx<{ id: string }[]>`insert into ${sql(`app.${d.table}`)} ${sql({ ...v, participant, created_by: by })} returning id`;
    await tx`update app.users set ${sql({ [d.link]: row.id })} where id = ${participant}`;
  });
}

/** Saves the carer's form for the shift. Throws (with a message for the carer) if it isn't signed yet. */
export async function completeCheckInForm(carer: string, s: ShiftLite, form: FormKey, f: FormData) {
  const p = s.participant!;
  if (form === "intake") await saveIntake(p, f, carer);
  else if (form === "service") {
    await signAgreement(p, {
      participantSignature: String(f.get("participant_signature") ?? "") || null,
      representativeSignature: String(f.get("representative_signature") ?? "") || null,
      representative: String(f.get("representative") ?? "") || null,
    }, carer);
  } else if (form === "consent" || form === "emergency") await saveDoc(DOCS[form], p, f, carer);
  else await signOnly(DOCS[form], p, f, carer);

  // A signed form with no date gets today's.
  const def = FORMS.find((x) => x.key === form)!;
  const id = form === "intake"
    ? (await sql<{ id: string | null }[]>`select intake_form as id from app.users where id = ${p}`)[0]?.id
    : await docId(DOCS[form], p);
  if (id) await sql`update ${sql(`app.${def.table}`)} set ${sql(def.date)} = coalesce(${sql(def.date)}, ${today()}) where id = ${id}`;

  if (!(await signed(p, form))) throw new Error("Please ask the participant (or their representative) to sign before you save.");
  await sql`insert into app.form_prompts (shift, carer, participant, form, seen_at, completed_at) values (${s.id}, ${carer}, ${p}, ${form}, now(), now())
    on conflict (shift) do update set completed_at = now()`;
}
