// Site surveys: start them, take the site's replies (forwarded by Klarra), close stale ones, email Paul the results.
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { sendPlainEmail } from "@/lib/postmark";
import { normalizePhone, phoneVariants } from "@/lib/texts/rules";
import { sendSms, type Sender } from "@/lib/texts/sms";
import { onReply, opener, type Field } from "./rules";

const MIN = 60_000;

// Same shift end time as the carer texts (an end at or before the start is the next day).
const endAt = `((s.date at time zone 'Australia/Melbourne') + make_interval(days => case when s.end_time <= s.start_time % 2400 then 1 else 0 end, hours => (s.end_time / 100)::int, mins => (s.end_time % 100)::int)) at time zone 'Australia/Melbourne'`;

type Line = { who: "klarra" | "site"; body: string; at: string };
export type Survey = {
  id: string; shift: string; location: string; carer: string | null; ends_at: Date; phone: string; test: boolean; first_ever: boolean;
  status: string; step: number; retries: number; transcript: Line[]; created_at: Date; last_at: Date; finished_at: Date | null;
  practice_score: number | null; practice_comment: string | null; rapport_score: number | null; rapport_comment: string | null;
  team_score: number | null; team_comment: string | null; would_return: boolean | null; would_return_text: string | null;
};

const line = (who: Line["who"], body: string): Line => ({ who, body, at: new Date().toISOString() });

/** Off unless SITE_SURVEYS is "live" (texts the site) or "test" (texts SITE_SURVEY_TEST_PHONE only). */
export function surveyMode(): "off" | "live" | "test" {
  if (env.siteSurveys === "live") return "live";
  if (env.siteSurveys === "test" && normalizePhone(env.siteSurveyTestPhone)) return "test";
  return "off";
}

/** Starts surveys for residential shifts ending in 30 to 60 minutes. One carer per site per end time. */
export async function startSurveys(now = new Date(), send: Sender = sendSms) {
  const out = { started: 0, failed: 0, busy: 0 };
  const mode = surveyMode();
  if (mode === "off") return out;
  const test = mode === "test";
  const testPhone = normalizePhone(env.siteSurveyTestPhone);
  // Test mode: at most one survey every 12 hours, so the test phone isn't flooded.
  if (test) {
    const [recent] = await sql`select 1 from app.site_surveys where test and created_at > ${new Date(now.getTime() - 12 * 60 * MIN)} limit 1`;
    if (recent) return out;
  }
  const due = await sql<{ shift: string; location: string; carer: string; ends_at: Date; site: string; phone: string; first_name: string | null; sex: string | null }[]>`
    select distinct on (s.location, e.ends_at) s.id as shift, s.location, s.carer, e.ends_at, l.name as site, l.survey_phone as phone, c.first_name, c.sex
      from app.shifts s
      cross join lateral (select ${sql.unsafe(endAt)} as ends_at) e
      join app.locations l on l.id = s.location
      join app.users c on c.id = s.carer
     where s.participant is null and s.location is not null and s.carer is not null
       and not coalesce(s.cancelled, false) and s.date is not null and s.start_time is not null and s.end_time is not null
       and nullif(trim(l.survey_phone), '') is not null
       and s.date >= ${new Date(now.getTime() - 2 * 24 * 60 * MIN)} and s.date <= ${new Date(now.getTime() + 24 * 60 * MIN)}
       and e.ends_at > ${new Date(now.getTime() + 30 * MIN)} and e.ends_at <= ${new Date(now.getTime() + 60 * MIN)}
       and not exists (select 1 from app.site_surveys x where x.location = s.location and x.ends_at = e.ends_at and x.test = ${test})
     order by s.location, e.ends_at, s.start_time, s.id`;
  for (const d of due) {
    const phone = test ? testPhone : normalizePhone(d.phone);
    if (!phone) continue;
    const [prior] = await sql`select 1 from app.site_surveys where location = ${d.location} and test = ${test} and status <> 'failed' limit 1`;
    const body = opener({ firstEver: !prior, site: d.site, carerFirst: d.first_name, sex: d.sex });
    // Claim first: the unique indexes stop a second survey for this site and end time, or a second open survey on this phone.
    let claim: { id: string } | undefined;
    try {
      [claim] = await sql<{ id: string }[]>`
        insert into app.site_surveys (shift, location, carer, ends_at, phone, test, first_ever, transcript)
        values (${d.shift}, ${d.location}, ${d.carer}, ${d.ends_at}, ${phone}, ${test}, ${!prior}, ${sql.json([line("klarra", body)])})
        on conflict do nothing returning id`;
    } catch { claim = undefined; }
    if (!claim) { out.busy++; continue; } // phone already has an open survey: this site's carer isn't surveyed this time
    try {
      await send(phone, body);
      out.started++;
    } catch (e) {
      await sql`update app.site_surveys set status = 'failed', error = ${String((e as Error).message ?? e)}, finished_at = now() where id = ${claim.id}`;
      out.failed++;
    }
    if (test) break;
  }
  return out;
}

const COMMENT = new Set<Field | "would_return_text">(["practice_comment", "rapport_comment", "team_comment"]);

/** A text from a number Klarra received. handled=false means there is no survey waiting on this number, or it isn't an answer. */
export async function surveyReply(rawPhone: string, text: string, send: Sender = sendSms): Promise<{ handled: boolean }> {
  const variants = phoneVariants(rawPhone);
  if (!variants.length || !text.trim()) return { handled: false };
  return sql.begin(async (tx) => {
    const [s] = await tx<(Survey & { carer_first: string | null })[]>`
      select x.*, c.first_name as carer_first from app.site_surveys x left join app.users c on c.id = x.carer
       where x.status = 'open' and x.phone in ${tx(variants)} for update of x`;
    if (!s) return { handled: false };
    const o = onReply({ step: s.step, retries: s.retries, carerFirst: s.carer_first }, text);
    if (!o.handled) return { handled: false };
    const set: Record<string, unknown> = { ...(o.set ?? {}) };
    for (const k of Object.keys(set)) {
      const prev = (s as unknown as Record<string, unknown>)[k];
      if (COMMENT.has(k as Field) && prev) set[k] = `${prev}; ${set[k]}`;
    }
    const transcript = [...s.transcript, line("site", text.trim()), ...(o.send ? [line("klarra", o.send)] : [])];
    const status = o.status ?? "open";
    const fields = { ...set, step: o.step ?? s.step, retries: o.retries ?? s.retries, status, last_at: new Date(), finished_at: status === "open" ? null : new Date() };
    await tx`update app.site_surveys set ${tx(fields as unknown as Record<string, never>)}, transcript = ${tx.json(transcript)} where id = ${s.id}`;
    if (o.send) {
      try { await send(s.phone, o.send); } catch (e) { await tx`update app.site_surveys set error = ${String((e as Error).message ?? e)} where id = ${s.id}`; }
    }
    return { handled: true };
  });
}

/** Surveys with no reply for 3 hours close. */
export async function expireSurveys(now = new Date()) {
  const rows = await sql`update app.site_surveys set status = 'expired', finished_at = now()
    where status = 'open' and last_at < ${new Date(now.getTime() - 3 * 60 * MIN)} returning id`;
  return rows.length;
}

const fmt = (d: Date) =>
  new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(d);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const STATUS: Record<string, string> = { done: "Completed", declined: "Declined", expired: "No reply for 3 hours (closed)", failed: "Text failed" };

export function surveyEmail(s: Survey & { carer_name: string | null; site: string }) {
  const sc = (n: number | null) => (n == null ? "-" : `${n}/5`);
  const ret = s.would_return == null ? (s.would_return_text ?? "-") : s.would_return ? "Yes" : "No";
  const rows: [string, string][] = [
    ["Quality of practice", sc(s.practice_score)], ["Rapport with residents", sc(s.rapport_score)],
    ["Support to the team", sc(s.team_score)], ["Would have them back", ret],
  ];
  const scores = [s.practice_score, s.rapport_score, s.team_score].filter((n): n is number => n != null);
  const avg = scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : null;
  const who = s.carer_name ?? "Carer";
  const subject = `${s.test ? "[TEST] " : ""}Site survey: ${who} at ${s.site}${avg ? ` (${avg}/5)` : ""}`;
  const head = `${who} at ${s.site}, shift ending ${fmt(new Date(s.ends_at))}. Status: ${STATUS[s.status] ?? s.status}.`;
  const text = [
    head, "", ...rows.map(([k, v]) => `${k}: ${v}`), avg ? `Average score: ${avg}/5` : "", "", "Full conversation:",
    ...s.transcript.map((l) => `${l.who === "klarra" ? "Klarra" : s.site} (${fmt(new Date(l.at))}): ${l.body}`),
  ].join("\n");
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;color:#1a1a1a;max-width:620px">
<p>${esc(head)}</p>
<table style="border-collapse:collapse;margin:12px 0">${rows.map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#555">${esc(k)}</td><td style="padding:4px 0;font-weight:600">${esc(v)}</td></tr>`).join("")}
${avg ? `<tr><td style="padding:4px 16px 4px 0;color:#555">Average score</td><td style="padding:4px 0;font-weight:600">${avg}/5</td></tr>` : ""}</table>
<p style="margin-top:20px;font-weight:600">Full conversation</p>
${s.transcript.map((l) => `<p style="margin:6px 0"><span style="color:#777">${esc(l.who === "klarra" ? "Klarra" : s.site)}, ${esc(fmt(new Date(l.at)))}</span><br>${esc(l.body)}</p>`).join("\n")}
</div>`;
  return { subject, text, html };
}

/** Emails Paul every closed survey the site replied to at least once. */
export async function emailSurveys() {
  const list = await sql<(Survey & { carer_name: string | null; site: string })[]>`
    select x.*, nullif(trim(concat_ws(' ', c.first_name, c.last_name)), '') as carer_name, l.name as site
      from app.site_surveys x left join app.users c on c.id = x.carer join app.locations l on l.id = x.location
     where x.status in ('done','declined','expired') and x.emailed_at is null
       and exists (select 1 from jsonb_array_elements(x.transcript) t where t->>'who' = 'site')
     order by x.finished_at limit 20`;
  let sent = 0;
  for (const s of list) {
    const [claim] = await sql`update app.site_surveys set emailed_at = now() where id = ${s.id} and emailed_at is null returning id`;
    if (!claim) continue;
    const m = surveyEmail(s);
    try {
      await sendPlainEmail({ to: env.surveyEmailTo, subject: m.subject, text: m.text, html: m.html, attachments: [] });
      sent++;
    } catch (e) {
      await sql`update app.site_surveys set emailed_at = null, error = ${String((e as Error).message ?? e)} where id = ${s.id}`;
    }
  }
  return sent;
}

/** Every minute, from the texts cron. */
export async function runSurveys(now = new Date()) {
  if (surveyMode() === "off") return { mode: "off" };
  const started = await startSurveys(now);
  const expired = await expireSurveys(now);
  const emailed = await emailSurveys();
  return { mode: surveyMode(), ...started, expired, emailed };
}
