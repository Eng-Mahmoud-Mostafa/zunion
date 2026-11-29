import { useLayoutEffect, useRef, useState, type MouseEventHandler } from "react";
import { createPortal } from "react-dom";
import { Minus, Square, Copy, X } from "lucide-react";

/** Window chrome for legacy dialogs; their form and close handlers stay mounted. */
export function PopupWindowControls({ onClose }: { onClose: MouseEventHandler<HTMLButtonElement> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"normal" | "maximized" | "minimized">("normal");
  const previous = useRef<"normal" | "maximized">("normal");
  const [title, setTitle] = useState("نافذة");
  useLayoutEffect(() => {
    const host = ref.current?.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]');
    if (!host) return;
    host.classList.add("popup-window-host");
    host.dataset.windowMode = mode;
    setTitle(host.getAttribute("aria-label") || host.querySelector("h2, h3")?.textContent || "نافذة");
    const overlay = host.parentElement;
    const isOverlay = overlay && /overlay|backdrop|preview-layer/.test(overlay.className);
    if (mode === "minimized" && isOverlay) overlay.classList.add("popup-overlay-minimized");
    return () => {
      host.classList.remove("popup-window-host");
      delete host.dataset.windowMode;
      if (isOverlay) overlay.classList.remove("popup-overlay-minimized");
    };
  }, [mode]);
  const restore = () => setMode(previous.current);
  return <>
    <div ref={ref} className="popup-window-controls dd-controls" data-no-drag onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <button type="button" className="dd-ctrl" aria-label="تصغير" title="تصغير" onClick={() => { previous.current = mode === "maximized" ? "maximized" : "normal"; setMode("minimized"); }}><Minus size={16} /></button>
      <button type="button" className="dd-ctrl" aria-label={mode === "maximized" ? "استعادة الحجم" : "تكبير"} title={mode === "maximized" ? "استعادة الحجم" : "تكبير"} onClick={() => setMode(mode === "maximized" ? "normal" : "maximized")}>{mode === "maximized" ? <Copy size={15} /> : <Square size={15} />}</button>
      <button type="button" className="dd-ctrl dd-ctrl-close" aria-label="إغلاق" title="إغلاق" onClick={onClose}><X size={16} /></button>
    </div>
    {mode === "minimized" && createPortal(<div className="popup-minimized-bar" onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}><button type="button" onClick={restore} aria-label={`استعادة ${title}`}>{title}</button><button type="button" onClick={onClose} aria-label="إغلاق"><X size={16} /></button></div>, document.body)}
  </>;
}
