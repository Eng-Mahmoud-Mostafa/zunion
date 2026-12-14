import { useState } from "react";
import { DraggableDialog } from "./DraggableDialog";

export type ManagedCustomer = {
  id: string;
  source_person: string;
  source_party_id?: string;
  client_name: string;
  client_code: string;
  phone: string;
  email?: string;
  address?: string;
  old_balance: number;
  notes?: string;
};

type Party = { id: string; name: string; active: boolean };

export default function CustomerManager({ customers, parties, nextCode, onSaved, query = "" }: {
  customers: ManagedCustomer[];
  parties: Party[];
  nextCode: (party: string) => string;
  onSaved: () => Promise<void>;
  query?: string;
}) {
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<(Omit<ManagedCustomer, "id"> & { id?: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doomed, setDoomed] = useState<ManagedCustomer | null>(null);
  const [money, setMoney] = useState<{ orders: number; working: number; movements: number; debit: number; credit: number } | null>(null);

  const needle = (search || query).trim().toLowerCase();
  const rows = customers
    .filter((item) => !needle || [item.client_name, item.client_code, item.phone, item.source_person, item.address, item.email].join(" ").toLowerCase().includes(needle))
    .sort((a, b) => a.client_name.localeCompare(b.client_name, "ar"));
  const activeParties = parties.filter((party) => party.active !== false);

  function open(customer?: ManagedCustomer) {
    setError("");
    setDraft(customer ? { ...customer } : { source_person: activeParties[0]?.name ?? "", source_party_id: activeParties[0]?.id, client_name: "", client_code: "", phone: "", email: "", address: "", old_balance: 0, notes: "" });
  }

  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(draft.id ? `/api/customers/${encodeURIComponent(draft.id)}` : "/api/customers", {
        method: draft.id ? "PUT" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        // The update route replaces the whole record, so every stored field is
        // sent back. The code and old balance are never edited here.
        body: JSON.stringify({
          name: draft.client_name.trim(),
          code: draft.id ? draft.client_code : nextCode(draft.source_person),
          phone: draft.phone.trim(),
          email: (draft.email || "").trim(),
          address: (draft.address || "").trim(),
          source_party: draft.source_person,
          source_party_id: draft.source_party_id || null,
          old_balance: draft.old_balance,
          notes: draft.notes || "",
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string; issues?: Array<{ message?: string }> };
        throw new Error(body.issues?.[0]?.message || body.message || "تعذر حفظ العميل");
      }
      await onSaved();
      setDraft(null);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // The server refuses to delete a customer that has orders or account records.
  async function remove(erase = false) {
    if (!doomed || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/customers/${encodeURIComponent(doomed.id)}${erase ? "?erase=1" : ""}`, { method: "DELETE", credentials: "include" });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string; code?: string; orders?: number; working?: number; movements?: number; debit?: number; credit?: number };
        if (body.code === "CONFIRM_ERASE") {
          setMoney({ orders: body.orders ?? 0, working: body.working ?? 0, movements: body.movements ?? 0, debit: body.debit ?? 0, credit: body.credit ?? 0 });
          return;
        }
        throw new Error(body.message || "تعذر حذف العميل");
      }
      await onSaved();
      setDoomed(null);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const title = draft?.id ? "تعديل عميل" : "إضافة عميل";

  return (
    <section className="settings-card">
      <div className="settings-card-head">
        <div>
          <h2>العملاء</h2>
          <p className="muted">عرض كل العملاء وإضافتهم وتعديل بياناتهم وحذفهم. عدد العملاء: {customers.length}</p>
        </div>
        <button type="button" className="primary-btn" onClick={() => open()}>إضافة عميل</button>
      </div>
      <div className="settings-toolbar">
        <label className="settings-search settings-search-wide">
          <input placeholder="ابحث بالاسم أو الكود أو التليفون" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>
      <div className="table-wrap settings-table">
        <table>
          <thead><tr><th>كود العميل</th><th>اسم العميل</th><th>تليفون</th><th>طرف</th><th>العنوان</th><th>الإجراءات</th></tr></thead>
          <tbody>
            {rows.map((customer) => (
              <tr key={customer.id}>
                <td dir="ltr">{customer.client_code || "-"}</td>
                <td>{customer.client_name}</td>
                <td dir="ltr">{customer.phone || "-"}</td>
                <td>{customer.source_person || "-"}</td>
                <td>{customer.address || "-"}</td>
                <td><div className="settings-inline"><button type="button" className="ghost-btn compact" onClick={() => open(customer)}>تعديل</button><button type="button" className="ghost-btn compact" onClick={() => { setError(""); setMoney(null); setDoomed(customer); }}>حذف</button></div></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6}>لا يوجد عملاء</td></tr>}
          </tbody>
        </table>
      </div>
      {doomed && (
        <DraggableDialog dialogClassName="ws-modal ws-management-modal" headClassName="ws-modal-head" title={<h2>حذف عميل</h2>} ariaLabel="حذف عميل" onClose={() => { if (!busy) setDoomed(null); }} closeDisabled={busy}>
          <div className="settings-form-grid">
            {error && <p className="settings-alert error" role="alert">{error}</p>}
            {money ? (
              <p role="alert"><strong>هل أنت متأكد؟</strong> العميل <strong>{doomed.client_name || doomed.client_code || "بدون اسم"}</strong> له {money.orders} أوردر (منها {money.working} لسه شغالين) و{money.movements} حركة (مدين {money.debit} / دائن {money.credit}). سيتم مسح العميل وأوردراته وحساباته نهائياً وقد تتغير إجماليات الحسابات.</p>
            ) : (
              <p>هل تريد حذف العميل <strong>{doomed.client_name || doomed.client_code || "بدون اسم"}</strong> نهائياً؟ لا يمكن التراجع عن الحذف.</p>
            )}
            <div className="settings-inline">
              <button type="button" className="primary-btn" disabled={busy} onClick={() => void remove(Boolean(money))}>{busy ? "جارٍ الحذف..." : money ? "نعم متأكد، احذف" : "حذف"}</button>
              <button type="button" className="ghost-btn" disabled={busy} onClick={() => setDoomed(null)}>إلغاء</button>
            </div>
          </div>
        </DraggableDialog>
      )}
      {draft && (
        <DraggableDialog dialogClassName="ws-modal ws-management-modal" headClassName="ws-modal-head" title={<h2>{title}</h2>} ariaLabel={title} onClose={() => { if (!busy) setDraft(null); }} closeDisabled={busy}>
          <form className="settings-form-grid" onSubmit={(event) => { event.preventDefault(); void save(); }}>
            {error && <p className="settings-alert error" role="alert">{error}</p>}
            <label>اسم العميل<input required value={draft.client_name} disabled={busy} onChange={(event) => setDraft({ ...draft, client_name: event.target.value })} /></label>
            <label>طرف
              <select value={draft.source_person} disabled={busy} onChange={(event) => setDraft({ ...draft, source_person: event.target.value, source_party_id: parties.find((party) => party.name === event.target.value)?.id })}>
                {!activeParties.some((party) => party.name === draft.source_person) && <option value={draft.source_person}>{draft.source_person || "-"}</option>}
                {activeParties.map((party) => <option key={party.id} value={party.name}>{party.name}</option>)}
              </select>
            </label>
            <label>كود العميل<input readOnly dir="ltr" value={draft.id ? draft.client_code : nextCode(draft.source_person)} /></label>
            <label>تليفون<input dir="ltr" value={draft.phone} disabled={busy} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} /></label>
            <label>البريد الإلكتروني<input type="email" dir="ltr" value={draft.email || ""} disabled={busy} onChange={(event) => setDraft({ ...draft, email: event.target.value })} /></label>
            <label>العنوان<input value={draft.address || ""} disabled={busy} onChange={(event) => setDraft({ ...draft, address: event.target.value })} /></label>
            <label>ملاحظات<input value={draft.notes || ""} disabled={busy} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
            <div className="settings-inline">
              <button className="primary-btn" disabled={busy || !draft.client_name.trim()}>{busy ? "جارٍ الحفظ..." : "حفظ"}</button>
              <button type="button" className="ghost-btn" disabled={busy} onClick={() => setDraft(null)}>إلغاء</button>
            </div>
          </form>
        </DraggableDialog>
      )}
    </section>
  );
}
