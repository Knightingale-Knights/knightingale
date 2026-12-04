// The participant's intake as plain text, for the support summary carers request.
import { INTAKE, intakeFor } from "@/lib/participants/intake";
import { loadOptions, readRecord, type Field, type Options } from "@/lib/forms/fields";

// Sections a carer needs to know (not NDIS funding, carer preferences, emergency contacts or signatures).
const SECTIONS = ["About you", "Health", "Diet", "Support needs", "Goals"];
const SKIP = new Set(["legal_issues"]);

/** Shown word for word on the summary (the AI never rewrites these, so nothing safety-critical changes). */
const FACTS: { label: string; cols: string[] }[] = [
  { label: "Allergies", cols: ["allergies"] },
  { label: "Dietary requirements", cols: ["diet_requirements", "vegetarian", "vegan", "dairy", "gluten"] },
  { label: "Food they don't like", cols: ["dont_eat"] },
  { label: "Mobility aids", cols: ["mobility"] },
  { label: "Manual handling", cols: ["manual_handling"] },
  { label: "Personal care", cols: ["personal_care"] },
  { label: "Communication", cols: ["communication_type"] },
  { label: "Languages", cols: ["language", "interpreter"] },
  { label: "Behaviour support plan", cols: ["bsp"] },
];

const FIELDS = new Map(INTAKE.flatMap((s) => s.fields).map((f) => [f.col, f]));

function show(f: Field, v: unknown, opts: Options): string {
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "";
  const disp = (x: unknown) => ("set" in f ? opts[f.set]?.find((o) => o.value === x)?.display : undefined) ?? String(x);
  if (Array.isArray(v)) return v.map(disp).join(", ");
  if (f.kind === "yesno" || typeof v === "boolean") {
    const t = String(v).toLowerCase();
    return t === "true" || t === "yes" ? "Yes" : t === "false" || t === "no" ? "No" : String(v);
  }
  if (typeof v === "object") return "";
  return disp(v).trim();
}

/** One fact's value: free text as written, plus any yes/no diets that apply ("Vegan", "Gluten free"). */
function fact(cols: string[], rec: Record<string, unknown>, opts: Options) {
  const parts: string[] = [];
  for (const c of cols) {
    const f = FIELDS.get(c);
    if (!f) continue;
    const v = show(f, rec[c], opts);
    if (!v) continue;
    if (f.kind === "yesno") {
      if (v === "Yes") parts.push(c === "interpreter" ? "Needs an interpreter" : f.label);
      else if (c === "bsp") parts.push("No");
    } else parts.push(v);
  }
  return parts.join(". ");
}

export type IntakeInfo = { text: string; facts: { label: string; value: string }[] };

/** The intake as labelled lines for the AI, and the key facts to print as written. Null if there's no intake. */
export async function intakeInfo(participant: string): Promise<IntakeInfo | null> {
  const cur = await intakeFor(participant);
  if (!cur?.id) return null;
  const [rec, opts] = await Promise.all([readRecord("intakes", cur.id), loadOptions(INTAKE)]);
  const lines: string[] = [];
  for (const s of INTAKE.filter((x) => SECTIONS.includes(x.title))) {
    const rows = s.fields.filter((f) => !SKIP.has(f.col)).map((f) => [f.label, show(f, rec[f.col], opts)] as const).filter(([, v]) => v);
    if (rows.length) lines.push(`${s.title}:`, ...rows.map(([l, v]) => `- ${l}: ${v}`), "");
  }
  // Allergies always shows, so a blank never reads as "no allergies".
  const facts = FACTS.map((x) => ({ label: x.label, value: fact(x.cols, rec, opts) || (x.label === "Allergies" ? "Not recorded on the intake" : "") })).filter((x) => x.value);
  if (!lines.length) return null;
  return { text: lines.join("\n").trim(), facts };
}
