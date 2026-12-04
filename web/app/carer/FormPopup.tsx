"use client";
import { useState } from "react";

/**
 * A requested participant form: the carer reads it and taps OK (recorded, so it doesn't show again on that shift).
 * Several shifts today show one after another. In preview (admin), OK just closes.
 */
export function FormPopup({ items, action, onClose }: {
  items: { shift: string; title?: string; text: string }[];
  action?: (f: FormData) => Promise<void>;
  onClose?: () => void;
}) {
  const [i, setI] = useState(0);
  const item = items[i];
  if (!item) return null;
  const next = () => { setI(i + 1); if (i + 1 >= items.length) onClose?.(); };
  return (
    <div className="nag-backdrop notice-back" role="dialog" aria-modal="true" aria-labelledby="form-popup-h">
      <div className="nag">
        <h2 id="form-popup-h">{item.title ?? "Forms needed"}</h2>
        <p className="notice-body">{item.text}</p>
        {action ? (
          <form action={action} onSubmit={next} className="nag-actions">
            <input type="hidden" name="shift" value={item.shift} />
            <button className="big">OK</button>
          </form>
        ) : (
          <div className="nag-actions"><button type="button" className="big" onClick={next}>OK</button></div>
        )}
      </div>
    </div>
  );
}
