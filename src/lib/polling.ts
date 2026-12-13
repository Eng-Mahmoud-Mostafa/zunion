/**
 * Polling that respects the database operation budget: every request here costs
 * several Prisma Postgres operations, so nothing runs while the tab is hidden,
 * an untouched screen slows to a fifth of the rate, and requests never overlap.
 * Returning to the tab refreshes immediately when the data is stale.
 */
const IDLE_AFTER_MS = 3 * 60_000;
const IDLE_SLOWDOWN = 5;
const CATCH_UP_MS = 15_000;

let lastActivity = Date.now();
const wakers = new Set<() => void>();

function activity() {
  const wasIdle = Date.now() - lastActivity > IDLE_AFTER_MS;
  lastActivity = Date.now();
  if (wasIdle) wakers.forEach((wake) => wake());
}

if (typeof window !== "undefined") {
  for (const type of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]) {
    window.addEventListener(type, activity, { passive: true, capture: true });
  }
}

/** Calls `task` roughly every `intervalMs`; the caller performs the initial load. */
export function pollWhileVisible(task: () => unknown, intervalMs: number): () => void {
  let lastRun = Date.now();
  let running = false;
  const run = async () => {
    if (running || document.visibilityState === "hidden") return;
    running = true;
    lastRun = Date.now();
    try { await task(); } catch { /* the next tick retries */ } finally { running = false; }
  };
  const tick = () => {
    const idle = Date.now() - lastActivity > IDLE_AFTER_MS;
    if (idle && Date.now() - lastRun < intervalMs * IDLE_SLOWDOWN - 500) return;
    void run();
  };
  const wake = () => {
    if (Date.now() - lastRun >= Math.min(intervalMs, CATCH_UP_MS)) void run();
  };
  const timer = window.setInterval(tick, intervalMs);
  wakers.add(wake);
  window.addEventListener("focus", wake);
  document.addEventListener("visibilitychange", wake);
  return () => {
    window.clearInterval(timer);
    wakers.delete(wake);
    window.removeEventListener("focus", wake);
    document.removeEventListener("visibilitychange", wake);
  };
}
