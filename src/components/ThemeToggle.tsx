import { useState } from "react";
import { Moon, Sun } from "lucide-react";

const KEY = "zunion-theme";

/** Applies the theme chosen on this device; light unless dark was picked. */
export function applySavedTheme() {
  let saved = "";
  try { saved = localStorage.getItem(KEY) ?? ""; } catch { /* storage blocked: stay light */ }
  document.documentElement.dataset.theme = saved === "dark" ? "dark" : "light";
}

export default function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  function toggle() {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch { /* the choice lasts until reload */ }
    setDark(!dark);
  }
  const label = dark ? "الوضع الفاتح" : "الوضع الداكن";
  return (
    <button type="button" className="topbar-bell theme-toggle" aria-label={label} title={label} aria-pressed={dark} onClick={toggle}>
      {dark ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  );
}
