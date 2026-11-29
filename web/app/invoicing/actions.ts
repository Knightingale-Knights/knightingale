"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { sql } from "@/lib/db";
import { createInvoice, resendInvoice } from "@/lib/invoicing/create";
import { sendWintringhamCsv } from "@/lib/invoicing/wintringham";
import type { InvoiceKind } from "@/lib/invoicing/rules";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (params: Record<string, string>) => `/invoicing?${new URLSearchParams(params)}`;

export async function createInvoiceAction(form: FormData) {
  const staff = await requireStaff();
  const kind = str(form, "kind") as InvoiceKind;
  const target = str(form, "target");
  const through = str(form, "through");
  let dest: string;
  try {
    const r = await createInvoice({
      kind, target, through,
      invoiceNumber: str(form, "invoice_number"),
      invoiceDate: str(form, "invoice_date"),
      paymentTerms: str(form, "payment_terms"),
      sendTo: str(form, "send_to"),
      travelItemNo: str(form, "travel_item_no"),
      expectedShiftIds: form.getAll("shift_id").map(String),
      createdBy: staff.id,
    });
    dest = back({ tab: kind, done: r.invoiceId, ...(r.warnings.length ? { warn: r.warnings.join(" ") } : {}) });
  } catch (e) {
    dest = back({ tab: kind, target, through, error: String((e as Error).message ?? e) });
  }
  revalidatePath("/invoicing");
  redirect(dest);
}

export async function sendWintringhamAction(form: FormData) {
  await requireStaff();
  let dest: string;
  try {
    const r = await sendWintringhamCsv(str(form, "send_to"));
    dest = back({ tab: "wintringham", sent: String(r.rows) });
  } catch (e) {
    dest = back({ tab: "wintringham", error: String((e as Error).message ?? e) });
  }
  revalidatePath("/invoicing");
  redirect(dest);
}

export async function setInvoiceStateAction(form: FormData) {
  await requireStaff();
  const id = str(form, "id");
  const state = str(form, "state");
  if (!["issued", "paid", "void"].includes(state)) redirect(back({ tab: "sent", error: "Unknown status." }));
  if (state === "void") {
    // Voiding frees its shifts and travel so they can be invoiced again.
    await sql.begin(async (tx) => {
      const [inv] = await tx`update app.invoices set state = 'void' where id = ${id} and created_in_app returning id`;
      if (!inv) return;
      await tx`delete from app.invoice_shifts where invoice_id = ${id}`;
      await tx`delete from app.invoice_travel where invoice_id = ${id}`;
    });
  } else {
    await sql`update app.invoices set state = ${state}, paid_at = case when ${state} = 'paid' then now() end where id = ${id}`;
  }
  revalidatePath("/invoicing");
  redirect(back({ tab: "sent" }));
}

export async function signOutAction() {
  const { supabaseServer } = await import("@/lib/supabase/server");
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}

/** Emails a saved invoice again (for one whose first send failed, or a copy). */
export async function resendInvoiceAction(form: FormData) {
  await requireStaff();
  const id = str(form, "id");
  let dest: string;
  try {
    const r = await resendInvoice(id);
    dest = back({ tab: "sent", resent: r.to, ...(r.warnings.length ? { warn: r.warnings.join(" ") } : {}) });
  } catch (e) {
    dest = back({ tab: "sent", error: `Sending failed: ${String((e as Error).message ?? e)}` });
  }
  revalidatePath("/invoicing");
  redirect(dest);
}

/** Takes a line off the invoice preview for good: the shift or travel is marked as dealt with, so it is never billed. */
export async function removeInvoiceLineAction(form: FormData) {
  await requireStaff();
  const id = str(form, "id");
  const line = str(form, "line");
  const params = { tab: str(form, "kind"), target: str(form, "target"), through: str(form, "through") };
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect(back({ ...params, error: "That line couldn't be found." }));
  if (line === "travel") {
    await sql`update app.shift_logs set invoiced = true, updated_at = now() where id = ${id}
               and not exists (select 1 from app.invoice_travel x where x.shift_log_id = ${id})`;
  } else {
    await sql`update app.shifts set invoiced = true, needs_invoice = false, updated_at = now() where id = ${id}
               and not exists (select 1 from app.invoice_shifts x where x.shift_id = ${id})`;
  }
  revalidatePath("/invoicing");
  redirect(back({ ...params, msg: line === "travel" ? "Travel removed. It won't be invoiced." : "Shift removed. It won't be invoiced." }));
}
