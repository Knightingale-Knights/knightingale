// Residential shift autofill: pick a site, date, staff type and shift (AM / PM / Night) and the app chooses the
// rate from the day (weekday, Saturday, Sunday or Victorian public holiday) and fills in that site's usual
// start, end and hours, learnt from its recent shifts.

export type Slot = "AM" | "PM" | "NS" | "SAT" | "SUN" | "PH" | "SLEEPOVER";
export type ShiftClass = "AM" | "PM" | "NS";

/** The rate's slot from its name: "EN NS", "PCA P/H", "En-Is-PCA-AM", "RN JNR SAT", "SLEEPOVER". */
export function slotOf(name: string): Slot | null {
  const n = name.toUpperCase().replace("P/H", "PH");
  if (n.includes("SLEEPOVER")) return "SLEEPOVER";
  const last = n.trim().split(/[\s-]+/).pop() ?? "";
  return (["AM", "PM", "NS", "SAT", "SUN", "PH"] as const).find((s) => s === last) ?? null;
}

/** Role for a rate's track. */
export const ROLE_OF_TRACK: Record<string, string> = {
  "Aged care PCA": "pca", EN: "en", "EN as PCA": "pca", "Junior RN": "rn", Sleepover: "pca",
};

/** Victorian public holidays (business.vic.gov.au). Grand Final Friday 2027 isn't set yet: add it when announced. */
export const PUBLIC_HOLIDAYS = new Set([
  "2026-01-01", "2026-01-26", "2026-03-09", "2026-04-03", "2026-04-04", "2026-04-05", "2026-04-06", "2026-04-25",
  "2026-06-08", "2026-09-25", "2026-11-03", "2026-12-25", "2026-12-26", "2026-12-28",
  "2027-01-01", "2027-01-26", "2027-03-08", "2027-03-26", "2027-03-27", "2027-03-28", "2027-03-29", "2027-04-25",
  "2027-06-14", "2027-11-02", "2027-12-25", "2027-12-26", "2027-12-27", "2027-12-28",
]);

/** Which rate slot a date and shift take: a public holiday, Saturday or Sunday wins over AM / PM / Night. */
export function slotFor(day: string, cls: ShiftClass): Slot {
  if (PUBLIC_HOLIDAYS.has(day)) return "PH";
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return dow === 6 ? "SAT" : dow === 0 ? "SUN" : cls;
}

/** AM starts 5am to before noon, PM noon to before 8pm, anything else is a night shift. */
export function classOf(start: number): ShiftClass {
  const h = Math.floor(start / 100) % 24;
  return h >= 5 && h < 12 ? "AM" : h >= 12 && h < 20 ? "PM" : "NS";
}

export type Usual = { start: number; end: number; hours: number | null };
/** location id -> track -> AM / PM / NS -> the most common times there over the last 6 months. */
export type UsualTimes = Record<string, Record<string, Partial<Record<ShiftClass, Usual>>>>;

