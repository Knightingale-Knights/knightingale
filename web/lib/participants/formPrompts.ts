// Carer popups for requested participant forms. On today's shifts, each shift with a participant who has a
// requested, unsigned form is given one form (the first missing in FORMS order) and the carer sees that form's popup
// until they tap OK. The form recorded for the shift is the one they complete at check-in.
import { sql } from "@/lib/db";
import { FORMS, formPopups, formsTable, type FormKey } from "./forms";

export type PopupVars = { carer: string; participant: string; her: string; form: string };

/** Fills {{carer}}, {{participant}}, {{her}} and {{form}} in a popup message. */
export function fillPopup(message: string, v: PopupVars) {
  return message.replace(/\{\{\s*(carer|participant|her|form)\s*\}\}/gi, (_, k: string) => v[k.toLowerCase() as keyof PopupVars]);
}

/** her / him / them, from the participant's sex (or intake gender). */
export async function pronoun(participant: string): Promise<string> {
  const [r] = await sql<{ g: string | null }[]>`
    select lower(coalesce(nullif(u.sex, ''), i.gender)) as g
      from app.users u left join app.intakes i on i.id = u.intake_form where u.id = ${participant}`;
  return r?.g === "female" ? "her" : r?.g === "male" ? "him" : "them";
}

/** The first requested form this participant hasn't signed, if any. */
export async function nextRequestedForm(participant: string): Promise<FormKey | null> {
  const reqs = new Set((await sql<{ form: string }[]>`select form from app.form_requests where participant = ${participant}`).map((r) => r.form));
  if (!reqs.size) return null;
  const [row] = await formsTable(participant);
  return FORMS.find((f) => reqs.has(f.key) && !row?.forms[f.key].signed)?.key ?? null;
}

export type FormPopupItem = { shift: string; title: string; text: string };

/**
 * Popups for the carer's shifts today. Records which form each shift is asked about (first time only),
 * unless `record` is false (the office viewing as the carer).
 */
export async function todayFormPopups(carer: { id: string; name: string }, shifts: { id: string; participant: string | null; participant_name: string | null; cancelled: boolean; attend_end: Date | null }[], record: boolean): Promise<FormPopupItem[]> {
  const list = shifts.filter((s) => s.participant && !s.cancelled && !s.attend_end);
  if (!list.length) return [];
  const prompts = new Map((await sql<{ shift: string; form: FormKey; seen_at: Date | null }[]>`
    select shift, form, seen_at from app.form_prompts where shift in ${sql(list.map((s) => s.id))}`).map((p) => [p.shift, p]));
  const messages = await formPopups();
  const out: FormPopupItem[] = [];
  for (const s of list) {
    const p = prompts.get(s.id);
    if (p?.seen_at) continue;
    const form = p?.form ?? await nextRequestedForm(s.participant!);
    if (!form) continue;
    if (!p && record) {
      await sql`insert into app.form_prompts (shift, carer, participant, form) values (${s.id}, ${carer.id}, ${s.participant!}, ${form}) on conflict (shift) do nothing`;
    }
    const f = FORMS.find((x) => x.key === form)!;
    out.push({
      shift: s.id,
      title: `${f.long} needed`,
      text: fillPopup(messages[form] ?? "", {
        carer: carer.name.split(" ")[0],
        participant: (s.participant_name ?? "the participant").split(" ")[0],
        her: await pronoun(s.participant!),
        form: f.long,
      }),
    });
  }
  return out;
}

/** OK on the popup. Only the carer rostered on the shift can mark it. */
export async function markFormPopupSeen(shift: string, carer: string) {
  await sql`update app.form_prompts set seen_at = now() where shift = ${shift} and carer = ${carer} and seen_at is null`;
}

/** The popup a carer would see for this participant and form (walkthrough preview, sample carer Sarah). */
export async function previewPopup(participant: string, name: string, form: FormKey): Promise<FormPopupItem> {
  const f = FORMS.find((x) => x.key === form)!;
  const messages = await formPopups();
  return {
    shift: "preview",
    title: `${f.long} needed`,
    text: fillPopup(messages[form] ?? "", { carer: "Sarah", participant: name.split(" ")[0] || "the participant", her: await pronoun(participant), form: f.long }),
  };
}
