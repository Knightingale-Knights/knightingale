"use client";
import { useEffect, useRef, useState } from "react";
import { ROLE_OF_TRACK, slotFor, slotOf, type ShiftClass, type Usual, type UsualTimes } from "@/lib/roster/autofill";

type Price = { id: string; name: string; track?: string | null };
const STAFF: [string, string][] = [["Aged care PCA", "PCA"], ["EN", "EN"], ["EN as PCA", "EN as PCA"], ["Junior RN", "RN"], ["Sleepover", "Sleepover"]];
const SHIFTS: [ShiftClass, string][] = [["AM", "AM"], ["PM", "PM"], ["NS", "Night"]];
const clock = (c: number) => `${String(Math.floor(c / 100) % 24).padStart(2, "0")}:${String(c % 100).padStart(2, "0")}`;

/** Residential create form: pick staff and shift, and the rate, role, start, end and hours fill in from the site and day. */
export function ResAutofill({ prices, usual }: { prices: Price[]; usual: UsualTimes }) {
  const box = useRef<HTMLDivElement>(null);
  const [staff, setStaff] = useState("");
  const [cls, setCls] = useState<ShiftClass | "">("");
  const [note, setNote] = useState("");
  const last = useRef("");

  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form) return;
    const el = (n: string) => form.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | null;
    const fill = () => {
      const loc = el("location")?.value ?? "";
      const day = el("day")?.value ?? "";
      const key = [loc, day, staff, cls].join("|");
      if (key === last.current) return;
      last.current = key;
      if (!staff || (!cls && staff !== "Sleepover") || !day) return setNote("");
      const sleep = staff === "Sleepover";
      const slot = sleep ? "SLEEPOVER" : slotFor(day, cls as ShiftClass);
      const rate = prices.find((p) => p.track === staff && slotOf(p.name) === slot);
      const msgs: string[] = [];
      const set = (n: string, v: string) => {
        const e = el(n);
        if (!e || e.value === v) return;
        e.value = v;
        e.classList.remove("autofilled");
        void e.offsetWidth; // restart the flash
        e.classList.add("autofilled");
      };
      if (rate) set("price_item", rate.id); else msgs.push(`No ${slot} rate for ${staff}, pick one.`);
      set("role", ROLE_OF_TRACK[staff] ?? "en");
      const site = usual[loc] ?? {};
      let u: Usual | undefined;
      if (sleep) u = Object.values(site.Sleepover ?? {})[0];
      else u = site[staff]?.[cls as ShiftClass] ?? Object.values(site).map((t) => t[cls as ShiftClass]).find(Boolean);
      if (u) { set("start", clock(u.start)); set("end", clock(u.end)); set("hours", u.hours != null ? String(u.hours) : ""); }
      else if (loc) msgs.push("No usual times for this site yet, enter them.");
      setNote(msgs.join(" "));
    };
    fill();
    form.addEventListener("change", fill);
    form.addEventListener("input", fill);
    form.addEventListener("pick", fill); // the site picker
    return () => { ["change", "input", "pick"].forEach((t) => form.removeEventListener(t, fill)); };
  }, [staff, cls, prices, usual]);

  return (
    <div ref={box} className="stack">
      <div className="pair">
        <label>Staff
          <select value={staff} onChange={(e) => setStaff(e.target.value)}>
            <option value="">Choose…</option>
            {STAFF.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Shift
          <select value={cls} onChange={(e) => setCls(e.target.value as ShiftClass)} disabled={staff === "Sleepover"}>
            <option value="">Choose…</option>
            {SHIFTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      {note && <p className="hint">{note}</p>}
    </div>
  );
}
