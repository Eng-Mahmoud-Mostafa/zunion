import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Factory,
  Scale,
  Wallet,
  Coins,
  Equal,
  Landmark,
  Plus,
  Receipt,
} from "lucide-react";
import { formatMoney } from "../utils/formatters";
import type { DbTransaction } from "../services/statsService";

const formatDateArabic = (date: string | null) =>
  date?.slice(0, 10).split("-").reverse().join("/") || "—";
export type FinancialDisplayRow = DbTransaction & {
  receipt_number?: string | null;
  from_name?: string | null;
  item_name?: string | null;
  quantity?: number | null;
  unit_price?: number | null;
  price?: number | null;
  payment_method?: string | null;
  party?: string | null;
};
type Props = {
  data: {
    incomeTotal: number;
    expenseTotal: number;
    netTotal: number;
    transactions: FinancialDisplayRow[];
    sources: Array<{ name: string; net: string }>;
  };
  period: string;
  canIncome: boolean;
  canExpense: boolean;
  onAdd: (kind: "إيراد" | "مصروف") => void;
  onOrderClick?: (id: string) => void;
  children?: ReactNode;
};
export function FinancialSummary({
  title,
  value,
  tone = "plain",
}: {
  title: string;
  value: number | null;
  tone?: "income" | "expense" | "net" | "plain";
}) {
  const Icon =
    tone === "income"
      ? ArrowUp
      : tone === "expense"
        ? ArrowDown
        : tone === "net"
          ? Equal
          : title.includes("الشغل")
            ? Factory
            : title.includes("الرصيد") || title.includes("صافي الحركة")
              ? Scale
              : title.includes("مصروفات المورد")
                ? Wallet
                : Coins;
  return (
    <div className={`fr-summary fr-summary-${tone}`}>
      <Icon aria-hidden="true" />
      <div>
        <span>{title}</span>
        <strong dir="ltr">
          {value === null ? "—" : `${formatMoney(value)} ج.م`}
        </strong>
      </div>
    </div>
  );
}
export function OrderReference({
  id,
  number,
  onOpen,
}: {
  id?: string | null;
  number?: string | number | null;
  onOpen?: (id: string) => void;
}) {
  return id && onOpen ? (
    <button type="button" className="fr-order-link" onClick={() => onOpen(id)}>
      {number || "فتح الأوردر"}
    </button>
  ) : (
    <>{number || "—"}</>
  );
}
export default function FinanceReferenceDashboard({
  data,
  period,
  canIncome,
  canExpense,
  onAdd,
  children,
}: Props) {
  const [category, setCategory] = useState("");
  const incomes = data.transactions.filter((r) =>
    ["income", "إيراد", "الإيراد", "الايراد"].includes(
      String(r.transaction_type),
    ),
  );
  const allExpenses = data.transactions.filter((r) =>
    ["expense", "مصروف", "مصروفات"].includes(String(r.transaction_type)),
  );
  const expenses = category
    ? allExpenses.filter((r) => r.expense_type === category)
    : allExpenses;
  const categories = [
    ...new Set([
      "شراء خامات",
      "سلف",
      "مكافآت",
      "مصاريف نثرية",
      ...allExpenses
        .map((r) => r.expense_type)
        .filter((name): name is string => !!name),
    ]),
  ];
  return (
    <div className="fr-dashboard" dir="rtl">
      <div className="fr-period-actions" aria-label="إجراءات الفترات المحاسبية">
        <span className="fr-period-caption">الفترة: {period}</span>
        <span>ترحيل الصافي</span>
        {[
          "فتح أسبوع جديد",
          "فتح شهر جديد",
          "فتح حساب ربع سنوي",
          "فتح حساب سنوي",
        ].map((label) => (
          <button
            key={label}
            type="button"
            disabled
            title="هذه العملية غير متاحة حتى التحقق من ربط الفترات والأرصدة الحالية"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="fr-summary-grid">
        <FinancialSummary
          title="إجمالي الإيرادات"
          value={data.incomeTotal}
          tone="income"
        />
        <FinancialSummary
          title="إجمالي المصروفات"
          value={data.expenseTotal}
          tone="expense"
        />
        <FinancialSummary title="صافي الدخل" value={data.netTotal} tone="net" />
      </div>
      <section className="fr-panel">
        <h3>
          <Coins />
          صافي مصادر الدفع
        </h3>
        <div className="fr-sources">
          {data.sources.map((source) => (
            <div className="fr-source" key={source.name}>
              <span>
                <Landmark aria-hidden="true" />
                {source.name}
              </span>
              <strong dir="ltr">{formatMoney(source.net)}</strong>
            </div>
          ))}
          {!data.sources.length && (
            <p className="fr-empty">
              لا توجد حركات مرتبطة بمصادر دفع في هذه الفترة
            </p>
          )}
        </div>
      </section>
      <div className="fr-financial-tables">
        <section className="fr-panel fr-revenues">
          <div className="fr-section-head">
            <h3>
              <Coins />
              الإيرادات
            </h3>
            {canIncome && (
              <button
                type="button"
                className="fr-primary"
                onClick={() => onAdd("إيراد")}
              >
                <Plus size={16} />
                إضافة إيراد
              </button>
            )}
          </div>
          <div className="fr-table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "التاريخ",
                    "رقم الإيصال",
                    "من",
                    "القيمة",
                    "طريقة الدفع",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {incomes.map((r) => (
                  <tr key={r.id}>
                    <td>{formatDateArabic(r.date)}</td>
                    <td>{r.receipt_number || "—"}</td>
                    <td>{r.from_name || r.customer_name || "—"}</td>
                    <td>{formatMoney(r.amount)}</td>
                    <td>{r.payment_method || r.account_destination || "—"}</td>
                  </tr>
                ))}
                {!incomes.length && (
                  <tr>
                    <td colSpan={5} className="fr-empty">
                      لا توجد إيرادات في الصفحة الحالية
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="fr-total">
            <b>إجمالي الفترة</b>
            <strong>{formatMoney(data.incomeTotal)}</strong>
          </div>
        </section>
        <section className="fr-panel fr-expenses">
          <div className="fr-section-head">
            <h3>
              <Receipt />
              المصروفات
            </h3>
            {canExpense && (
              <button
                type="button"
                className="fr-primary"
                onClick={() => onAdd("مصروف")}
              >
                <Plus size={16} />
                إضافة مصروف
              </button>
            )}
          </div>
          <div className="fr-categories">
            <span>نوع المصروف:</span>
            <button
              type="button"
              aria-pressed={!category}
              onClick={() => setCategory("")}
            >
              الكل
            </button>
            {categories.map((name) => (
              <button
                type="button"
                key={name}
                aria-pressed={category === name}
                onClick={() => setCategory(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="fr-table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "التاريخ",
                    "رقم الإيصال",
                    "نوع المصروف",
                    "الصنف",
                    "السعر",
                    "العدد",
                    "الإجمالي",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {expenses.map((r) => (
                  <tr key={r.id}>
                    <td>{formatDateArabic(r.date)}</td>
                    <td>{r.receipt_number || "—"}</td>
                    <td>{r.expense_type || "—"}</td>
                    <td>{r.item_name || r.description || "—"}</td>
                    <td>
                      {r.unit_price != null || r.price != null
                        ? formatMoney(r.unit_price ?? r.price)
                        : "—"}
                    </td>
                    <td>{r.quantity ?? "—"}</td>
                    <td>{formatMoney(r.amount)}</td>
                  </tr>
                ))}
                {!expenses.length && (
                  <tr>
                    <td colSpan={7} className="fr-empty">
                      لا توجد مصروفات مطابقة في الصفحة الحالية
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="fr-total">
            <b>إجمالي مصروفات الفترة</b>
            <strong>{formatMoney(data.expenseTotal)}</strong>
          </div>
        </section>
      </div>
      {children}
    </div>
  );
}
