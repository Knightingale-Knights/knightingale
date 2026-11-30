import { describe, expect, it } from "vitest";
import { checkEvent } from "./events";
import { repeatDates } from "./rules";

const base = { participant: "p", details: "Physio", day: "2026-11-20", time: "13:30", where: "", repeatUntil: null };

describe("checkEvent", () => {
  it("stores the time like Bubble does", () => {
    expect(checkEvent(base)).toBe("1330");
    expect(checkEvent({ ...base, time: "9:05" })).toBe("0905");
  });
  it("rejects missing or bad fields", () => {
    expect(() => checkEvent({ ...base, participant: "" })).toThrow();
    expect(() => checkEvent({ ...base, time: "1pm" })).toThrow();
    expect(() => checkEvent({ ...base, repeatUntil: "2026-11-01" })).toThrow();
  });
});

describe("repeatDates", () => {
  it("repeats weekly, fortnightly and monthly up to the end date", () => {
    expect(repeatDates("2026-12-02", null, "2027-01-01")).toEqual(["2026-12-02"]);
    expect(repeatDates("2026-12-02", "weekly", "2026-12-16")).toEqual(["2026-12-02", "2026-12-09", "2026-12-16"]);
    expect(repeatDates("2026-12-09", "fortnightly", "2027-01-06")).toEqual(["2026-12-09", "2026-12-23", "2027-01-06"]);
    expect(repeatDates("2027-01-31", "monthly", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });
});
