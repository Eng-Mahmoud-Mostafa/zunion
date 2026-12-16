// One confirmation message for the whole app: it appears only after the server
// accepts a change, so no screen can add or delete something silently.

let timer: number | undefined;

export function showToast(message: string, tone: "success" | "error" = "success") {
  if (!message) return;
  let box = document.getElementById("app-toast");
  if (!box) {
    box = document.createElement("div");
    box.id = "app-toast";
    document.body.appendChild(box);
  }
  box.className = `ws-toast${tone === "error" ? " ws-toast-error" : ""}`;
  box.setAttribute("role", tone === "error" ? "alert" : "status");
  box.textContent = message;
  box.hidden = false;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { box.hidden = true; }, tone === "error" ? 6000 : 3500);
}

// Requests that are not the user saving something.
const quiet = /^\/api\/(auth|uploads|notifications|track|attendance\/preview|finance\/maintenance)(\/|$)/;

function messageFor(method: string, path: string) {
  if (method === "DELETE") return "تم الحذف بحمد الله";
  if (path.endsWith("/approve")) return "تمت الموافقة بحمد الله";
  if (path.endsWith("/reject")) return "تم الرفض بحمد الله";
  if (path.endsWith("/receive")) return "تم الاستلام بحمد الله";
  if (path.endsWith("/fulfill")) return "تم الشراء بحمد الله";
  if (path.endsWith("/transfer")) return "تم الترحيل بحمد الله";
  if (path.endsWith("/payments")) return "تم تسجيل الدفعة بحمد الله";
  if (method === "POST") return "تمت الإضافة بحمد الله";
  return "تم الحفظ بحمد الله";
}

export function installSuccessToasts() {
  const send = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const response = await send(input, init);
    const method = (init?.method ?? "GET").toUpperCase();
    const quietSave = Boolean((init as { quiet?: boolean } | undefined)?.quiet);
    if (response.ok && !quietSave && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.origin === window.location.origin && url.pathname.startsWith("/api/") && !quiet.test(url.pathname)) {
        showToast(messageFor(method, url.pathname));
      }
    }
    return response;
  };
}
