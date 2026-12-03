import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { FORMS, formHref, formPopups, formRequests, formsTable } from "@/lib/participants/forms";
import { requestAllAction, savePopupAction, toggleRequestAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function ParticipantForms({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const [rows, requests, popups] = await Promise.all([formsTable(), formRequests(), formPopups()]);
  const requested = (id: string, key: string) => requests.get(id)?.has(key as never) ?? false;
  return (
    <div className="shell">
      <TopBar section="/participants" email={staff.email}>
        <Link href="/participants?show=active">Active</Link>
        <Link href="/participants?show=inactive">Inactive</Link>
        <Link href="/participants/forms" className="on">Forms</Link>
      </TopBar>
      <main>
        <h1>Participant forms</h1>
        <p className="lede">Which forms each active participant has signed. Request a form and carers on that participant&apos;s shifts are asked to get it completed.</p>
        {sp.msg && <p className="banner ok">{sp.msg}</p>}
        <div className="table-wrap">
          <table className="grid compliance forms-grid">
            <thead>
              <tr>
                <th>Participant</th>
                {FORMS.map((f) => {
                  const open = rows.filter((r) => !r.forms[f.key].signed);
                  const all = open.length > 0 && open.every((r) => requested(r.id, f.key));
                  return (
                    <th key={f.key}>
                      {f.title}
                      <form action={requestAllAction} className="req-all">
                        <input type="hidden" name="form" value={f.key} />
                        <input type="hidden" name="on" value={all ? "0" : "1"} />
                        <button className="link">{all ? "Clear all" : "Request all"}</button>
                      </form>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tfoot>
              <tr>
                <td>Signed</td>
                {FORMS.map((f) => <td key={f.key} className="cell">{rows.filter((r) => r.forms[f.key].signed).length} / {rows.length}</td>)}
              </tr>
            </tfoot>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/participants/${r.id}`}>{r.name}</Link></td>
                  {FORMS.map((f) => {
                    const s = r.forms[f.key];
                    const on = requested(r.id, f.key);
                    return (
                      <td key={f.key} className={`cell ${s.signed ? "" : "missing"} ${on && !s.signed ? "requested" : ""}`}>
                        <Link href={formHref(r.id, f.key)}>{s.signed ? (s.date ?? "Signed") : "Not signed"}</Link>
                        {!s.signed && (
                          <form action={toggleRequestAction}>
                            <input type="hidden" name="participant" value={r.id} />
                            <input type="hidden" name="form" value={f.key} />
                            <input type="hidden" name="on" value={on ? "0" : "1"} />
                            <button className="link req">{on ? "Requested ✓" : "Request"}</button>
                          </form>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="forms-popups-h">Popup messages</h2>
        <p className="lede">Shown to the carer when they tap today on their calendar. You can use {"{{carer}}"}, {"{{participant}}"}, {"{{her}}"} (her or him) and {"{{form}}"}.</p>
        {FORMS.map((f) => (
          <form key={f.key} id={`popup-${f.key}`} action={savePopupAction} className="form-section popup-edit">
            <input type="hidden" name="form" value={f.key} />
            <label className="wide">{f.title}
              <textarea name="message" rows={3} defaultValue={popups[f.key] ?? ""} required />
            </label>
            <button className="secondary">Save</button>
          </form>
        ))}
      </main>
    </div>
  );
}
