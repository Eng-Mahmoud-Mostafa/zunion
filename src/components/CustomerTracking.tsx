import { useEffect, useState } from "react";
import { Link2, MessageCircle } from "lucide-react";

type TrackingLink = { path: string; whatsapp: string | null; customerCode: string };

/** Manual "send the customer the status page link" buttons on an order. */
export default function CustomerTracking({ orderId, orderNumber, customerName }: { orderId: string; orderNumber: string; customerName: string }) {
  const [link, setLink] = useState<TrackingLink | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLink(null);
    setCopied(false);
    // Fetched up front so that sending is a plain link the browser never blocks.
    fetch(`/api/orders/${encodeURIComponent(orderId)}/tracking-link`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: TrackingLink | null) => { if (active && data?.path) setLink(data); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [orderId]);

  if (!link) return null;
  const url = `${window.location.origin}${link.path}`;
  const message = [
    `أهلاً ${customerName}،`,
    "تقدر تعرف أوردرك جاهز ولا لسه من الرابط ده:",
    url,
    `رقم الأوردر: ${orderNumber}`,
    link.customerCode ? `رقم العميل: ${link.customerCode}` : "",
    "Zunion",
  ].filter(Boolean).join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt("انسخ الرابط", url);
    }
  }

  return (
    <>
      <a className="primary-btn nf-btn" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${link.whatsapp ?? ""}?text=${encodeURIComponent(message)}`}>
        <MessageCircle size={16} /> إرسال للعميل واتساب
      </a>
      <button type="button" className="primary-btn nf-btn" onClick={() => void copy()}>
        <Link2 size={16} /> {copied ? "تم بحمد الله النسخ" : "نسخ رابط المتابعة"}
      </button>
    </>
  );
}
