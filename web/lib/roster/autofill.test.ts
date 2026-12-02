import { describe, expect, it } from "vitest";
import { classOf, slotFor, slotOf } from "./autofill";

describe("residential autofill", () => {
  it("reads rate slots", () => {
    expect(slotOf("PCA P/H")).toBe("PH");
    expect(slotOf("En-Is-PCA-AM")).toBe("AM");
    expect(slotOf("JNR RN NS")).toBe("NS");
    expect(slotOf("RN JNR SAT")).toBe("SAT");
    expect(slotOf("SLEEPOVER")).toBe("SLEEPOVER");
  });
  it("picks the slot from the day", () => {
    expect(slotFor("2026-12-07", "PM")).toBe("PM"); // Monday
    expect(slotFor("2026-12-05", "AM")).toBe("SAT");
    expect(slotFor("2026-12-06", "NS")).toBe("SUN");
    expect(slotFor("2026-12-25", "AM")).toBe("PH");
  });
  it("classes shifts by start", () => {
    expect(classOf(700)).toBe("AM");
    expect(classOf(1430)).toBe("PM");
    expect(classOf(2215)).toBe("NS");
  });
});
