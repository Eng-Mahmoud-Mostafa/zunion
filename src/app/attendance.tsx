import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import * as XLSX from "xlsx";
import { Download, Loader2, Save, X } from "lucide-react";
import { formatNumber } from "../utils/formatters";
import { Session, backendJson, hasPermission } from "./shared";

// ---------------------------------------------------------------------------
// الحضور والانصراف — attendance import from the fingerprint-machine Excel export.
// ---------------------------------------------------------------------------

export type AttendanceRawRow = { code: string; name: string; datetime: string; movement: string; adjusted: string; exception: string };

export type AttendanceAnalysis = {
  totalRows: number;
  validPunches: number;
  invalid: Array<{ index: number; reason: string; code: string; name: string; datetime: string }>;
  months: string[];
  employees: Array<{ code: string | null; name: string; status: "new" | "existing" | "ambiguous"; punchCount: number; firstSeen: string }>;
  newEmployees: number;
  existingEmployees: number;
  ambiguousEmployees: number;
};

export type AttendanceImportSummary = AttendanceAnalysis & { createdEmployees: number; insertedPunches: number; duplicatePunches: number; skippedAmbiguousPunches: number; unsetPayEmployees?: number };

export type AttendanceEmployeeTotals = { id: string; code: string | null; name: string; active: boolean; first_seen: string | null; worked_days: number; worked_hours: number; first_day: string | null; last_day: string | null; pay_method?: PayMethod | null; pay_rate?: string | number | null };

export type PayMethod = "hourly" | "daily" | "monthly";

export const payMethodLabels: Record<PayMethod, string> = { hourly: "بالساعة", daily: "باليوم", monthly: "بالشهر" };

export const payRateLabels: Record<PayMethod, string> = { hourly: "سعر الساعة", daily: "سعر اليوم", monthly: "الراتب الشهري" };

export type PayrollRow = { id: string; code: string | null; name: string; payMethod: PayMethod | null; payRate: number | null; days: number; hours: number; incompleteDays: number; amount: number | null };

export function PayEditor({ method, rate, onSave, submitLabel, extra }: { method: PayMethod | ""; rate: string; onSave: (method: PayMethod, rate: number) => Promise<void>; submitLabel: string; extra?: React.ReactNode }) {
  const [m, setM] = useState<PayMethod | "">(method);
  const [r, setR] = useState(rate);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!m) { setErr("اختر طريقة الحساب"); return; }
    const n = Number(r);
    if (r.trim() === "" || !Number.isFinite(n) || n < 0) { setErr("أدخل السعر"); return; }
    setBusy(true); setErr("");
    try { await onSave(m, n); } catch (e) { setErr(e instanceof Error ? e.message : "تعذر الحفظ"); } finally { setBusy(false); }
  }
  return (
    <span className="attendance-pay-editor">
      {extra}
      <select value={m} onChange={(e) => setM(e.target.value as PayMethod | "")}>
        <option value="">طريقة الحساب…</option>
        {(Object.keys(payMethodLabels) as PayMethod[]).map((k) => <option key={k} value={k}>{payMethodLabels[k]}</option>)}
      </select>
      <input type="number" min="0" step="0.01" value={r} placeholder={m ? payRateLabels[m] : "السعر"} onChange={(e) => setR(e.target.value)} />
      <button type="button" className="primary-btn nf-btn" disabled={busy} onClick={() => void submit()}>{submitLabel}</button>
      {err && <span className="tab-confirm-error">{err}</span>}
    </span>
  );
}

/** Normalize a header cell for fuzzy column matching (handles diacritics + alef forms). */
export function normalizeAttendanceHeader(value: unknown): string {
  return String(value ?? "")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[آأإٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Map the machine's grid to typed rows. Columns are matched by header text with
 * fallbacks to the known fixed positions (رقم البصمه, —, الإسم, الميعاد, نوع الحركه,
 * الحركه المعدله, الإستثناءات), so the import still works if the header text is
 * garbled by the file's legacy encoding.
 */
export function mapAttendanceRows(grid: unknown[][]): AttendanceRawRow[] {
  if (!grid.length) return [];
  const header = (grid[0] || []).map(normalizeAttendanceHeader);
  const find = (aliases: string[]) => header.findIndex((h) => h && aliases.some((a) => h.includes(a)));
  const idx = {
    code: find(["رقم البصمه", "البصمه", "code", "كود", "الرقم الوظيفي"]),
    name: find(["الاسم", "name", "الموظف"]),
    datetime: find(["الميعاد", "التاريخ", "الوقت", "date", "time"]),
    movement: find(["نوع الحركه", "الحركه", "movement", "status"]),
    adjusted: find(["الحركه المعدله", "المعدله", "adjusted"]),
    exception: find(["الاستثناءات", "exception"]),
  };
  if (idx.code < 0) idx.code = 0;
  if (idx.name < 0) idx.name = 2;
  if (idx.datetime < 0) idx.datetime = 3;
  if (idx.movement < 0) idx.movement = 4;
  if (idx.adjusted < 0) idx.adjusted = 5;
  if (idx.exception < 0) idx.exception = 6;
  const out: AttendanceRawRow[] = [];
  for (let i = 1; i < grid.length; i++) {
    const row = grid[i] || [];
    const get = (j: number) => (j >= 0 ? String(row[j] ?? "").trim() : "");
    const code = get(idx.code), name = get(idx.name), datetime = get(idx.datetime);
    if (!code && !name && !datetime) continue;
    out.push({ code, name, datetime, movement: get(idx.movement), adjusted: get(idx.adjusted), exception: get(idx.exception) });
  }
  return out;
}

export function attendanceStatusLabel(status: "new" | "existing" | "ambiguous") {
  return status === "new" ? "جديد" : status === "ambiguous" ? "غير محدد" : "موجود";
}

export function AddEmployeeForm({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [nonce, setNonce] = useState(0);
  return (
    <div className="attendance-add-employee">
      <input value={name} placeholder="اسم الموظف" onChange={(e) => setName(e.target.value)} />
      <input value={code} placeholder="كود البصمة (اختياري)" onChange={(e) => setCode(e.target.value)} />
      <PayEditor key={nonce} method="" rate="" submitLabel="إضافة"
        onSave={async (m, r) => {
          if (!name.trim()) throw new Error("اكتب اسم الموظف");
          await backendJson("/api/attendance/employees", { method: "POST", body: JSON.stringify({ name: name.trim(), code: code.trim(), payMethod: m, payRate: r }) });
          setName(""); setCode(""); setNonce((n) => n + 1); onAdded();
        }} />
    </div>
  );
}

export function PayrollSheet({ months, version }: { months: string[]; version: number }) {
  const [month, setMonth] = useState("");
  const [data, setData] = useState<{ employees: PayrollRow[]; total: number; unsetCount: number } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { if (!month && months.length) setMonth(months[0]); }, [months, month]);
  useEffect(() => {
    if (!month) return;
    backendJson<{ employees: PayrollRow[]; total: number; unsetCount: number }>(`/api/attendance/payroll?month=${encodeURIComponent(month)}`)
      .then((d) => { setData(d); setError(""); })
      .catch((e) => setError(e instanceof Error ? e.message : "تعذر تحميل كشف المرتبات"));
  }, [month, version]);
  return (
    <section className="panel">
      <div className="attendance-totals-head">
        <h3>كشف المرتبات</h3>
        <label className="attendance-month-select">
          <span>الشهر</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
      </div>
      {error && <p className="tab-confirm-error">{error}</p>}
      {data && data.unsetCount > 0 && <p className="attendance-warn">⚠ {formatNumber(data.unsetCount)} موظف بلا طريقة حساب (غير محتسبين في الإجمالي).</p>}
      <div className="table-wrap accounts-table">
        <table>
          <thead><tr><th>الموظف</th><th>طريقة الحساب</th><th>السعر</th><th>الأيام</th><th>الساعات</th><th>المبلغ</th></tr></thead>
          <tbody>
            {!data?.employees.length && <tr><td colSpan={6} className="muted" style={{ textAlign: "center" }}>لا توجد بيانات لهذا الشهر.</td></tr>}
            {data?.employees.map((e) => (
              <tr key={e.id}>
                <td>{e.name || e.code || "—"}{e.incompleteDays > 0 && <span className="attendance-warn"> ({formatNumber(e.incompleteDays)} بصمة ناقصة)</span>}</td>
                <td>{e.payMethod ? payMethodLabels[e.payMethod] : <span className="attendance-badge attendance-badge-ambiguous">غير محدد</span>}</td>
                <td>{e.payRate == null ? "—" : formatNumber(e.payRate)}</td>
                <td>{formatNumber(e.days)}</td>
                <td>{formatNumber(e.hours)}</td>
                <td>{e.amount == null ? "—" : formatNumber(e.amount)}</td>
              </tr>
            ))}
          </tbody>
          {data && data.employees.length > 0 && <tfoot><tr><td colSpan={5}><strong>الإجمالي</strong></td><td><strong>{formatNumber(data.total)}</strong></td></tr></tfoot>}
        </table>
      </div>
    </section>
  );
}

export function AttendancePage({ session }: { session: Session }) {
  const [rows, setRows] = useState<AttendanceRawRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<AttendanceAnalysis | null>(null);
  const [summary, setSummary] = useState<AttendanceImportSummary | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [totals, setTotals] = useState<AttendanceEmployeeTotals[]>([]);
  const [months, setMonths] = useState<string[]>([]);
  const [month, setMonth] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const canImport = hasPermission(session, "import.export");
  const canSalaries = hasPermission(session, "salaries.view");
  const [payVersion, setPayVersion] = useState(0);
  const unsetPay = totals.filter((t) => !t.pay_method).length;

  const loadTotals = useCallback((selected: string) => {
    backendJson<{ employees: AttendanceEmployeeTotals[]; months: string[] }>(`/api/attendance/employees${selected ? `?month=${encodeURIComponent(selected)}` : ""}`)
      .then((data) => { setTotals(data.employees); setMonths(data.months); })
      .catch(() => { /* table stays empty; import still works */ });
  }, []);

  useEffect(() => { loadTotals(month); }, [month, loadTotals, summary]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(""); setPreview(null); setSummary(null); setRows(null); setFileName("");
    setBusy(true);
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", codepage: 1256 });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "" });
      const mapped = mapAttendanceRows(grid);
      if (!mapped.length) { setError("لم يتم العثور على صفوف حضور في الملف."); return; }
      const analysis = await backendJson<AttendanceAnalysis>("/api/attendance/preview", { method: "POST", body: JSON.stringify({ rows: mapped }) });
      setRows(mapped);
      setFileName(file.name);
      setPreview(analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر قراءة الملف.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function confirmImport() {
    if (!rows || busy) return;
    setBusy(true); setError("");
    try {
      const result = await backendJson<AttendanceImportSummary>("/api/attendance/import", { method: "POST", body: JSON.stringify({ rows }) });
      setSummary(result);
      setPreview(null); setRows(null); setFileName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر استيراد الملف.");
    } finally {
      setBusy(false);
    }
  }

  function cancelPreview() {
    setPreview(null); setRows(null); setFileName(""); setError("");
  }

  return (
    <div className="stack attendance-page">
      <section className="panel">
        <h2>الحضور والانصراف</h2>
        <p className="muted">استيراد ملف البصمة (Excel). يتم إنشاء الموظفين الجدد تلقائياً وإضافة حركات كل شهر دون تكرار عند إعادة الاستيراد.</p>
        {canImport ? (
          <div className="attendance-import">
            <label className="primary-btn nf-btn">
              <Download size={16} /> اختر ملف الحضور
              <input ref={fileRef} type="file" accept=".xls,.xlsx,.csv" hidden disabled={busy} onChange={(e) => void handleFile(e.target.files?.[0])} />
            </label>
            {fileName && <span className="muted attendance-filename">{fileName}</span>}
            {busy && <span className="muted"><Loader2 size={14} className="spin" /> جارٍ المعالجة…</span>}
          </div>
        ) : (
          <p className="tab-confirm-error">ليس لديك صلاحية استيراد بيانات الحضور.</p>
        )}
        {error && <p className="tab-confirm-error">{error}</p>}
        {summary && (
          <div className="attendance-result notice">
            تم بحمد الله الاستيراد: {formatNumber(summary.createdEmployees)} موظف جديد، {formatNumber(summary.insertedPunches)} حركة مضافة،
            {" "}{formatNumber(summary.duplicatePunches)} حركة مكررة تم تجاهلها
            {summary.skippedAmbiguousPunches > 0 && <>، {formatNumber(summary.skippedAmbiguousPunches)} حركة لأسماء غير محددة لم تُضف</>}.
            {summary.months.length > 0 && <> الأشهر: {summary.months.join("، ")}.</>}
            {canSalaries && <> تم بحمد الله احتساب المرتبات تلقائياً في كشف المرتبات بالأسفل.</>}
            {canSalaries && (summary.unsetPayEmployees ?? 0) > 0 && <strong className="attendance-warn"> حدّد طريقة الحساب لـ {formatNumber(summary.unsetPayEmployees ?? 0)} موظف.</strong>}
          </div>
        )}
      </section>

      {preview && (
        <section className="panel">
          <h3>مراجعة قبل الاستيراد</h3>
          <div className="attendance-stats">
            <span>الحركات الصالحة: <strong>{formatNumber(preview.validPunches)}</strong></span>
            <span>موظفون جدد: <strong>{formatNumber(preview.newEmployees)}</strong></span>
            <span>موظفون حاليون: <strong>{formatNumber(preview.existingEmployees)}</strong></span>
            {preview.ambiguousEmployees > 0 && <span className="attendance-warn">أسماء غير محددة: <strong>{formatNumber(preview.ambiguousEmployees)}</strong></span>}
            {preview.invalid.length > 0 && <span className="attendance-warn">صفوف غير صالحة: <strong>{formatNumber(preview.invalid.length)}</strong></span>}
            {preview.months.length > 0 && <span>الأشهر: <strong>{preview.months.join("، ")}</strong></span>}
          </div>
          <div className="table-wrap accounts-table attendance-preview-table">
            <table>
              <thead><tr><th>كود البصمة</th><th>الاسم</th><th>الحالة</th><th>عدد الحركات</th><th>أول ظهور</th></tr></thead>
              <tbody>
                {preview.employees.map((emp, i) => (
                  <tr key={`${emp.code ?? "n"}-${i}`} className={emp.status === "ambiguous" ? "attendance-row-warn" : undefined}>
                    <td>{emp.code || "—"}</td>
                    <td>{emp.name || "—"}</td>
                    <td><span className={`attendance-badge attendance-badge-${emp.status}`}>{attendanceStatusLabel(emp.status)}</span></td>
                    <td>{formatNumber(emp.punchCount)}</td>
                    <td>{emp.firstSeen || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.invalid.length > 0 && (
            <details className="attendance-invalid">
              <summary>صفوف غير صالحة ({formatNumber(preview.invalid.length)})</summary>
              <ul>
                {preview.invalid.slice(0, 50).map((row) => (
                  <li key={row.index}>سطر {row.index + 2}: {row.reason} — {[row.code, row.name, row.datetime].filter(Boolean).join(" · ") || "فارغ"}</li>
                ))}
                {preview.invalid.length > 50 && <li>… و{formatNumber(preview.invalid.length - 50)} أخرى</li>}
              </ul>
            </details>
          )}
          <div className="nf-actionbar">
            <button type="button" className="primary-btn nf-btn" disabled={busy} onClick={() => void confirmImport()}><Save size={16} /> {busy ? "جارٍ الاستيراد…" : "تأكيد الاستيراد"}</button>
            <button type="button" className="ghost-btn nf-btn" disabled={busy} onClick={cancelPreview}><X size={16} /> إلغاء</button>
          </div>
        </section>
      )}

      {canSalaries && canImport && (
        <section className="panel">
          <h3>إضافة موظف</h3>
          <AddEmployeeForm onAdded={() => { loadTotals(month); setPayVersion((v) => v + 1); }} />
        </section>
      )}

      {canSalaries && (
        <PayrollSheet months={months} version={payVersion} />
      )}

      <section className="panel">
        <div className="attendance-totals-head">
          <h3>سجل الموظفين وأيام/ساعات العمل</h3>
          {canSalaries && unsetPay > 0 && <span className="attendance-warn">⚠ {formatNumber(unsetPay)} موظف بدون طريقة حساب — لن يُحسب لهم مرتب حتى تحددها</span>}
          <label className="attendance-month-select">
            <span>الشهر</span>
            <select value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">كل الأشهر (تراكمي)</option>
              {months.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        </div>
        <div className="table-wrap accounts-table">
          <table>
            <thead><tr><th>كود البصمة</th><th>الاسم</th><th>أيام العمل</th><th>ساعات العمل</th><th>أول يوم</th><th>آخر يوم</th>{canSalaries && <th>طريقة الحساب</th>}</tr></thead>
            <tbody>
              {totals.length === 0 && <tr><td colSpan={canSalaries ? 7 : 6} className="muted" style={{ textAlign: "center" }}>لا توجد بيانات حضور بعد.</td></tr>}
              {totals.map((emp) => (
                <tr key={emp.id}>
                  <td>{emp.code || "—"}</td>
                  <td>{emp.name || "—"}</td>
                  <td>{formatNumber(emp.worked_days)}</td>
                  <td>{formatNumber(Math.round(Number(emp.worked_hours) * 100) / 100)}</td>
                  <td>{emp.first_day || "—"}</td>
                  <td>{emp.last_day || "—"}</td>
                  {canSalaries && (
                    <td>
                      {!emp.pay_method && <span className="attendance-badge attendance-badge-ambiguous">غير محدد</span>}
                      <PayEditor key={`${emp.id}-${emp.pay_method}-${emp.pay_rate}`} method={emp.pay_method ?? ""} rate={emp.pay_rate == null ? "" : String(Number(emp.pay_rate))} submitLabel="حفظ"
                        onSave={async (m, r) => { await backendJson(`/api/attendance/employees/${emp.id}/pay`, { method: "PATCH", body: JSON.stringify({ payMethod: m, payRate: r }) }); loadTotals(month); setPayVersion((v) => v + 1); }} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
