import { useEffect, useRef, useState, type ReactNode } from "react";
import { Calculator, CalendarDays, NotebookPen, Receipt, Ruler, Wrench, X } from "lucide-react";

/** أدوات الشغل: each opens in a small window that stays open while you keep working. */
const TOOLS = [
  { id: "calc", label: "آلة حاسبة", icon: Calculator },
  { id: "price", label: "حساب الأوردر", icon: Receipt },
  { id: "date", label: "حساب ميعاد التسليم", icon: CalendarDays },
  { id: "units", label: "تحويل المقاسات", icon: Ruler },
  { id: "notes", label: "ملاحظاتي", icon: NotebookPen },
] as const;
type ToolId = (typeof TOOLS)[number]["id"];

const tidy = (value: number) => (Number.isFinite(value) ? String(Math.round(value * 1e6) / 1e6) : "");

// + − × ÷ and % with the usual precedence; no eval. Returns null while the text is not a full sum.
export function calculate(text: string): number | null {
  const tokens = text.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").match(/\d+\.?\d*|\.\d+|[-+*/%]/g);
  if (!tokens) return null;
  let at = 0;
  const number = (): number => {
    if (tokens[at] === "-") { at++; return -number(); }
    let value = Number(tokens[at++]);
    while (tokens[at] === "%") { at++; value /= 100; }
    return value;
  };
  const product = () => {
    let value = number();
    while (tokens[at] === "*" || tokens[at] === "/") value = tokens[at++] === "*" ? value * number() : value / number();
    return value;
  };
  let value = product();
  while (tokens[at] === "+" || tokens[at] === "-") {
    const sign = tokens[at++] === "+" ? 1 : -1;
    const percent = tokens[at + 1] === "%";
    const next = product();
    // 200 + 10% means ten percent of 200.
    value += sign * (percent ? value * next : next);
  }
  return at === tokens.length && Number.isFinite(value) ? value : null;
}

const KEYS = ["C", "⌫", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "00", "0", ".", "="];

function CalculatorTool() {
  const [text, setText] = useState("");
  const result = calculate(text);
  const press = (key: string) => {
    if (key === "C") setText("");
    else if (key === "⌫") setText((t) => t.slice(0, -1));
    else if (key === "=") { if (result !== null) setText(tidy(result)); }
    else setText((t) => t + key);
  };
  return (
    <>
      <input
        className="tool-display" dir="ltr" autoFocus inputMode="decimal" aria-label="العملية" value={text}
        onChange={(event) => setText(event.target.value.replace(/[^0-9.+\-*/%×÷−]/g, ""))}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === "=") { event.preventDefault(); press("="); } }}
      />
      <div className="tool-result" dir="ltr">{result === null ? " " : `= ${tidy(result)}`}</div>
      <div className="tool-keys" dir="ltr">
        {KEYS.map((key) => (
          <button type="button" key={key} className={`tool-key settings-flat${key === "=" ? " is-equal" : /[÷×−+]/.test(key) ? " is-op" : ""}`} onClick={() => press(key)}>{key}</button>
        ))}
      </div>
    </>
  );
}

function Field({ label, value, onChange, type = "number" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return <label className="tool-field">{label}<input type={type} inputMode={type === "number" ? "decimal" : undefined} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

const Line = ({ label, value }: { label: string; value: ReactNode }) => <div className="tool-line"><span>{label}</span><strong>{value}</strong></div>;
const money = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 });

function PriceTool() {
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [discount, setDiscount] = useState("");
  const [paid, setPaid] = useState("");
  const before = Number(quantity) * Number(price);
  const total = before - (before * Number(discount)) / 100;
  return (
    <>
      <Field label="العدد" value={quantity} onChange={setQuantity} />
      <Field label="سعر القطعة" value={price} onChange={setPrice} />
      <Field label="خصم %" value={discount} onChange={setDiscount} />
      <Field label="المدفوع" value={paid} onChange={setPaid} />
      <Line label="الإجمالي" value={money(total)} />
      <Line label="المتبقي" value={money(total - Number(paid))} />
    </>
  );
}

const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const dayName = (date: Date) => date.toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long" });

function DateTool() {
  const [start, setStart] = useState(() => iso(new Date()));
  const [days, setDays] = useState("");
  const [skipFriday, setSkipFriday] = useState(true);
  const count = Math.min(Math.max(Math.floor(Number(days)) || 0, 0), 730);
  const end = new Date(`${start}T12:00:00`);
  for (let left = count; left > 0; ) {
    end.setDate(end.getDate() + 1);
    if (!skipFriday || end.getDay() !== 5) left--;
  }
  return (
    <>
      <Field label="من يوم" type="date" value={start} onChange={setStart} />
      <Field label="عدد أيام الشغل" value={days} onChange={setDays} />
      <label className="tool-check"><input type="checkbox" checked={skipFriday} onChange={(event) => setSkipFriday(event.target.checked)} />من غير الجمعة</label>
      <Line label="التسليم" value={start && count ? dayName(end) : "—"} />
    </>
  );
}

function UnitsTool() {
  const [cm, setCm] = useState("");
  const [inch, setInch] = useState("");
  return (
    <>
      <Field label="سنتيمتر" value={cm} onChange={(value) => { setCm(value); setInch(value === "" ? "" : tidy(Math.round((Number(value) / 2.54) * 1000) / 1000)); }} />
      <Field label="بوصة (إنش)" value={inch} onChange={(value) => { setInch(value); setCm(value === "" ? "" : tidy(Number(value) * 2.54)); }} />
    </>
  );
}

function NotesTool({ owner }: { owner: string }) {
  const key = `zunion.notes.${owner.toLowerCase()}`;
  const [text, setText] = useState(() => { try { return localStorage.getItem(key) || ""; } catch { return ""; } });
  return (
    <>
      <textarea className="tool-notes" autoFocus rows={8} value={text} placeholder="اكتب أي حاجة تفتكرها..."
        onChange={(event) => { setText(event.target.value); try { localStorage.setItem(key, event.target.value); } catch { /* storage blocked */ } }} />
      <small className="muted">محفوظة على الجهاز ده بس.</small>
    </>
  );
}

export default function ToolsMenu({ owner }: { owner: string }) {
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState<ToolId | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outside = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setMenu(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenu(false); setOpen(null); } };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", escape); };
  }, []);

  const tool = TOOLS.find((item) => item.id === open);
  return (
    <div className="tools-menu" ref={root}>
      <button type="button" className="topbar-bell" aria-label="الأدوات" title="الأدوات" aria-expanded={menu} onClick={() => setMenu((value) => !value)}>
        <Wrench size={20} />
      </button>
      {menu && (
        <div className="tools-list" role="menu">
          {TOOLS.map((item) => {
            const Icon = item.icon;
            return (
              <button type="button" role="menuitem" key={item.id} className="tools-item settings-flat" onClick={() => { setOpen(item.id); setMenu(false); }}>
                <Icon size={18} />{item.label}
              </button>
            );
          })}
        </div>
      )}
      {tool && (
        <div className="tool-window" role="dialog" aria-label={tool.label}>
          <header>
            <strong>{tool.label}</strong>
            <button type="button" className="tool-close settings-flat" aria-label="إغلاق" onClick={() => setOpen(null)}><X size={18} /></button>
          </header>
          {tool.id === "calc" && <CalculatorTool />}
          {tool.id === "price" && <PriceTool />}
          {tool.id === "date" && <DateTool />}
          {tool.id === "units" && <UnitsTool />}
          {tool.id === "notes" && <NotesTool owner={owner} />}
        </div>
      )}
    </div>
  );
}
