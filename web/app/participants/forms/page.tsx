import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { FORMS, formHref, formsTable } from "@/lib/participants/forms";

export const dynamic = "force-dynamic";

export default async function ParticipantForms() {
  const staff = await requireStaff();
  const rows = await formsTable();
  return (
    <div className="shell">
      <TopBar section="/participants" email={staff.email}>
        <Link href="/participants?show=active">Active</Link>
        <Link href="/participants?show=inactive">Inactive</Link>
        <Link href="/participants/forms" className="on">Forms</Link>
      </TopBar>
      <main>
        <h1>Participant forms</h1>
        <p className="lede">Which forms each active participant has signed.</p>
        <div className="table-wrap">
          <table className="grid compliance forms-grid">
            <thead>
              <tr>
                <th>Participant</th>
                {FORMS.map((f) => <th key={f.key}>{f.title}</th>)}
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
                    return (
                      <td key={f.key} className={`cell ${s.signed ? "" : "missing"}`}>
                        <Link href={formHref(r.id, f.key)}>{s.signed ? (s.date ?? "Signed") : "Not signed"}</Link>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
