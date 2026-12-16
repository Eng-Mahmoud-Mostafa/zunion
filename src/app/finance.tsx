import FinanceReferenceDashboard from "../components/FinanceReferenceDashboard";
import FinanceCatalogAdd, { type FinancialIdentity } from "../components/FinanceCatalogAdd";
import FinancialOrderPicker, { type FinancialOrderOption } from "../components/FinancialOrderPicker";
import { useEffect, useRef, useState } from "react";
import { DraggableDialog } from "../components/DraggableDialog";
import { formatDateArabic, formatMoney } from "../utils/formatters";
import { getMonthlyFinancialStats, createTransaction, type DbTransaction } from "../services/statsService";
import { ErrorPanel, LoadingPanel, Session, addAudit, hasPermission, printDocument, printableRecord, printableTable } from "./shared";

export function FinancePageModern({ session, period, onOrderClick }: { session: Session; period: string; onOrderClick?:(id:string)=>void }) {
  const month = period;
  const [formOpen,setFormOpen]=useState(false);
  const [account, setAccount] = useState("");
  const [transactionType, setTransactionType] = useState<"مصروف" | "إيراد">("مصروف");
  const [formDate, setFormDate] = useState(`${period}-01`);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState(0);
  const [expenseType, setExpenseType] = useState("");
  const [selectedAccount, setSelectedAccount] = useState("");
  const [catalogSources,setCatalogSources]=useState<FinancialIdentity[]>([]);
  const [itemName,setItemName]=useState('');
  const [itemQuantity,setItemQuantity]=useState('');
  const [itemPrice,setItemPrice]=useState('');
  const [payerName,setPayerName]=useState('');
  const [financialOrder,setFinancialOrder]=useState<FinancialOrderOption|null>(null);
  const [saving,setSaving] = useState(false);
  const savingRef=useRef(false);
  const requestRef=useRef<{payload:string;key:string}|null>(null);
  const [offset,setOffset]=useState(0);
  const [data, setData] = useState<{ incomeTotal: number; expenseTotal: number; netTotal: number; transactions: DbTransaction[]; total:number; sources:Array<{name:string;net:string}> } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [year, selectedMonth] = month.split("-").map(Number);
  const canPrintFinance = hasPermission(session, "expenses.print") || hasPermission(session, "revenues.print");

  useEffect(()=>{
    const controller=new AbortController();
    const load=()=>fetch('/api/finance/payment-sources',{credentials:'include',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error('تعذر تحميل مصادر الدفع المسجلة');const result=await response.json();setCatalogSources(result.sources);}).catch(err=>{if(!controller.signal.aborted)setError(err.message);});
    void load();window.addEventListener('finance-catalog-changed',load);
    return()=>{controller.abort();window.removeEventListener('finance-catalog-changed',load);};
  },[]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getMonthlyFinancialStats(selectedMonth, year, account, offset)
      .then((stats) => { if (active) setData(stats); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "تعذر تحميل البيانات."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [account, selectedMonth, year, reloadKey, offset]);

  useEffect(()=>{
    const refresh=()=>setReloadKey(k=>k+1);
    window.addEventListener("finance-changed",refresh);
    return ()=>window.removeEventListener("finance-changed",refresh);
  },[]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if(savingRef.current)return;
    savingRef.current=true;setSaving(true);
    setNotice("");
    setError("");
    try {
      const input = {
        transaction_type: transactionType,
        date: formDate,
        description,
        amount: Number(amount || 0),
        expense_type: expenseType || transactionType,
        account_destination: selectedAccount,
        ...(catalogSources.find(source=>source.name===selectedAccount)?{payment_source_id:catalogSources.find(source=>source.name===selectedAccount)!.id}:{}),
        ...(itemName?{item_name:itemName}:{}),
        ...(payerName?{from_name:payerName}:{}),
        ...(financialOrder?{backend_order_id:financialOrder.id}:{}),
        ...(itemQuantity!==''?{quantity:Number(itemQuantity)}:{}),
        ...(itemPrice!==''?{unit_price:Number(itemPrice)}:{}),
        added_by: session.username || session.fullName || session.email,
      };
      const serialized=JSON.stringify(input);
      // Preserve the logical draft's key even if it is edited after an uncertain
      // response. The server can then detect an already-persisted older payload.
      if(!requestRef.current)requestRef.current={payload:serialized,key:crypto.randomUUID()};
      await createTransaction({...input,client_key:requestRef.current.key});
      requestRef.current=null;
      addAudit(session, transactionType === "مصروف" ? "EXPENSE_ADDED" : "INCOME_ADDED", "transactions", undefined, undefined, { transactionType, amount, selectedAccount });
      setDescription("");
      setAmount(0);
      setExpenseType("");
      setItemName('');setItemQuantity('');setItemPrice('');
      setPayerName('');setFinancialOrder(null);
      setNotice("تم حفظ المعاملة بحمد الله");
      setFormOpen(false);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ المعاملة.");
    } finally {savingRef.current=false;setSaving(false);}
  }

  function printTransaction(record: DbTransaction) {
    printDocument("طباعة معاملة", printableRecord([
      ["التاريخ", formatDateArabic(record.date)],
      ["نوع المصروف", record.expense_type || record.transaction_type || record.kind || "-"],
      ["البيان", record.description || "-"],
      ["المبلغ", formatMoney(record.amount ?? record.value ?? record.total)],
      ["الحساب / الوجهة", record.account_destination || "-"],
      ["اسم العميل", record.customer_name || "-"],
      ["رقم التفصيل", record.detail_number || "-"],
      ["المضاف", record.added_by || "-"],
      ["تاريخ الإضافة", formatDateArabic(record.created_at)],
    ]), session);
  }

  function printAllTransactions() {
    if (!data) return;
    printDocument("طباعة صفحة المعاملات المالية", [
      printableRecord([
        ["الشهر", month],
        ["الحساب / الوجهة", account || "كل الحسابات"],
        ["إجمالي الإيرادات", formatMoney(data.incomeTotal)],
        ["إجمالي المصروفات", formatMoney(data.expenseTotal)],
        ["الصافي", formatMoney(data.netTotal)],
      ]),
      printableTable(
        ["التاريخ", "نوع المصروف", "البيان", "المبلغ", "الحساب / الوجهة", "اسم العميل", "رقم التفصيل", "المضاف", "تاريخ الإضافة"],
        data.transactions.map((record) => [formatDateArabic(record.date), record.expense_type || record.transaction_type || record.kind || "-", record.description || "-", formatMoney(record.amount ?? record.value ?? record.total), record.account_destination || "-", record.customer_name || "-", record.detail_number || "-", record.added_by || "-", formatDateArabic(record.created_at)])
      ),
    ].join(""), session, "landscape");
  }

  if (loading && !data) return <LoadingPanel />;
  if (!data) return <ErrorPanel message={error || "تعذر تحميل البيانات."} />;

  const financialSources=[...data.sources,...catalogSources.filter(source=>!data.sources.some(existing=>existing.name===source.name)).map(source=>({name:source.name,net:'0.00'}))];
  return <div className="stack finance-screen finance-reference">
    {loading&&<p role="status">جارٍ تحديث البيانات...</p>}
    {notice&&<p className="success-note" role="status">{notice}</p>}
    {error&&<p className="notice" role="alert">{error}</p>}
    <FinanceReferenceDashboard data={{...data,sources:financialSources}} period={period} canIncome={hasPermission(session,"revenues.create")} canExpense={hasPermission(session,"expenses.create")} sourceAction={(hasPermission(session,'revenues.create')||hasPermission(session,'expenses.create'))&&<FinanceCatalogAdd kind="payment-sources" onSaved={record=>{setCatalogSources(previous=>previous.some(source=>source.id===record.id)?previous:[...previous,record]);setSelectedAccount(record.name);}} />} onAdd={kind=>{setTransactionType(kind);setFormOpen(true);}}>
      <div className="finance-toolbar"><button disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-100))}>السابق</button><span>{data.total?offset+1:0} — {Math.min(offset+100,data.total)} / {data.total}</span><button disabled={offset+100>=data.total} onClick={()=>setOffset(offset+100)}>التالي</button>{canPrintFinance&&<button className="ghost-btn" onClick={printAllTransactions}>طباعة الصفحة</button>}<label>مصدر الدفع<select value={account} onChange={e=>{setAccount(e.target.value);setOffset(0);}}><option value="">الكل</option>{financialSources.map(source=><option key={source.name}>{source.name}</option>)}</select></label></div>
    </FinanceReferenceDashboard>
    {formOpen&&<DraggableDialog modal portal overlayClassName="finance-lock-overlay" dialogClassName="fr-entry-dialog" headClassName="finance-window-head" title={<h2>{transactionType==="إيراد"?"إضافة إيراد":"إضافة مصروف"}</h2>} ariaLabel={transactionType==="إيراد"?"إضافة إيراد":"إضافة مصروف"} closeDisabled={saving} onClose={()=>setFormOpen(false)}>
<section className="panel finance-form-card">
        <div className="panel-head">
          <h2>إضافة معاملة جديدة</h2>
          <div className="finance-type-actions">
            <button disabled={!hasPermission(session,"expenses.create") || saving} type="button" className={transactionType === "مصروف" ? "primary-btn compact" : "ghost-btn compact"} onClick={() => setTransactionType("مصروف")}>إضافة مصروف</button>
            <button disabled={!hasPermission(session,"revenues.create") || saving} type="button" className={transactionType === "إيراد" ? "success-btn compact" : "ghost-btn compact"} onClick={() => setTransactionType("إيراد")}>إضافة إيراد</button>
          </div>
        </div>
        <form onSubmit={submit} className="finance-form"><fieldset disabled={saving} className="finance-fields">
          <label>نوع المصروف
            <select value={expenseType} onChange={(event) => setExpenseType(event.target.value)}>
              <option value="">اختر نوع المصروف</option>
              {["شراء خامات","سلف","مكافآت","مصاريف نثرية"].map(name=><option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label>المبلغ *
            <input type="number" min="0.01" max="1000000000" step="0.01" value={amount} onChange={(event) => setAmount(Number(event.target.value))} placeholder="0.00" required />
          </label>
          <label>البيان / الوصف
            <input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="اكتب البيان أو الوصف" />
          </label>
          <label>الصنف<input maxLength={150} value={itemName} onChange={event=>setItemName(event.target.value)} /></label>
          {transactionType==='إيراد'&&<label>من<input maxLength={150} value={payerName} onChange={event=>setPayerName(event.target.value)} /></label>}
          {hasPermission(session,'orders.view')&&<FinancialOrderPicker value={financialOrder} onChange={setFinancialOrder} />}
          <label>العدد<input type="number" min="1" step="1" value={itemQuantity} onChange={event=>{setItemQuantity(event.target.value);if(event.target.value&&itemPrice)setAmount(Number((Number(event.target.value)*Number(itemPrice)).toFixed(2)));}} /></label>
          <label>سعر الوحدة<input type="number" min="0" step="0.01" value={itemPrice} onChange={event=>{setItemPrice(event.target.value);if(event.target.value&&itemQuantity)setAmount(Number((Number(event.target.value)*Number(itemQuantity)).toFixed(2)));}} /></label>
          <label>التاريخ *
            <input className={`date-input ${formDate ? "has-value" : "empty"}`} type="date" min={`${month}-01`} max={`${month}-${new Date(year,selectedMonth,0).getDate()}`} value={formDate} onChange={(event) => setFormDate(event.target.value)} required />
          </label>
          <div className="finance-account-select">
            <span>الحساب / الوجهة *</span><input value={selectedAccount} onChange={e=>setSelectedAccount(e.target.value)} maxLength={100} required placeholder="اسم مصدر الدفع" disabled={saving} />
            <div className="account-buttons">
              {financialSources.map(({name}) => (
                <button key={name} type="button" className={selectedAccount === name ? "account-active" : ""} onClick={() => setSelectedAccount(name)}>{name}</button>
              ))}
            </div>
          </div>
          <div className="finance-save-row">
            <button disabled={saving || !hasPermission(session,transactionType==="إيراد"?"revenues.create":"expenses.create")} className="primary-btn" type="submit">{saving?"جارٍ الحفظ...":"حفظ المعاملة"}</button>
            <button className="zl-btn-ghost" type="button" onClick={() => setFormOpen(false)}>إلغاء</button>
          </div>
        </fieldset></form>
        {notice && <p className="success-note">{notice}</p>}
        {error && <p className="notice">{error}</p>}
      </section>


    </DraggableDialog>}
  </div>;
}
