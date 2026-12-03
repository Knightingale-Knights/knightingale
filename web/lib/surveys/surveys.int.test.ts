// Site surveys against a scratch database. Runs only when TEST_DATABASE_URL is set.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("site surveys (scratch database)", () => {
  let d: typeof import("./data");
  let sql: typeof import("@/lib/db").sql;
  const sent: { to: string; body: string }[] = [];
  const send = vi.fn(async (to: string, body: string) => { sent.push({ to, body }); return { dryRun: false, sid: "SM" + sent.length }; });
  let loc: string;
  const site = "+61413874706";
  // A shift today 07:00 to 15:00 Melbourne; "now" is 14:15 Melbourne on that day.
  const day = "2026-12-03";
  const now = new Date("2026-12-03T03:15:00Z"); // 14:15 AEDT

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.SITE_SURVEYS = "live";
    delete process.env.SITE_SURVEY_TEST_PHONE;
    ({ sql } = await import("@/lib/db"));
    d = await import("./data");
    await sql`delete from app.site_surveys`;
    [{ id: loc }] = await sql<{ id: string }[]>`insert into app.locations (name, survey_phone) values ('Test Lodge', ${site}) returning id`;
    const carers = await sql<{ id: string }[]>`insert into app.users (first_name, last_name, sex) values ('Kelly', 'Smith', 'female'), ('Sam', 'Jones', null) returning id`;
    const date = new Date(`${day}T00:00:00+11:00`);
    for (const c of carers) await sql`insert into app.shifts (date, start_time, end_time, location, carer) values (${date}, 700, 1500, ${loc}, ${c.id})`;
  });
  afterAll(async () => { await sql?.end(); });

  it("starts one survey per site and end time, with the long opener the first time", async () => {
    expect(await d.startSurveys(new Date(now.getTime() - 20 * 60_000), send)).toMatchObject({ started: 0 }); // 75 min before end: too early
    expect(await d.startSurveys(now, send)).toMatchObject({ started: 1 });
    expect(await d.startSurveys(now, send)).toMatchObject({ started: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(site);
    expect(sent[0].body).toContain("Dear Test Lodge team, this is Klarra");
  });

  it("runs the 7 questions and emails nothing until closed", async () => {
    expect(await d.surveyReply("0400000000", "Y", send)).toEqual({ handled: false }); // another number
    expect(await d.surveyReply("0413 874 706", "Can we get an EN tomorrow for the D7 shift", send)).toEqual({ handled: false });
    for (const a of ["yes", "4", "Very thorough", "great", "5", "Residents loved her", "3", "n/a", "Yes"]) {
      expect(await d.surveyReply("0413874706", a, send)).toEqual({ handled: true });
    }
    const [s] = await sql`select * from app.site_surveys`;
    expect(s).toMatchObject({ status: "done", practice_score: 4, practice_comment: "Very thorough", rapport_comment: "Residents loved her",
      rapport_score: 5, team_score: 3, team_comment: "n/a", would_return: true });
    expect(sent.at(-1)!.body).toContain("Thank you");
    expect(await d.surveyReply("0413874706", "thanks", send)).toEqual({ handled: false }); // closed
    const m = d.surveyEmail({ ...s, carer_name: "Kelly Smith", site: "Test Lodge" } as never);
    expect(m.subject).toBe("Site survey: Kelly Smith at Test Lodge (4.0/5)");
    expect(m.text).toContain("Full conversation:");
  });

  it("the next survey at that site uses the short opener, and stale ones expire", async () => {
    const date = new Date(`${day}T00:00:00+11:00`);
    const [c] = await sql<{ id: string }[]>`insert into app.users (first_name) values ('Alex') returning id`;
    await sql`insert into app.shifts (date, start_time, end_time, location, carer) values (${date}, 1500, 2300, ${loc}, ${c.id})`;
    const later = new Date("2026-12-03T11:15:00Z"); // 22:15
    expect(await d.startSurveys(later, send)).toMatchObject({ started: 1 });
    expect(sent.at(-1)!.body).toBe("Hi Test Lodge team, it's Klarra. May I ask 7 quick questions about how Alex went today? Y/N?");
    expect(await d.expireSurveys(new Date(Date.now() + 4 * 3600_000))).toBe(1);
  });
});
