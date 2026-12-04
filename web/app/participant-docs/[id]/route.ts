import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { documentFor } from "@/lib/participants/extra";
import { copied, fromStorage, isBubbleFile } from "@/lib/files";

export const dynamic = "force-dynamic";

// A participant document: staff see any; carers only for participants they work with; coordinators only their own.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  const { id } = await params;
  const d = me ? await documentFor(id, me) : null;
  if (!d) return new Response("Not found", { status: 404 });
  const name = (d.file_name ?? d.name ?? "document").replace(/["\r\n]/g, "");
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": `inline; filename="${name}"` };
  if (d.path) {
    const res = await fromStorage(d.path);
    if (!res) return new Response("Not found", { status: 404 });
    return new Response(res.body, { headers: { ...headers, "Content-Type": d.mime ?? "application/octet-stream" } });
  }
  if (d.doc && isBubbleFile(d.doc)) {
    const url = d.doc.startsWith("//") ? `https:${d.doc}` : d.doc;
    const c = await copied(url);
    const res = c ? await fromStorage(c.path) : null;
    if (!res) return NextResponse.redirect(url); // not copied yet: Bubble still has it
    return new Response(res.body, { headers: { ...headers, "Content-Type": c!.mime ?? "application/octet-stream" } });
  }
  return new Response("Not found", { status: 404 });
}
