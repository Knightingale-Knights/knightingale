import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { bearerOk } from "@/lib/texts/auth";
import { surveyReply } from "@/lib/surveys/data";

export const dynamic = "force-dynamic";

// Klarra forwards every inbound text here first: { phone, text }.
// handled=true: it was an answer to an open site survey and this app has already texted the reply, so Klarra does nothing more.
// handled=false: carry on with Klarra's usual handling.
export async function POST(req: Request) {
  if (!bearerOk(req, env.klarraSecret)) return NextResponse.json({ ok: false, error: "Unauthorised" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { phone?: string; text?: string };
  try {
    return NextResponse.json({ ok: true, ...(await surveyReply(String(body.phone ?? ""), String(body.text ?? ""))) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("survey reply failed", e);
    return NextResponse.json({ ok: false, handled: false, error: String((e as Error).message ?? e) });
  }
}
