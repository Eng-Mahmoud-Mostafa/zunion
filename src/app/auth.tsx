import { useRef, useState } from "react";
import { Eye, EyeOff, Loader2, Lock, LogIn, User } from "lucide-react";
import { LoginShell } from "../components/LoginShell";
import { ManagedUser, Role, Session, addAudit, isLocalHost, loadManagedUsers, localUsers, managedUsersKey, useServerAuth } from "./shared";

export const sessionKey = "zunion-local-session";

export const localPasswordsKey = "zunion-local-passwords-v1";

export const resetCodeKey = "zunion-local-reset-v1";

export function saveManagedUsers(users: ManagedUser[]) {
  localStorage.setItem(managedUsersKey, JSON.stringify(users));
}

export function loadLocalPasswords(): Record<string, { password: string; mustChangePassword: boolean }> {
  try {
    return JSON.parse(localStorage.getItem(localPasswordsKey) || "{}") as Record<string, { password: string; mustChangePassword: boolean }>;
  } catch {
    localStorage.removeItem(localPasswordsKey);
    return {};
  }
}

export function getLocalUser(username: string) {
  const managed = loadManagedUsers().find((user) => user.username === username);
  if (managed) return {
    fullName: managed.fullName,
    role: managed.role as Role,
    password: managed.password,
    email: managed.email,
    mustChangePassword: false,
    status: managed.status,
  };
  const base = localUsers[username];
  if (!base) return null;
  const saved = loadLocalPasswords()[username];
  return {
    ...base,
    password: saved?.password || base.password,
    mustChangePassword: false,
  };
}

export function saveLocalPassword(username: string, password: string) {
  const current = loadLocalPasswords();
  localStorage.setItem(localPasswordsKey, JSON.stringify({
    ...current,
    [username]: { password, mustChangePassword: false },
  }));
  const users = loadManagedUsers();
  saveManagedUsers(users.map((user) => user.username === username ? { ...user, password, mustChangePassword: false } : user));
}

export function loadResetCode(): { email: string; code: string; expiresAt: number } | null {
  try {
    return JSON.parse(localStorage.getItem(resetCodeKey) || "null") as { email: string; code: string; expiresAt: number } | null;
  } catch {
    return null;
  }
}

export function localUsernameByEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  for (const user of loadManagedUsers()) {
    if (user.email.toLowerCase() === normalized || user.username.toLowerCase() === normalized || `${user.username}@zunion.local`.toLowerCase() === normalized) return user.username;
  }
  for (const username of Object.keys(localUsers)) {
    const user = localUsers[username];
    if (user.email.toLowerCase() === normalized || username.toLowerCase() === normalized || `${username}@zunion.local`.toLowerCase() === normalized) return username;
  }
  return null;
}

export function apiErrorMessage(payload: Record<string, unknown>, fallback: string) {
  return String(payload.error || payload.message || payload.details || fallback);
}

export function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [stayLoggedIn, setStayLoggedIn] = useState(true);
  const [message, setMessage] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetStep, setResetStep] = useState<"email" | "code" | "newPassword" | null>(null);
  const [resetEmail, setResetEmail] = useState("");
  const [resetCodeInput, setResetCodeInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  // A ref (not state) so two rapid clicks/Enter presses cannot both pass the guard before React re-renders.
  const loginLock = useRef(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loginLock.current) return;
    const normalizedUsername = username.trim().toLowerCase();
    if (!normalizedUsername || !password) return setMessage("اكتب اسم المستخدم وكلمة المرور.");
    if (useServerAuth || !isLocalHost) {
      setMessage("");
      loginLock.current = true;
      setLoggingIn(true);
      try {
        const response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ username: normalizedUsername, password, stayLoggedIn }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiErrorMessage(payload, "اسم المستخدم أو كلمة المرور غير صحيحة."));
        const session = { ...(payload.session as Session), mustChangePassword: Boolean(payload.mustChangePassword) };
        localStorage.setItem(sessionKey, JSON.stringify(session));
        addAudit(session, "LOGIN", "auth", undefined, undefined, { username: normalizedUsername, role: session.role });
        onLogin(session);
        return;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "تعذر تسجيل الدخول.");
        loginLock.current = false;
        setLoggingIn(false);
        return;
      }
    }
    const user = getLocalUser(normalizedUsername);
    if (!user || user.status === "inactive" || user.password !== password) return setMessage("اسم المستخدم أو كلمة المرور غير صحيحة.");
    const expiresAt = new Date(Date.now() + (stayLoggedIn ? 14 * 24 : 8) * 60 * 60 * 1000).toISOString();
    const session = { email: user.email, username: normalizedUsername, fullName: user.fullName, role: user.role, loggedInAt: new Date().toISOString(), expiresAt, mustChangePassword: false };
    localStorage.setItem(sessionKey, JSON.stringify(session));
    saveManagedUsers(loadManagedUsers().map((item) => item.username === normalizedUsername ? { ...item, lastLoginAt: new Date().toISOString() } : item));
    addAudit(session, "LOGIN", "auth", undefined, undefined, { username: normalizedUsername, role: user.role });
    onLogin(session);
  }

  async function forgotPassword(event: React.FormEvent) {
    event.preventDefault();
    // The recovery identifier is the username; the code goes to the admin mailbox, never to the user.
    const email = resetEmail.trim().toLowerCase();
    if (!email) return setMessage("اكتب اسم المستخدم أولا.");
    if (useServerAuth || !isLocalHost) {
      try {
        setMessage("جار إرسال كود التحقق إلى بريد المسؤول...");
        const response = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: email }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiErrorMessage(payload, "تعذر إرسال كود التحقق حالياً"));
        setResetStep("code");
        setResetCodeInput("");
        setMessage(payload.devCode ? `كود التحقق التجريبي: ${payload.devCode}` : "تم بحمد الله إرسال كود التحقق إلى بريد المسؤول. اطلب الكود من المسؤول وأدخله هنا. الكود صالح لمدة 10 دقائق.");
        return;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "تعذر إرسال كود التحقق حالياً");
        return;
      }
    }
    const localUsername = getLocalUser(email) ? email : localUsernameByEmail(email);
    if (!localUsername) {
      setResetStep("code");
      setResetCodeInput("");
      setMessage("تم بحمد الله إرسال كود التحقق إلى بريد المسؤول. اطلب الكود من المسؤول وأدخله هنا. الكود صالح لمدة 10 دقائق.");
      return;
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    localStorage.setItem(resetCodeKey, JSON.stringify({ email, code, expiresAt: Date.now() + 10 * 60 * 1000 }));
    setResetStep("code");
    setResetCodeInput("");
    setMessage(`كود التحقق المحلي: ${code}`);
  }

  async function submitResetCode(event: React.FormEvent) {
    event.preventDefault();
    const email = resetEmail.trim().toLowerCase();
    const code = resetCodeInput.trim();
    if (!email || !code) return setMessage("اكتب كود التحقق.");
    if (useServerAuth || !isLocalHost) {
      try {
        setMessage("جار التحقق من الكود...");
        const response = await fetch("/api/auth/verify-reset-code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: email, code }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiErrorMessage(payload, "كود التحقق غير صحيح أو انتهت صلاحيته."));
        setResetStep("newPassword");
        setMessage("");
        return;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "كود التحقق غير صحيح أو انتهت صلاحيته.");
        return;
      }
    }
    const stored = loadResetCode();
    if (!stored || stored.email !== email || stored.code !== code) return setMessage("كود التحقق غير صحيح.");
    if (Date.now() > stored.expiresAt) return setMessage("انتهت صلاحية الكود. اطلب كودا جديدا.");
    setResetStep("newPassword");
    setMessage("");
  }

  async function submitResetPassword(event: React.FormEvent) {
    event.preventDefault();
    const email = resetEmail.trim().toLowerCase();
    const code = resetCodeInput.trim();
    if (newPassword.length < 4) return setMessage("كلمة المرور الجديدة يجب ألا تقل عن 4 أحرف.");
    if (newPassword !== confirmPassword) return setMessage("تأكيد كلمة المرور غير مطابق.");
    if (useServerAuth || !isLocalHost) {
      try {
        setMessage("جار حفظ كلمة المرور الجديدة...");
        const response = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: email, code, newPassword }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiErrorMessage(payload, "تعذر تغيير كلمة المرور. حاول مرة أخرى"));
        finishReset("تم تغيير كلمة المرور بحمد الله. يمكنك تسجيل الدخول الآن.");
        return;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "تعذر الاتصال بالخادم. حاول مرة أخرى");
        return;
      }
    }
    const stored = loadResetCode();
    if (!stored || stored.email !== email || stored.code !== code || Date.now() > stored.expiresAt) return setMessage("كود التحقق غير صالح أو انتهت صلاحيته. أعد طلب الكود.");
    const localUsername = getLocalUser(email) ? email : localUsernameByEmail(email);
    if (!localUsername) return setMessage("اسم المستخدم غير مسجل في النظام.");
    saveLocalPassword(localUsername, newPassword);
    localStorage.removeItem(resetCodeKey);
    addAudit(null, "PASSWORD_RESET", "auth", undefined, undefined, { email });
    finishReset("تم تغيير كلمة المرور بحمد الله. يمكنك تسجيل الدخول الآن.");
  }

  function finishReset(successMessage: string) {
    setPassword(newPassword);
    setNewPassword("");
    setConfirmPassword("");
    setResetCodeInput("");
    setResetEmail("");
    setResetStep(null);
    setMessage(successMessage);
  }

  if (resetStep === "email") {
    return (
      <LoginShell compact onSubmit={forgotPassword}>
          <h1 className="zl-step-title">استعادة كلمة المرور</h1>
          <p className="zl-step-sub">اكتب اسم المستخدم فقط. سيتم إرسال كود تحقق مكوّن من 6 أرقام إلى بريد المسؤول (وليس إلى بريدك)، ثم تدخل الكود في الخطوة التالية. الكود صالح لمدة 10 دقائق.</p>
          <label className="zl-plain-label">اسم المستخدم</label>
          <input value={resetEmail} className="zl-plain-input" onChange={(event) => setResetEmail(event.target.value)} type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="اسم المستخدم" />
          {message && <div className={`zl-notice${/^(تم |إذا كان|كود التحقق|جار)/.test(message) ? " zl-notice-info" : ""}`} role="alert">{message}</div>}
          <button className="zl-btn" type="submit">إرسال كود التحقق</button>
          <button className="zl-btn-ghost" type="button" onClick={() => { setResetStep(null); setResetEmail(""); setMessage(""); }}>العودة لتسجيل الدخول</button>
      </LoginShell>
    );
  }

  if (resetStep === "code") {
    return (
      <LoginShell compact onSubmit={submitResetCode}>
          <h1 className="zl-step-title">كود التحقق</h1>
          <p className="zl-step-sub">تم بحمد الله إرسال كود التحقق إلى بريد المسؤول. اطلب الكود من المسؤول ثم أدخل الكود المكوّن من 6 أرقام هنا للمستخدم: <strong>{resetEmail}</strong></p>
          <label className="zl-plain-label">كود التحقق</label>
          <input value={resetCodeInput} className="zl-plain-input" onChange={(event) => setResetCodeInput(event.target.value)} inputMode="numeric" maxLength={6} autoComplete="one-time-code" />
          {message && <div className={`zl-notice${/^(تم |إذا كان|كود التحقق|جار)/.test(message) ? " zl-notice-info" : ""}`} role="alert">{message}</div>}
          <button className="zl-btn" type="submit">تحقق من الكود</button>
          <button className="zl-btn-ghost" type="button" onClick={forgotPassword}>إعادة إرسال الكود</button>
          <button className="zl-btn-ghost" type="button" onClick={() => { setResetStep(null); setResetEmail(""); setResetCodeInput(""); setMessage(""); }}>العودة لتسجيل الدخول</button>
      </LoginShell>
    );
  }

  if (resetStep === "newPassword") {
    return (
      <LoginShell compact onSubmit={submitResetPassword}>
          <h1 className="zl-step-title">كلمة مرور جديدة</h1>
          <p className="zl-step-sub">اختر كلمة مرور جديدة لا تقل عن 4 أحرف.</p>
          <label className="zl-plain-label">كلمة المرور الجديدة</label>
          <input value={newPassword} className="zl-plain-input" onChange={(event) => setNewPassword(event.target.value)} type="password" autoComplete="new-password" />
          <label className="zl-plain-label">تأكيد كلمة المرور الجديدة</label>
          <input value={confirmPassword} className="zl-plain-input" onChange={(event) => setConfirmPassword(event.target.value)} type="password" autoComplete="new-password" />
          {message && <div className={`zl-notice${/^(تم |إذا كان|كود التحقق|جار)/.test(message) ? " zl-notice-info" : ""}`} role="alert">{message}</div>}
          <button className="zl-btn" type="submit">حفظ كلمة المرور</button>
          <button className="zl-btn-ghost" type="button" onClick={() => { setResetStep("code"); setNewPassword(""); setConfirmPassword(""); setMessage(""); }}>رجوع</button>
      </LoginShell>
    );
  }

  return (
    <LoginShell onSubmit={submit}>
      <div className="zl-title" dir="rtl">
        <span className="zl-title-line" aria-hidden="true" />
        <h1>مرحباً بك في Zunion</h1>
        <span className="zl-title-line" aria-hidden="true" />
      </div>
      <p className="zl-sub">نظام إدارة المصنع والأوردرات</p>

      <div className="zl-field">
        <label className="zl-sr" htmlFor="zl-username">اسم المستخدم</label>
        <span className="zl-icon zl-icon-end" aria-hidden="true"><User size={22} /></span>
        <input id="zl-username" className="zl-input" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" placeholder="اسم المستخدم" autoCapitalize="none" spellCheck={false} disabled={loggingIn} />
      </div>
      <div className="zl-field">
        <label className="zl-sr" htmlFor="zl-password">كلمة المرور</label>
        <span className="zl-icon zl-icon-end" aria-hidden="true"><Lock size={22} /></span>
        <input id="zl-password" className="zl-input zl-input-password" value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="كلمة المرور" disabled={loggingIn} />
        <button type="button" className="zl-eye" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} aria-pressed={showPassword}>
          {showPassword ? <EyeOff size={22} /> : <Eye size={22} />}
        </button>
      </div>

      <div className="zl-row">
        <label className="zl-check">
          <input type="checkbox" checked={stayLoggedIn} onChange={(event) => setStayLoggedIn(event.target.checked)} disabled={loggingIn} />
          <span>تذكرني لمدة 14 يوم</span>
        </label>
        <button type="button" className="zl-link" onClick={() => { setResetStep("email"); setResetEmail(username.trim().toLowerCase()); setMessage(""); }}>نسيت كلمة المرور؟</button>
      </div>

      {message && <div className={`zl-notice${/^(تم |إذا كان|كود التحقق|جار)/.test(message) ? " zl-notice-info" : ""}`} role="alert">{message}</div>}
      <button className="zl-btn zl-btn-login" type="submit" disabled={loggingIn} aria-busy={loggingIn}>
        {loggingIn ? <Loader2 size={24} className="zl-spin-static" aria-hidden="true" /> : <LogIn size={24} aria-hidden="true" />}
        <span>{loggingIn ? "جار تسجيل الدخول..." : "تسجيل الدخول"}</span>
      </button>
    </LoginShell>
  );
}

export function OptionalPasswordChangePanel({ session, onChanged }: { session: Session; onChanged?: (session: Session) => void }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const username = session.username || "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (newPassword.trim() !== newPassword || newPassword.trim().length < 4) return setMessage("كلمة المرور الجديدة يجب أن تكون 4 أحرف على الأقل");
    if (newPassword !== confirmPassword) return setMessage("كلمتا المرور غير متطابقتين");

    if (useServerAuth || !isLocalHost) {
      try {
        const response = await fetch("/api/auth/mandatory-change-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiErrorMessage(payload, "تعذر تغيير كلمة المرور حالياً. حاول مرة أخرى"));
        const nextSession = { ...(payload.session as Session), mustChangePassword: false };
        localStorage.setItem(sessionKey, JSON.stringify(nextSession));
        onChanged?.(nextSession);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setMessage("تم تغيير كلمة المرور بحمد الله");
        return;
      } catch (error) {
        return setMessage(error instanceof Error ? error.message : "تعذر الاتصال بالخادم. حاول مرة أخرى");
      }
    }

    const user = getLocalUser(username);
    if (!user || user.password !== currentPassword) return setMessage("كلمة المرور الحالية غير صحيحة");
    saveLocalPassword(username, newPassword);
    const nextSession = { ...session, mustChangePassword: false };
    localStorage.setItem(sessionKey, JSON.stringify(nextSession));
    addAudit(nextSession, "PASSWORD_CHANGED", "auth", username, undefined, { username });
    onChanged?.(nextSession);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setMessage("تم تغيير كلمة المرور بحمد الله");
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>تغيير كلمة المرور</h2>
        <span className="badge badge-gray">اختياري</span>
      </div>
      <form className="settings-form" onSubmit={submit}>
        <label>كلمة المرور الحالية</label>
        <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" />
        <label className="zl-plain-label">كلمة المرور الجديدة</label>
        <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" />
        <label className="zl-plain-label">تأكيد كلمة المرور الجديدة</label>
        <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" />
        {message && <div className={`zl-notice${/^(تم |إذا كان|كود التحقق|جار)/.test(message) ? " zl-notice-info" : ""}`} role="alert">{message}</div>}
        <button className="primary-btn">تغيير كلمة المرور</button>
      </form>
    </section>
  );
}
