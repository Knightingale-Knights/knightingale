"use client";
import { useState } from "react";
import { FormPopup } from "@/app/carer/FormPopup";

const fill = (m: string, form: string) =>
  m.replace(/\{\{\s*(carer|participant|her|form)\s*\}\}/gi, (_, k: string) =>
    ({ carer: "Sarah", participant: "Jane", her: "her", form } as Record<string, string>)[k.toLowerCase()]);

/** One form's popup message, with a preview of exactly what a carer sees (sample names Sarah and Jane). */
export function PopupEditor({ form, title, long, message, action }: {
  form: string; title: string; long: string; message: string; action: (f: FormData) => Promise<void>;
}) {
  const [text, setText] = useState(message);
  const [preview, setPreview] = useState(false);
  return (
    <form id={`popup-${form}`} action={action} className="form-section popup-edit">
      <input type="hidden" name="form" value={form} />
      <label className="wide">{title}
        <textarea name="message" rows={3} value={text} onChange={(e) => setText(e.target.value)} required />
      </label>
      <div className="row-btns">
        <button className="secondary">Save</button>
        <button type="button" className="secondary" onClick={() => setPreview(true)}>Preview</button>
        <a className="button secondary" href={`/participants/forms/walkthrough?form=${form}`}>Walk through as a carer</a>
      </div>
      {preview && <FormPopup items={[{ shift: "preview", title: `${long} needed`, text: fill(text, long) }]} onClose={() => setPreview(false)} />}
    </form>
  );
}
