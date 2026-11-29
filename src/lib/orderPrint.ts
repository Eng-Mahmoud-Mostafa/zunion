export type OrderPrintItem = { method: string; workOrderImage?: string; logoImage?: string };
export type OrderPrintData = {
  order_number: string; client_name: string; client_code: string; source_person: string;
  created_at: string; delivery_date: string; order_type: string; color?: string;
  quantity: number; details: string; operationItems?: OrderPrintItem[]; operationMethods?: string[];
};

const escape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]!));
const date = (value: string) => {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value || "—";
};

/** The same A4 print document is used by order forms, lists, and details. */
export function buildOrderPrintHtml(order: OrderPrintData, qr: string): string {
  const items: OrderPrintItem[] = order.operationItems?.length ? order.operationItems : (order.operationMethods || []).map(method => ({method}));
  const operations = items.filter(item => item.method.trim() || item.workOrderImage || item.logoImage);
  // A separate sheet per attachment gives wide screenshots the full A4 width.
  const pages = operations.flatMap((item, methodIndex) => {
    const photos: OrderPrintItem[] = [];
    if (item.workOrderImage) photos.push({method: item.method, workOrderImage: item.workOrderImage});
    if (item.logoImage) photos.push({method: item.method, logoImage: item.logoImage});
    return (photos.length ? photos : [item]).map(operation => ({operation, methodIndex}));
  });
  const field = (label: string, value: unknown) => `<div class="field"><b>${escape(label)}</b><span>${escape(value || "—")}</span></div>`;
  const picture = (src: string | undefined, label: string) => src ? `<figure><figcaption>${label}</figcaption><img src="${escape(src)}" alt="${label}" onerror="this.replaceWith(Object.assign(document.createElement('p'),{textContent:'تعذر تحميل الصورة'}))" /></figure>` : "";
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>أوردر ${escape(order.order_number)}</title><style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: white; color: #111; font-family: Tahoma, Arial, sans-serif; }
    .toolbar { display: flex; gap: 12px; align-items: center; padding: 12px; background: #eef1f4; }
    .toolbar button { background: #ed1525; color: white; border: 0; padding: 9px 20px; border-radius: 6px; cursor: pointer; font: inherit; }
    .toolbar button:disabled { opacity: .5; }
    .sheet { width: 190mm; margin: 12px auto; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 8mm; border-bottom: 1px solid black; padding-bottom: 3mm; margin-bottom: 3mm; }
    header h1 { font-size: 20pt; margin: 0; }
    .order-number { direction: ltr; unicode-bidi: isolate; display: inline-block; }
    .qr { width: 18mm; height: 18mm; object-fit: contain; }
    .fields { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 2mm; }
    .field { border: 1px solid #555; padding: 1mm 3mm; border-radius: 1mm; min-width: 0; }
    .field b { display: block; font-size: 9pt; margin-bottom: 1mm; }
    .field span { font-size: 11pt; overflow-wrap: anywhere; }
    .details { margin: 2mm 0; border: 1px solid #555; padding: 2mm; }
    h2 { margin: 0 0 2mm; font-size: 12pt; }
    .details p { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 11pt; line-height: 1.5; margin: 0; }
    .operations { display: grid; grid-template-columns: minmax(0,1fr); gap: 3mm; margin-top: 3mm; }
    .operation { border: 1px solid #555; padding: 3mm; min-width: 0; break-inside: avoid; page-break-inside: avoid; }
    .operation h2 { overflow-wrap: anywhere; }
    .pictures { display: grid; grid-template-columns: minmax(0,1fr); gap: 3mm; }
    figure { flex: 1; min-width: 0; margin: 0; text-align: center; }
    figcaption { font-size: 9pt; margin: 0 0 2mm; font-weight: bold; }
    figure img { display: block; width: 100%; height: auto; max-height: 175mm; object-fit: contain; }
    .pictures:has(figure:only-child) img { max-height: 175mm; }
    .operation p { font-size: 10pt; margin: 0; }
    @media screen { body { background: #e5e7eb; } .sheet { background: white; padding: 10mm; width: 210mm; min-height: 297mm; box-shadow: 0 2px 12px #0002; } }
    @media print { .toolbar { display: none; } .sheet { width: auto; margin: 0; } header, .field { break-inside: avoid; } .sheet + .sheet { break-before: page; page-break-before: always; } }
  </style></head><body><div class="toolbar"><button id="print-button" disabled onclick="window.print()">طباعة A4</button><span id="print-status">جارٍ تجهيز الصور…</span></div>
  ${Array.from({length: Math.max(1, pages.length)}, (_, pageIndex) => {
    const page = pages[pageIndex];
    const pageOperations = page ? [page.operation] : [];
    return `<main class="sheet"><header><div><h1>أوردر <span class="order-number">${escape(order.order_number || "—")}</span></h1></div>${qr ? `<img class="qr" src="${escape(qr)}" alt="QR">` : ""}</header>
  <section class="fields">${field("تاريخ عمل الأوردر",date(order.created_at))}${field("تاريخ التسليم",date(order.delivery_date))}${field("نوع الأوردر",order.order_type)}${field("اسم العميل",order.client_name)}${field("كود العميل",order.client_code)}${field("طرف",order.source_person)}${field("اللون",order.color)}${field("العدد",order.quantity)}</section>
  ${pageIndex === 0 ? `<section class="details"><h2>التفاصيل</h2><p>${escape(order.details || "—")}</p></section>` : ""}
  ${pageOperations.length ? `<section class="operations">${pageOperations.map((item,index) => `<article class="operation"><h2>طريقة التشغيل ${(page?.methodIndex ?? index) + 1}: ${escape(item.method || "—")}</h2><div class="pictures">${picture(item.workOrderImage,"أمر الشغل")}${picture(item.logoImage,"أمر اللوجو")}</div></article>`).join("")}</section>` : ""}</main>`;
  }).join("")}
  <script>window.printReady=Promise.all([document.fonts.ready,...Array.from(document.images).map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});setTimeout(resolve,15000)}))]).then(()=>{document.getElementById('print-button').disabled=false;document.getElementById('print-status').textContent='A4 · 210 × 297 مم';});</script></body></html>`;
}
