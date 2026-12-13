import { useState } from "react";
import { Lock } from "lucide-react";
import { DraggableDialog } from "./DraggableDialog";

/**
 * Password prompt for the finance maintenance lock, for pages outside the
 * finance workspace. The server still decides; this only sends the password.
 */
export function MaintenanceUnlock({ onUnlocked }: { onUnlocked: () => void }) {
  const [open, setOpen] = useState(true);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/finance/maintenance/unlock", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) throw new Error(data.message || "تعذر فتح الصيانة");
      setPassword("");
      onUnlocked();
    } catch (failure) {
      setPassword("");
      setError(failure instanceof Error ? failure.message : "تعذر الاتصال بالخادم");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="cl-notice bad" role="alert">
        <Lock size={16} aria-hidden="true" /> حسابات العملاء مقفلة بكلمة مرور الصيانة{" "}
        <button type="button" className="primary-btn" onClick={() => setOpen(true)}>
          إدخال كلمة المرور
        </button>
      </div>
      {open && (
        <DraggableDialog
          modal
          portal
          dialogClassName="finance-lock-dialog"
          overlayClassName="finance-lock-overlay"
          headClassName="finance-window-head"
          title={<h2><Lock size={20} /> كلمة مرور الصيانة</h2>}
          ariaLabel="كلمة مرور الصيانة"
          onClose={() => { setOpen(false); setPassword(""); }}
        >
          <form className="stack" dir="rtl" onSubmit={unlock}>
            <label>
              أدخل كلمة مرور الصيانة
              <input autoFocus autoComplete="off" type="password" maxLength={128} value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} required />
            </label>
            {error && <p role="alert" className="notice">{error}</p>}
            <button disabled={busy} className="primary-btn" type="submit">{busy ? "جارٍ التحقق..." : "دخول"}</button>
          </form>
        </DraggableDialog>
      )}
    </>
  );
}
