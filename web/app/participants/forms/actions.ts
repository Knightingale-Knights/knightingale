"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { isFormKey, saveFormPopup, setFormRequest, setFormRequestAll } from "@/lib/participants/forms";

export async function toggleRequestAction(f: FormData) {
  const staff = await requireStaff();
  const form = String(f.get("form") ?? "");
  const participant = String(f.get("participant") ?? "");
  if (isFormKey(form) && /^[0-9a-f-]{36}$/i.test(participant)) await setFormRequest(participant, form, f.get("on") === "1", staff.id);
  revalidatePath("/participants/forms");
}

export async function requestAllAction(f: FormData) {
  const staff = await requireStaff();
  const form = String(f.get("form") ?? "");
  if (isFormKey(form)) await setFormRequestAll(form, f.get("on") === "1", staff.id);
  revalidatePath("/participants/forms");
}

export async function savePopupAction(f: FormData) {
  const staff = await requireStaff();
  const form = String(f.get("form") ?? "");
  const message = String(f.get("message") ?? "").trim();
  if (isFormKey(form) && message) await saveFormPopup(form, message, staff.id);
  revalidatePath("/participants/forms");
  redirect(`/participants/forms?msg=${encodeURIComponent("Popup message saved.")}#popup-${form}`);
}
