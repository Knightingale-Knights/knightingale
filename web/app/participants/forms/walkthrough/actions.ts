"use server";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";

/** Walkthrough "Save": nothing is saved, it just moves to the next step. */
export async function walkthroughSaveAction(f: FormData) {
  await requireStaff();
  const next = String(f.get("next") ?? "");
  redirect(next.startsWith("/participants/forms/walkthrough?") ? next : "/participants/forms");
}
