import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { bearerOk } from "@/lib/texts/auth";
import { lastMonth, queueMonth, sendBatch, sendCarerBatch } from "@/lib/participants/monthlySummary";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Every 5 minutes. On the 1st, from 6:55am Melbourne, coordinators and carers are sent last month's support summary
// for each participant, a few per run until all are done. Any other run only catches up carers who haven't had a
// summary that their coordinator already got (does nothing when there are none).
export async function GET(req: Request) {
  if (!bearerOk(req, env.cronSecret)) return NextResponse.json({ ok: false }, { status: 401 });
  if (!env.automationsLive) return NextResponse.json({ ok: true, sent: false, mode: "dry" });
  const catchup = await sendCarerBatch();
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23",
  }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const forced = new URL(req.url).searchParams.has("now");
  if (!forced && (Number(parts.day) !== 1 || minutes < 6 * 60 + 55)) return NextResponse.json({ ok: true, catchup, skipped: "not the 1st after 6:55am" });
  const month = lastMonth();
  await queueMonth(month);
  const r = await sendBatch(month);
  return NextResponse.json({ ok: true, month, catchup, ...r });
}
