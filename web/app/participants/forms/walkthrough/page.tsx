import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { CheckInForm } from "@/app/carer/CheckInForm";
import { FORMS, formsTable, isFormKey, type FormKey } from "@/lib/participants/forms";
import { previewPopup } from "@/lib/participants/formPrompts";
import { WalkPopup } from "./WalkPopup";
import { walkthroughSaveAction } from "./actions";

export const dynamic = "force-dynamic";

const STEPS = [
  "Sarah opens her calendar and taps today",
  "The popup about the form",
  "Later, Sarah checks in to the shift",
  "The form opens and can't be closed",
  "Saved: the form closes and she can check out",
];

/**
 * A step-by-step preview of what a carer (sample name Sarah) sees for a requested form, using a real participant's
 * details. Nothing is saved and no texts are sent.
 */
export default async function Walkthrough({ searchParams }: { searchParams: Promise<{ form?: string; participant?: string; step?: string }> }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const form: FormKey = sp.form && isFormKey(sp.form) ? sp.form : "consent";
  const rows = await formsTable();
  const p = rows.find((r) => r.id === sp.participant) ?? rows.find((r) => !r.forms[form].signed) ?? rows[0];
  const step = Math.min(Math.max(Number(sp.step) || 1, 1), STEPS.length);
  const def = FORMS.find((f) => f.key === form)!;
  const url = (n: number) => `/participants/forms/walkthrough?${new URLSearchParams({ form, participant: p?.id ?? "", step: String(n) })}`;
  const first = p?.name.split(" ")[0] ?? "the participant";
  const today = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", weekday: "long", day: "numeric", month: "long" }).format(new Date());

  const shiftCard = (checkedIn: boolean) => (
    <div className="walk-shift">
      <strong>9:00am to 1:00pm</strong>
      <span>{p?.name ?? "Participant"}</span>
      {checkedIn ? <span className="hint">Checked in 9:02am</span> : null}
    </div>
  );

  return (
    <div className="shell">
      <TopBar section="/participants" email={staff.email}>
        <Link href="/participants?show=active">Active</Link>
        <Link href="/participants?show=inactive">Inactive</Link>
        <Link href="/participants/forms" className="on">Forms</Link>
      </TopBar>
      <main>
        <h1>Carer walkthrough</h1>
        <p className="lede">What a carer (sample name Sarah) sees for a requested form. It uses the participant&apos;s real details, but nothing is saved and no texts are sent.</p>

        <form className="walk-pick" action="/participants/forms/walkthrough">
          <label>Form
            <select name="form" defaultValue={form}>{FORMS.map((f) => <option key={f.key} value={f.key}>{f.title}</option>)}</select>
          </label>
          <label>Participant
            <select name="participant" defaultValue={p?.id}>{rows.map((r) => <option key={r.id} value={r.id}>{r.name}{r.forms[form].signed ? " (signed)" : ""}</option>)}</select>
          </label>
          <input type="hidden" name="step" value="1" />
          <button className="secondary">Start</button>
        </form>

        <ol className="walk-steps">
          {STEPS.map((s, i) => <li key={s} className={i + 1 === step ? "on" : ""}><Link href={url(i + 1)}>{s}</Link></li>)}
        </ol>

        {!p ? <p className="hint">There are no active participants.</p> : (
          <div className="walk-phone">
            <p className="hint">{today}</p>
            {step === 1 && (
              <>
                <p>Sarah has a shift with {first} today. When she taps today on her calendar:</p>
                <Link className="button big" href={url(2)}>Tap today</Link>
              </>
            )}
            {step === 2 && (
              <>
                {shiftCard(false)}
                <WalkPopup item={await previewPopup(p.id, p.name, form)} next={url(3)} />
              </>
            )}
            {step === 3 && (
              <>
                {shiftCard(false)}
                <p className="hint">She arrives for the shift and checks in as normal.</p>
                <Link className="button big" href={url(4)}>Check in</Link>
              </>
            )}
            {step === 4 && (
              <>
                {shiftCard(true)}
                <CheckInForm shift="preview" form={form} participant={p.id} name={p.name} preview={{ action: walkthroughSaveAction, next: url(5) }} />
              </>
            )}
            {step === 5 && (
              <>
                <p className="banner ok">Thank you, the form is saved.</p>
                {shiftCard(true)}
                <p>Once {first} has signed and Sarah saves, the {def.long} closes and shows as signed on your Forms page.</p>
                <p className="hint">Until then, if Sarah tries to check out she sees: &ldquo;Please complete the {def.long} with the participant before you check out.&rdquo; The texted check-out link says the same and tells her to open the app.</p>
                <p className="hint">If it isn&apos;t signed, the same form opens again on her next shift with {first}.</p>
                <Link className="button big secondary" href="/participants/forms">Back to forms</Link>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
