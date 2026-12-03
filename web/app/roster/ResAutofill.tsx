"use client";
import { useEffect, useRef, useState } from "react";
import { ROLE_OF_TRACK, slotFor, slotOf, type ShiftClass, type Usual, type UsualTimes } from "@/lib/roster/autofill";

type Price = { id: string; name: string; track?: string | null };
const STAFF: [string, string][] = [["Aged care PCA", "PCA"], ["EN", "EN"], ["EN as PCA", "EN as PCA"], ["Junior RN", "RN"], ["Sleepover", "Sleepover"]];
const SHIFTS: [ShiftClass, string][] = [["AM", "AM"], ["PM", "PM"], ["NS", "Night"]];
const clock = (c: number) => `${String(Math.floor(c / 100) % 24).padStart(2, "0")}:${String(c % 100).padStart(2, "0")}`;

/** Residential create form autofill. Pick staff + shift (rate comes from the day), or pick a rate yourself:
 *  either way the role, start, end and hours fill in from that site's usual times. */
export function ResAutofill({ prices, usual }: { prices: Price[]; usual: UsualTimes }) {
  const box = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form) return;
    const el = (n: string) => form.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | null;
    const val = (n: string) => el(n)?.value ?? "";
    const set = (n: string, v: string) => {
      const e = el(n);
      if (!e || e.value === v) return;
      e.value = v;
      e.classList.remove("autofilled");
      void e.offsetWidth; // restart the flash
      e.classList.add("autofilled");
    };

    const run = (ev?: Event) => {
      const name = (ev?.target as HTMLInputElement | null)?.name ?? "";
      if (["start", "end", "hours", "role", "notes", "carer", "supervisor"].includes(name)) return; // hand edits stay
      const msgs: string[] = [];
      const day = val("day");

      if (name === "price_item") {
        // A rate picked by hand: set Staff and Shift from it, keep the rate.
        const p = prices.find((x) => x.id === val("price_item"));
        if (p?.track) set("af_staff", p.track);
        const s = p ? slotOf(p.name) : null;
        if (s === "AM" || s === "PM" || s === "NS") set("af_shift", s);
      } else {
        const staff = val("af_staff"), cls = val("af_shift") as ShiftClass | "";
        if (staff && day && (cls || staff === "Sleepover")) {
          const slot = staff === "Sleepover" ? "SLEEPOVER" : slotFor(day, cls as ShiftClass);
          const rate = prices.find((p) => p.track === staff && slotOf(p.name) === slot);
          if (rate) set("price_item", rate.id); else msgs.push(`No ${slot} rate for ${staff}, pick one.`);
        }
      }

      const staff = val("af_staff"), cls = val("af_shift") as ShiftClass | "", loc = val("location");
      if (staff) set("role", ROLE_OF_TRACK[staff] ?? "en");
      if (staff && loc && (cls || staff === "Sleepover")) {
        const site = usual[loc] ?? {};
        const u: Usual | undefined = staff === "Sleepover"
          ? Object.values(site.Sleepover ?? {})[0]
          : site[staff]?.[cls as ShiftClass] ?? Object.values(site).map((t) => t[cls as ShiftClass]).find(Boolean);
        if (u) { set("start", clock(u.start)); set("end", clock(u.end)); set("hours", u.hours != null ? String(u.hours) : ""); }
        else msgs.push("No usual times for this site yet, enter them.");
      }
      setNote(msgs.join(" "));
    };

    const events = ["change", "pick"]; // "pick" comes from the site picker
    events.forEach((t) => form.addEventListener(t, run));
    return () => events.forEach((t) => form.removeEventListener(t, run));
  }, [prices, usual]);

  return (
    <div ref={box} className="stack">
      <div className="pair">
        <label>Staff
          <select name="af_staff" defaultValue="">
            <option value="">Choose…</option>
            {STAFF.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Shift
          <select name="af_shift" defaultValue="">
            <option value="">Choose…</option>
            {SHIFTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      {note && <p className="hint">{note}</p>}
    </div>
  );
}
