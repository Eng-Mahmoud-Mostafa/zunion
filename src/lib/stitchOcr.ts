import { parseStitches } from "./stitches";

// One worker at a time keeps mobile memory bounded. Images stay in the browser.
let queue: Promise<unknown> = Promise.resolve();
const pending = new Map<string, Promise<number | null>>();
export function readStitches(src: string): Promise<number | null> {
  const existing = pending.get(src);
  if (existing) return existing;
  const task = recognizeStitches(src);
  pending.set(src,task);
  void task.finally(()=>pending.delete(src)).catch(()=>undefined);
  return task;
}
function recognizeStitches(src: string): Promise<number | null> {
  const task = queue.then(async () => {
    const {createWorker, PSM} = await import("tesseract.js");
    const base = new URL("/ocr-v1/", window.location.origin).href;
    let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
    let expired = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        (async () => {
          worker = await createWorker("eng", 1, {workerPath: base+"worker.min.js", corePath: base, langPath: base, workerBlobURL: false});
          if (expired) { await worker.terminate(); throw new Error("OCR timed out"); }
          const image = new Image();
          image.crossOrigin = "anonymous";
          image.src = src;
          await image.decode();
          const scale = Math.min(3, 2600 / Math.max(image.naturalWidth,image.naturalHeight));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(image.naturalWidth * scale);
          canvas.height = Math.round(image.naturalHeight * scale);
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Image processing unavailable");
          ctx.fillStyle = "white"; ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.drawImage(image,0,0,canvas.width,canvas.height);
          for (const mode of [PSM.AUTO, PSM.SPARSE_TEXT]) {
            await worker.setParameters({tessedit_pageseg_mode: mode});
            const {data} = await worker.recognize(canvas);
            const count = parseStitches(data.text);
            if (count !== null && data.confidence >= 60) return count;
          }
          return null;
        })(),
        new Promise<never>((_,reject) => { timeout=setTimeout(()=>reject(new Error("OCR timed out")),45000); }),
      ]);
    } finally {
      expired = true;
      clearTimeout(timeout);
      if (worker) await worker.terminate();
    }
  });
  queue = task.catch(()=>undefined);
  return task;
}
