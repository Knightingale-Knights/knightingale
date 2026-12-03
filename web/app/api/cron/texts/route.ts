import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { runTexts } from "@/lib/texts/data";
import { sendOutbox } from "@/lib/texts/rosterUp";
import { bearerOk } from "@/lib/texts/auth";
import { runSurveys } from "@/lib/surveys/data";

export const dynamic = "force-dynamic";

// Vercel Cron calls this every minute with "Authorization: Bearer $CRON_SECRET".
export async function GET(req: Request) {
  if (!bearerOk(req, env.cronSecret)) return NextResponse.json({ ok: false }, { status: 401 });
  const summary = await runTexts();
  const outbox = await sendOutbox();
  const surveys = await runSurveys().catch((e) => ({ error: String((e as Error).message ?? e) }));
  return NextResponse.json({ ok: true, mode: env.smsMode, ...summary, outbox, surveys });
}
