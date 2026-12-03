// Site survey wording and reply handling. Plain ASCII (straight apostrophes, no dashes beyond "-") to keep GSM-7 encoding.

export type Field =
  | "practice_score" | "practice_comment" | "rapport_score" | "rapport_comment" | "team_score" | "team_comment" | "would_return";

const word = (s: string | null | undefined) => String(s ?? "").trim().split(/\s+/)[0] ?? "";

/** "she", "he", or the carer's first name when their sex isn't recorded. */
export function pronoun(sex: string | null | undefined, name: string) {
  const s = String(sex ?? "").trim().toLowerCase();
  if (s === "female" || s === "f") return "she";
  if (s === "male" || s === "m") return "he";
  return name;
}

export function opener(o: { firstEver: boolean; site: string; carerFirst: string | null; sex: string | null }) {
  const name = word(o.carerFirst) || "your Knightingale carer";
  if (!o.firstEver) return `Hi ${o.site} team, it's Klarra. May I ask 7 quick questions about how ${name} went today? Y/N?`;
  return (
    `Dear ${o.site} team, this is Klarra from Knightingale. I'm an AI agent that Paul built. ` +
    `We work hand in hand in the day to day running of Knightingale. Today you had ${name} supporting you, your team ` +
    `and your residents and I was wondering how ${pronoun(o.sex, name)} performed. Do you mind if I ask you a few questions ` +
    `to gauge the quality of their practice and whether you'd have them back please? Y/N?`
  );
}

/** Question n (1 to 7), and the field its answer goes in. */
export function question(n: number, carerFirst: string | null): { text: string; field: Field } {
  const name = word(carerFirst) || "the carer";
  const scale = "On a scale of 1 - 5, 1 being the worst score and 5 being the best";
  switch (n) {
    case 1: return { field: "practice_score", text: `1/7: ${scale} score, how is the quality of ${name}'s practice?` };
    case 2: return { field: "practice_comment", text: `2/7: Do you have any comments you'd like to add regarding the quality of ${name}'s practice?` };
    case 3: return { field: "rapport_score", text: `3/7: ${scale}, how did ${name} get along with the residents?` };
    case 4: return { field: "rapport_comment", text: `4/7: Do you have any comments you'd like to add regarding ${name}'s rapport with the residents?` };
    case 5: return { field: "team_score", text: `5/7: ${scale}, how well did ${name} support you and your team?` };
    case 6: return { field: "team_comment", text: `6/7: Do you have any comments you'd like to add regarding how well ${name} supported your team?` };
    case 7: return { field: "would_return", text: `7/7: Would you like it if ${name} returned to your residence to work in future? Y/N?` };
    default: throw new Error(`no question ${n}`);
  }
}

export const THANKS = "Thank you so much, that's really helpful. Have a lovely rest of your shift.";
export const DECLINED = "No problem at all, thank you. Have a lovely rest of your shift.";
export const ASK_YN = "Sorry, please reply Y or N.";
export const ASK_SCORE = "Sorry, please reply with a number from 1 to 5.";

/** true for yes, false for no, null when it is neither. */
export function yesNo(text: string): boolean | null {
  const t = text.trim().toLowerCase().replace(/[.!]+$/, "");
  if (/^(y|yes|yep|yeah|yup|sure|ok|okay|of course|absolutely|definitely|go ahead)\b/.test(t)) return true;
  if (/^(n|no|nope|nah|not now|not really)\b/.test(t)) return false;
  return null;
}

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

/** A 1 to 5 score in the reply, or null. "4/5", "4 out of 5", "four" all count; "10" does not. */
export function score(text: string): number | null {
  const t = text.toLowerCase();
  const d = /(?:^|[^\d])([1-5])(?![\d.])/.exec(t);
  if (d) return Number(d[1]);
  const w = /\b(one|two|three|four|five)\b/.exec(t);
  return w ? WORDS[w[1]] : null;
}

export type State = { step: number; retries: number; carerFirst: string | null };
export type Outcome = {
  handled: boolean;                       // false: not a survey answer, Klarra should handle the text as usual
  set?: Partial<Record<Field | "would_return_text", string | number | boolean | null>>;
  step?: number; retries?: number;
  status?: "open" | "done" | "declined";
  send?: string;                          // the text to send back to the site
};

/** What to do with a site's reply at this step. Pure, so it can be tested without a database. */
export function onReply(s: State, text: string): Outcome {
  const body = text.trim();
  if (s.step === 0) {
    const yn = yesNo(body);
    if (yn === true) return { handled: true, step: 1, retries: 0, send: question(1, s.carerFirst).text };
    if (yn === false) return { handled: true, status: "declined", send: DECLINED };
    if (s.retries < 1 && body.length <= 20) return { handled: true, retries: s.retries + 1, send: ASK_YN };
    return { handled: false }; // probably a separate message (such as a shift request): leave it to Klarra
  }
  const q = question(s.step, s.carerFirst);
  const next = (set: Outcome["set"]): Outcome =>
    s.step >= 7
      ? { handled: true, set, step: 7, retries: 0, status: "done", send: THANKS }
      : { handled: true, set, step: s.step + 1, retries: 0, send: question(s.step + 1, s.carerFirst).text };

  if (q.field.endsWith("_score")) {
    const n = score(body);
    if (n !== null) return next({ [q.field]: n });
    if (s.retries < 1) return { handled: true, retries: s.retries + 1, send: ASK_SCORE };
    return next({ [q.field.replace("_score", "_comment")]: body }); // gave up asking: keep what they said
  }
  if (q.field === "would_return") return next({ would_return: yesNo(body), would_return_text: body });
  return next({ [q.field]: body });
}
