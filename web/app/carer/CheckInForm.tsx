import { RecordFields } from "@/components/RecordForm";
import { RecordView } from "@/components/RecordView";
import { SignaturePad } from "@/components/SignaturePad";
import { PendingButton } from "@/components/PendingButton";
import { PersonalDetails } from "@/components/PersonalDetails";
import { fileHref } from "@/lib/files";
import { loadOptions, planManagers, readRecord } from "@/lib/forms/fields";
import { INTAKE, intakeFor } from "@/lib/participants/intake";
import {
  DOCS, agreementForCarer, docId, emergencyDetails, profileAndIntake, riskShowValues, supportShowValues,
} from "@/lib/participants/docs";
import { Blocks, CONSENT_INTRO, consentOutro, INFO_BOOK, SERVICE_AGREEMENT } from "@/lib/participants/docText";
import { FORMS, type FormKey } from "@/lib/participants/forms";
import { checkInFormAction } from "./actions";

const money = (n: number | null) => (n == null ? "" : n.toLocaleString("en-AU", { style: "currency", currency: "AUD" }));

/** Participant (and, where the form allows, representative) signature pads. */
function Sign({ name, rep }: { name: string; rep: boolean }) {
  return (
    <>
      <h3>{name || "Participant"}&apos;s signature</h3>
      <SignaturePad name="participant_signature" />
      {rep && (
        <details>
          <summary>Signing for the participant? (representative)</summary>
          <label>Representative&apos;s name<input name="representative" /></label>
          <SignaturePad name="representative_signature" />
        </details>
      )}
    </>
  );
}

/**
 * The requested form, over everything, after the carer checks in. There is no close: it goes once the
 * participant has signed and it is saved. Check-out is refused until then.
 */
export async function CheckInForm({ shift, form, participant, name, error, preview }: {
  shift: string; form: FormKey; participant: string; name: string; error?: string;
  /** Admin walkthrough: saving goes to the next step without saving anything. */
  preview?: { action: (f: FormData) => Promise<void>; next: string };
}) {
  const def = FORMS.find((f) => f.key === form)!;
  const first = name.split(" ")[0] || "the participant";
  let body: React.ReactNode;

  if (form === "intake") {
    const cur = await intakeFor(participant);
    const [values, options, pms] = await Promise.all([readRecord("intakes", cur?.id ?? null), loadOptions(INTAKE), planManagers()]);
    body = <RecordFields sections={INTAKE} values={values} options={options} planManagers={pms} />;
  } else if (form === "service") {
    const a = await agreementForCarer(participant);
    body = (
      <>
        <Blocks blocks={[["Parties To The Agreement", `This Service Agreement is made between:\n\n${[a.name, a.address].filter(Boolean).join(", ")}\n\nAND\n\nKnightingale (ABN 50 405 424 095) of 22 Kavanagh St, Southbank VIC 3006.\n\nThis Service Agreement will commence from today and continue until either you or Knightingale terminates it in accordance with the termination conditions set out below.`]]} />
        <Blocks blocks={SERVICE_AGREEMENT} />
        <h3>Schedule of Supports</h3>
        {a.supports.length ? (
          <table className="grid">
            <thead><tr><th>Support</th><th>Hours</th><th>Total</th></tr></thead>
            <tbody>{a.supports.map((x, i) => <tr key={i}><td>{x.item}</td><td>{x.hours ?? ""}</td><td>{money(x.total)}</td></tr>)}</tbody>
          </table>
        ) : <p className="hint">The office hasn&apos;t added the supports yet.</p>}
        {a.knSignature && (<><h3>Knightingale</h3><img className="doc-sig" src={fileHref(a.knSignature)} alt="Knightingale signature" /></>)}
        <Sign name={name} rep />
      </>
    );
  } else {
    const d = DOCS[form];
    const cur = await docId(d, participant);
    const [record, options, linked, shown, details] = await Promise.all([
      readRecord(d.table, cur), loadOptions(d.sections), profileAndIntake(d, participant),
      form === "support" ? supportShowValues(participant) : form === "risk" || form === "info" ? riskShowValues(participant) : Promise.resolve({} as Record<string, string | null>),
      form === "emergency" ? emergencyDetails(participant) : Promise.resolve([]),
    ]);
    const values = { ...linked, ...record, ...shown };
    if (form === "consent") {
      body = (<><Blocks blocks={CONSENT_INTRO} /><RecordFields sections={d.sections} values={values} options={options} /><Blocks blocks={consentOutro(name)} /></>);
    } else if (form === "emergency") {
      body = (
        <>
          {details.map((g) => (
            <section key={g.title} className="doc-view"><h2>{g.title}</h2>
              <dl>{g.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            </section>
          ))}
          <RecordFields sections={d.sections} values={values} options={options} />
        </>
      );
    } else if (form === "info") {
      body = (<><Blocks blocks={INFO_BOOK} /><Sign name={name} rep /></>);
    } else {
      body = (<><RecordView sections={d.sections} values={values} options={options} /><Sign name={name} rep={false} /></>);
    }
  }

  return (
    <div className="popup-back checkin-form" role="dialog" aria-modal="true" aria-labelledby="checkin-form-h">
      <div className="popup details-popup">
        <h2 id="checkin-form-h">{first}&apos;s {def.long}</h2>
        <p className="banner warn">Please complete this with {first} now. It stays open until {first} (or their representative) has signed, and you can&apos;t check out until it&apos;s done. Any concerns or refusals, please text or call Paul straight away.</p>
        {preview && <p className="banner ok">Preview: nothing you enter here is saved. Tap Save to see what happens next.</p>}
        {error && <p className="banner error">{error}</p>}
        <form action={preview?.action ?? checkInFormAction} className="stack record-in-popup">
          {preview && <input type="hidden" name="next" value={preview.next} />}
          <input type="hidden" name="shift" value={shift} />
          {form !== "emergency" && <PersonalDetails participant={participant} />}
          {body}
          <PendingButton className="big" pending="Saving…">Save {def.long}</PendingButton>
        </form>
      </div>
    </div>
  );
}
