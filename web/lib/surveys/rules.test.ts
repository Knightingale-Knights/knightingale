import { describe, expect, it } from "vitest";
import { onReply, opener, pronoun, question, score, yesNo } from "./rules";

describe("site survey wording", () => {
  it("long opener the first time, short after", () => {
    const long = opener({ firstEver: true, site: "Port Melbourne", carerFirst: "Kelly Smith", sex: "female" });
    expect(long).toContain("Dear Port Melbourne team, this is Klarra");
    expect(long).toContain("how she performed");
    const short = opener({ firstEver: false, site: "Port Melbourne", carerFirst: "Kelly", sex: null });
    expect(short).toBe("Hi Port Melbourne team, it's Klarra. May I ask 7 quick questions about how Kelly went today? Y/N?");
    expect(short.length).toBeLessThanOrEqual(160);
  });
  it("uses the name when sex isn't recorded", () => expect(pronoun(null, "Sam")).toBe("Sam"));
  it("all texts are plain ASCII", () => {
    for (let n = 1; n <= 7; n++) expect(question(n, "Kelly").text).toMatch(/^[\x20-\x7e]*$/);
    expect(opener({ firstEver: true, site: "X", carerFirst: "K", sex: "male" })).toMatch(/^[\x20-\x7e]*$/);
  });
});

describe("parsing", () => {
  it("yes/no", () => {
    expect(yesNo("Y")).toBe(true);
    expect(yesNo("yes sure")).toBe(true);
    expect(yesNo("No thanks")).toBe(false);
    expect(yesNo("maybe later")).toBeNull();
  });
  it("scores", () => {
    expect(score("4")).toBe(4);
    expect(score("4/5")).toBe(4);
    expect(score("I'd say 5 out of 5")).toBe(5);
    expect(score("four")).toBe(4);
    expect(score("10")).toBeNull();
    expect(score("great")).toBeNull();
  });
});

describe("conversation", () => {
  const st = (step: number, retries = 0) => ({ step, retries, carerFirst: "Kelly" });
  it("Y starts question 1, N declines", () => {
    expect(onReply(st(0), "Y")).toMatchObject({ handled: true, step: 1, send: question(1, "Kelly").text });
    expect(onReply(st(0), "n")).toMatchObject({ handled: true, status: "declined" });
  });
  it("a long unrelated text before the Y/N is left for Klarra", () => {
    expect(onReply(st(0), "Can we get an EN for tomorrow D7 shift please").handled).toBe(false);
    expect(onReply(st(0), "who?")).toMatchObject({ handled: true, retries: 1 });
    expect(onReply(st(0, 1), "who?").handled).toBe(false);
  });
  it("score steps re-ask once, then keep the text", () => {
    expect(onReply(st(1), "5")).toMatchObject({ set: { practice_score: 5 }, step: 2 });
    expect(onReply(st(1), "excellent")).toMatchObject({ retries: 1, send: "Sorry, please reply with a number from 1 to 5." });
    expect(onReply(st(1, 1), "excellent")).toMatchObject({ set: { practice_comment: "excellent" }, step: 2 });
  });
  it("comments and the last question finish the survey", () => {
    expect(onReply(st(2), "Lovely with residents")).toMatchObject({ set: { practice_comment: "Lovely with residents" }, step: 3 });
    expect(onReply(st(7), "Yes please")).toMatchObject({ set: { would_return: true }, status: "done" });
    expect(onReply(st(7), "only on weekdays")).toMatchObject({ set: { would_return: null, would_return_text: "only on weekdays" }, status: "done" });
  });
});
