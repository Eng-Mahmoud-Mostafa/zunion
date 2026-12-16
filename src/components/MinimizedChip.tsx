import { createPortal } from "react-dom";
import { Maximize2, X } from "lucide-react";

/** One taskbar at the bottom left holds every minimized window, side by side. */
function dock() {
  let node = document.getElementById("window-dock");
  if (!node) {
    node = document.createElement("div");
    node.id = "window-dock";
    document.body.appendChild(node);
  }
  return node;
}

export function MinimizedChip({ title, onRestore, onClose, closeDisabled }: { title: string; onRestore: () => void; onClose: () => void; closeDisabled?: boolean }) {
  return createPortal(
    <div className="popup-minimized-bar" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
      <button type="button" className="chip-restore" onClick={onRestore} title={`استعادة ${title}`} aria-label={`استعادة ${title}`}>
        <Maximize2 size={15} aria-hidden="true" />
        <span>{title}</span>
      </button>
      <button type="button" className="chip-close" onClick={onClose} disabled={closeDisabled} title="إغلاق" aria-label={`إغلاق ${title}`}>
        <X size={16} />
      </button>
    </div>,
    dock(),
  );
}
