import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { sql } from "@/lib/db";
import { bearerOk } from "@/lib/texts/auth";
import { docDef } from "@/lib/compliance/docs";
import { readExpiry } from "@/lib/compliance/expiryReader";
import { fileBytes } from "@/lib/compliance/fileBytes";
import { docExamples } from "@/lib/compliance/examples";
import { removeDoc } from "@/lib/compliance/data";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// One-off (30 Nov 2026): every AHPRA document on file is read again and compared with the reference certificates.
// Anything that isn't the official certificate of registration is removed, and the carer is added to the
// "Please upload your AHPRA certificate" notice so they're asked for it next time they open the app.
// Each file is noted in app.doc_recheck (doc 'ahpra') so it's only read once.
// Finished 1 Dec 2026 and taken off the cron schedule: qualification rows with no carer can't be noted,
// so they were read again every run (about $20 of Claude a day). Those rows are skipped now.
const NOTICE = "b08ea0a9-262a-41b4-a5f4-6636b820aa1f";
const BATCH = 12;
const AT_ONCE = 4;
const OK_MIME = /^(application\/pdf|image\/(png|jpeg|gif|webp))$/;

type Job = { carer: string; file: string };

async function check(j: Job, today: string, examples: Awaited<ReturnType<typeof docExamples>>): Promise<string> {
  const d = docDef("ahpra")!;
  const f = await fileBytes(j.file);
  if (!f) return "no file";
  if (!OK_MIME.test(f.mime)) return `unsupported ${f.mime}`;
  const r = await readExpiry(f.bytes, f.mime, d.ai!.label, d.ai!.fallbackMonths, today, false, null, examples);
  if (!r) return "no reading";
  if (r.reason?.startsWith("ai_")) throw new Error(r.reason);
  if (r.reason !== "document_type_mismatch") return `ok${r.documentType ? `: ${r.documentType}` : ""}`.slice(0, 300);
  await removeDoc(j.carer, "ahpra", [j.file]);
  // Nothing left on file: the expiry came from a document that's gone, so it goes too.
  await sql`update app.qualifications set expiry = null, updated_at = now()
             where carer = ${j.carer} and not exists (select 1 from app.qualifications q where q.carer = ${j.carer} and cardinality(q.ahpra) > 0)`;
  await sql`update app.carer_notices set carers = array_append(carers, ${j.carer}::uuid), updated_at = now()
             where id = ${NOTICE} and not (${j.carer}::uuid = any(carers))`;
  return `removed: ${r.mismatchReason ?? r.documentType ?? "not the certificate"}`.slice(0, 300);
}

export async function GET(req: Request) {
  if (!bearerOk(req, env.cronSecret)) return NextResponse.json({ ok: false }, { status: 401 });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne" }).format(new Date());
  // Nurses with a police check, WWCC and NDIS screening on file go first (Paul wants their documents together).
  const jobs = await sql<Job[]>`
    select carer, file from (
      select distinct q.carer::text as carer, f.file,
             (exists (select 1 from app.police_checks x where x.carer = q.carer and coalesce(x.image, '') <> '')
          and exists (select 1 from app.wwcc_checks x where x.carer = q.carer and coalesce(x.image, '') <> '')
          and exists (select 1 from app.ndis_screening_checks x where x.carer = q.carer and coalesce(x.image, '') <> '')) as full_set
        from app.qualifications q, unnest(q.ahpra) as f(file)
       where q.carer is not null
         and coalesce(f.file, '') <> ''
         and not exists (select 1 from app.doc_examples e where e.doc_key = 'ahpra' and e.url = f.file)
         and not exists (select 1 from app.doc_recheck r where r.doc = 'ahpra' and r.file = f.file)
    ) j
    order by full_set desc
    limit ${BATCH}`;
  const examples = jobs.length ? await docExamples("ahpra") : [];
  const done: string[] = [];
  for (let i = 0; i < jobs.length; i += AT_ONCE) {
    await Promise.all(jobs.slice(i, i + AT_ONCE).map(async (j) => {
      let result: string;
      try { result = await check(j, today, examples); } catch (e) {
        console.error("ahpra recheck", j.file, e);
        return; // tried again next run
      }
      await sql`insert into app.doc_recheck (carer, doc, file, result) values (${j.carer}::uuid, 'ahpra', ${j.file}, ${result}) on conflict do nothing`;
      done.push(`${j.carer}: ${result}`);
    }));
  }
  console.log("ahpra recheck", done);
  return NextResponse.json({ ok: true, done, left: jobs.length === BATCH });
}
