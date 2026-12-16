import SupplierLedgerPage from "./SupplierLedgerPage";
import WorkerLedgerPage from "./WorkerLedgerPage";
import OrderProfit from "./OrderProfit";

// مخفي لحد ما أسعار الخامات تكون متاحة: غيّرها لـ true عشان تبويب «ربح الأوردرات» يظهر للمسؤول.
const SHOW_ORDER_PROFIT = false;
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, Lock, Plus } from "lucide-react";
import { DraggableDialog } from "./DraggableDialog";

const months = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];
type Status = {
  enabled: boolean;
  unlocked: boolean;
  expiresAt: string | null;
  permissions: string[];
};
type Period = {
  id: string;
  kind: "week" | "month" | "quarter" | "year";
  from_date: string;
  to_date: string;
  closed_at: string | null;
};
/** The period's last day; the server stores the day after it. */
const lastDay = (date: string) =>
  new Date(Date.parse(`${date}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
const dayMonth = (date: string) => `${Number(date.slice(8))}/${Number(date.slice(5, 7))}`;
type Workspace = {
  period: string;
  tab: number;
  front: number;
  supplierOpened?: boolean;
};
type Props = {
  renderTransactions: (period: string, permissions: string[]) => ReactNode;
  isMaster?: boolean;
  onOrderClick?: (id: string) => void;
};

export default function FinancialWorkspaces({
  renderTransactions,
  isMaster = false,
  onOrderClick,
}: Props) {
  const [status, setStatus] = useState<Status | null>(null),
    [years, setYears] = useState<number[]>([]),
    [year, setYear] = useState<number | null>(null),
    [periods, setPeriods] = useState<Period[]>([]);
  const [periodRevision,setPeriodRevision]=useState(0);
  useEffect(()=>{const refresh=()=>setPeriodRevision(value=>value+1);window.addEventListener('finance-period-changed',refresh);return()=>window.removeEventListener('finance-period-changed',refresh);},[]);
  const [windows, setWindows] = useState<Workspace[]>([]),
    [password, setPassword] = useState(""),
    [error, setError] = useState("");
  const [busy, setBusy] = useState(false),
    [cancelled, setCancelled] = useState(false),
    [newYear, setNewYear] = useState("");
  const busyRef = useRef(false),
    alive = useRef(true),
    checkRef = useRef<Promise<void> | null>(null);
  const unlocked = status?.unlocked === true;
  async function check() {
    if (checkRef.current) return checkRef.current;
    checkRef.current = (async () => {
      try {
        const r = await fetch("/api/finance/maintenance", {
          credentials: "include",
          cache: "no-store",
        });
        const data = await r.json();
        if (!r.ok)
          throw new Error(data.message || "تعذر التحقق من صلاحية الدخول");
        if (alive.current) {
          setStatus(data);
          setError("");
        }
      } catch (err) {
        if (alive.current) {
          setStatus(null);
          setError(err instanceof Error ? err.message : "تعذر الاتصال بالخادم");
        }
      } finally {
        checkRef.current = null;
      }
    })();
    return checkRef.current;
  }
  useEffect(() => {
    alive.current = true;
    void check();
    const locked = () => {
      setStatus((s) => (s ? { ...s, unlocked: false } : null));
      setCancelled(false);
      setPassword("");
    };
    const focus = () => void check();
    window.addEventListener("finance-locked", locked);
    window.addEventListener("focus", focus);
    return () => {
      alive.current = false;
      window.removeEventListener("finance-locked", locked);
      window.removeEventListener("focus", focus);
    };
  }, []);
  useEffect(() => {
    if (!status?.expiresAt || !status.enabled) return;
    const timer = window.setTimeout(
      () => {
        setStatus((s) => (s ? { ...s, unlocked: false } : s));
        setPassword("");
        setCancelled(false);
        void check();
      },
      Math.max(0, Date.parse(status.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [status?.expiresAt, status?.enabled]);
  useEffect(() => {
    if (!unlocked) return;
    const abort = new AbortController();
    fetch("/api/finance/years", {
      credentials: "include",
      cache: "no-store",
      signal: abort.signal,
    })
      .then(async (r) => {
        if (!r.ok) {
          if (r.status === 423)
            window.dispatchEvent(new Event("finance-locked"));
          throw new Error("تعذر تحميل السنوات المحاسبية");
        }
        const data = await r.json();
        setYears(data.years);
        const current = new Date().getFullYear();
        setYear((y) => y ?? (data.years.includes(current) ? current : (data.years[0] ?? null)));
      })
      .catch((err) => {
        if (!abort.signal.aborted) setError(err.message);
      });
    return () => abort.abort();
  }, [unlocked,periodRevision]);
  // Opened weeks and months, shown on their month cards.
  useEffect(() => {
    if (!unlocked) return;
    const abort = new AbortController();
    fetch("/api/finance/periods", {
      credentials: "include",
      cache: "no-store",
      signal: abort.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error("تعذر تحميل الأسابيع المفتوحة");
        setPeriods((await r.json()).periods);
      })
      .catch((err) => {
        if (!abort.signal.aborted) setError(err.message);
      });
    return () => abort.abort();
  }, [unlocked, periodRevision]);
  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/finance/maintenance/unlock", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.message || "تعذر فتح الصيانة");
      setPassword("");
      await check();
    } catch (err) {
      setPassword("");
      setError(err instanceof Error ? err.message : "تعذر الاتصال بالخادم");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  function open(month: number) {
    const period = `${year}-${String(month + 1).padStart(2, "0")}`;
    setWindows((current) =>
      current.some((w) => w.period === period)
        ? current.map((w) =>
            w.period === period ? { ...w, front: Date.now() } : w,
          )
        : [...current, { period, tab: 0, front: Date.now() }],
    );
  }
  return (
    <div className="stack finance-workspaces" dir="rtl">
      <section className="panel fp">
        <div className="fp-head">
          <h2>المصروفات والإيرادات</h2>
          {unlocked && (
            <form
              className="fp-new-year"
              onSubmit={(e) => {
                e.preventDefault();
                const next = Number(newYear);
                if (Number.isInteger(next) && next >= 2000 && next <= 2100) {
                  setYears((ys) =>
                    [...new Set([...ys, next])].sort((a, b) => b - a),
                  );
                  setYear(next);
                  setNewYear("");
                }
              }}
            >
              <label>
                بدء سنة أخرى
                <input
                  type="number"
                  min="2000"
                  max="2100"
                  required
                  value={newYear}
                  onChange={(e) => setNewYear(e.target.value)}
                />
              </label>
              <button className="fp-btn" type="submit">
                <Plus size={16} />
                اختيار السنة
              </button>
            </form>
          )}
        </div>
        {!status && (
          <button className="ghost-btn" onClick={() => void check()}>
            إعادة التحقق من الدخول
          </button>
        )}
        {!unlocked && (
          <p>
            <Lock size={18} /> الوصول المالي مقفل
            {cancelled && (
              <button
                className="primary-btn"
                onClick={() => setCancelled(false)}
              >
                فتح الصيانة
              </button>
            )}
          </p>
        )}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        {unlocked && (
          <>
            <div className="fp-row" role="group" aria-label="اختر السنة">
              <span className="fp-label">السنة</span>
              {years.map((y) => (
                <button
                  key={y}
                  type="button"
                  aria-pressed={year === y}
                  className="fp-btn fp-year"
                  onClick={() => setYear(y)}
                >
                  {y}
                </button>
              ))}
            </div>
            {windows.length > 0 && (
              <div className="fp-row">
                <span className="fp-label">النوافذ المفتوحة</span>
                {windows.map((w) => (
                  <button
                    key={w.period}
                    type="button"
                    className="fp-btn"
                    onClick={() =>
                      setWindows((ws) =>
                        ws.map((x) =>
                          x.period === w.period
                            ? { ...x, front: Date.now() }
                            : x,
                        ),
                      )
                    }
                  >
                    {months[Number(w.period.slice(5)) - 1]}{" "}
                    {w.period.slice(0, 4)}
                  </button>
                ))}
              </div>
            )}
            {year !== null && (
              <div className="fp-months">
                {months.map((name, i) => {
                  const key = `${year}-${String(i + 1).padStart(2, "0")}`;
                  const monthly = periods.find(
                    (p) => p.kind === "month" && p.from_date.startsWith(key),
                  );
                  // A week that crosses two months belongs to both.
                  const weeks = periods
                    .filter(
                      (p) =>
                        p.kind === "week" &&
                        (p.from_date.startsWith(key) ||
                          lastDay(p.to_date).startsWith(key)),
                    )
                    .sort((a, b) => a.from_date.localeCompare(b.from_date));
                  const now = new Date();
                  const current =
                    year === now.getFullYear() && i === now.getMonth();
                  return (
                    <button
                      type="button"
                      key={name}
                      className={`fp-month${current ? " fp-current" : ""}`}
                      onClick={() => open(i)}
                    >
                      <span className="fp-month-head">
                        <span className="fp-month-number">{i + 1}</span>
                        <strong>{name}</strong>
                        {current && <span className="fp-tag">الشهر الحالي</span>}
                        {monthly && (
                          <span className="fp-tag">
                            {monthly.closed_at ? "مغلق" : "مفتوح"}
                          </span>
                        )}
                        <ChevronLeft size={18} aria-hidden="true" />
                      </span>
                      <span className="fp-weeks">
                        {weeks.map((w) => (
                          <span
                            key={w.id}
                            className={`fp-week${w.closed_at ? " fp-closed" : ""}`}
                          >
                            <CalendarDays size={13} aria-hidden="true" />
                            أسبوع{" "}
                            <bdi dir="ltr">
                              {dayMonth(w.from_date)} - {dayMonth(lastDay(w.to_date))}
                            </bdi>
                            {w.closed_at ? " · مغلق" : ""}
                          </span>
                        ))}
                        {!weeks.length && (
                          <span className="fp-none">لا توجد أسابيع مفتوحة</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
      {status?.enabled && !unlocked && !cancelled && (
        <DraggableDialog
          modal
          portal
          dialogClassName="finance-lock-dialog"
          overlayClassName="finance-lock-overlay"
          headClassName="finance-window-head"
          title={
            <h2>
              <Lock size={20} /> كلمة مرور الصيانة
            </h2>
          }
          ariaLabel="كلمة مرور الصيانة"
          onClose={() => {
            setCancelled(true);
            setPassword("");
          }}
        >
          <form className="stack" onSubmit={unlock}>
            <label>
              أدخل كلمة مرور الصيانة
              <input
                autoFocus
                autoComplete="off"
                type="password"
                maxLength={128}
                value={password}
                disabled={busy}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            {error && (
              <p role="alert" className="notice">
                {error}
              </p>
            )}
            <button disabled={busy} className="primary-btn" type="submit">
              {busy ? "جارٍ التحقق..." : "دخول"}
            </button>
          </form>
        </DraggableDialog>
      )}
      {windows.map((w) => {
        const title = `المصروفات والإيرادات — ${months[Number(w.period.slice(5)) - 1]} ${w.period.slice(0, 4)}`;
        return (
          <DraggableDialog
            key={w.period}
            title={<h2>{title}</h2>}
            ariaLabel={title}
            dialogClassName="finance-month-window"
            headClassName="finance-window-head"
            windowControls
            minimizedLabel={title}
            defaultSize={{ w: 1100, h: 750 }}
            frontSignal={w.front}
            suspended={!unlocked}
            onClose={() =>
              setWindows((ws) => ws.filter((x) => x.period !== w.period))
            }
          >
            <div
              className="finance-main-tabs"
              role="tablist"
              aria-label="الحسابات المالية"
            >
              {["الحركات المالية", "حساب يومية العامل", "يومية المورد", ...(SHOW_ORDER_PROFIT && isMaster ? ["ربح الأوردرات"] : [])].map(
                (name, i) => (
                  <button
                    key={name}
                    role="tab"
                    aria-selected={w.tab === i}
                    onClick={() =>
                      setWindows((ws) =>
                        ws.map((x) =>
                          x.period === w.period
                            ? {
                                ...x,
                                tab: i,
                                supplierOpened: x.supplierOpened || i === 2,
                              }
                            : x,
                        ),
                      )
                    }
                  >
                    {name}
                  </button>
                ),
              )}
            </div>
            <div className="finance-window-content">
              <div hidden={w.tab !== 0} role="tabpanel">
                {renderTransactions(w.period, status?.permissions ?? [])}
              </div>
              <div hidden={w.tab !== 1} role="tabpanel">
                {status?.permissions?.includes("salaries.view") ? (
                  <WorkerLedgerPage period={w.period} permissions={status.permissions} isMaster={isMaster} />
                ) : (
                  <p className="notice">ليس لديك صلاحية عرض حسابات العمال</p>
                )}
              </div>
              {SHOW_ORDER_PROFIT && isMaster && w.tab === 3 && (
                <div role="tabpanel"><OrderProfit period={w.period} /></div>
              )}
              <div hidden={w.tab !== 2} role="tabpanel">
                {w.supplierOpened && (
                  <SupplierLedgerPage
                    period={w.period}
                    permissions={status?.permissions ?? []}
                    onOrderClick={onOrderClick}
                  />
                )}
              </div>
            </div>
          </DraggableDialog>
        );
      })}
    </div>
  );
}
