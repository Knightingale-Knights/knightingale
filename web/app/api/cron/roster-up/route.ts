import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { bearerOk } from "@/lib/texts/auth";
import { isMelbourneHour } from "@/lib/cron/at";
import { addDays } from "@/lib/roster/rules";
import { isoDate } from "@/lib/invoicing/rules";
import { sendRosterUp } from "@/lib/texts/rosterUp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Sundays at 6pm Melbourne: every carer with a shift next week gets "Next week's roster is up and has been finalised".
// Vercel Cron runs on UTC, so it is scheduled at both 07:00 and 08:00 UTC and only the run at 6pm Melbourne goes ahead.
export async function GET(req: Request) {
  if (!bearerOk(req, env.cronSecret)) return NextResponse.json({ ok: false }, { status: 401 });
  const today = isoDate(new Date());
  const sunday = new Date(`${today}T00:00:00Z`).getUTCDay() === 0;
  if (!isMelbourneHour(18) || !sunday) return NextResponse.json({ ok: true, skipped: "not Sunday 6pm Melbourne" });
  const summary = await sendRosterUp(addDays(today, 1));
  return NextResponse.json({ ok: true, mode: env.smsMode, ...summary });
}
