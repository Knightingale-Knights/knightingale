import { sql } from "@/lib/db";
import { fileBytes } from "./fileBytes";

export type DocExample = { accepted: boolean; note: string; bytes: Buffer; mime: string };

const MAX_ACCEPTED = 3;
const MAX_REJECTED = 3;

/** Reference documents for this document type (app.doc_examples), for the AI to compare an upload against. */
export async function docExamples(docKey: string): Promise<DocExample[]> {
  const rows = await sql<{ accepted: boolean; note: string; url: string }[]>`
    select accepted, note, url from app.doc_examples where doc_key = ${docKey} order by accepted desc, id`;
  const pick = [...rows.filter((r) => r.accepted).slice(0, MAX_ACCEPTED), ...rows.filter((r) => !r.accepted).slice(0, MAX_REJECTED)];
  const out: DocExample[] = [];
  for (const r of pick) {
    const f = await fileBytes(r.url).catch(() => null);
    if (f && /^(application\/pdf|image\/(png|jpeg|gif|webp))$/.test(f.mime)) out.push({ accepted: r.accepted, note: r.note, ...f });
  }
  return out;
}
