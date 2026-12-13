export type OrderPrintItem = { method: string; workOrderImage?: string; logoImage?: string; stitches?: number; stitchesRead?: boolean };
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
  // Keep the work order and its illustration together on one landscape sheet.
  const pages = operations.map((operation, methodIndex) => ({operation, methodIndex}));
  const field = (label: string, value: unknown) => `<div class="field"><b>${escape(label)}</b><span>${escape(value || "—")}</span></div>`;
  const picture = (src: string | undefined, label: string, className: string) => src ? `<figure class="${className}"><img src="${escape(src)}" alt="${label}" onerror="this.replaceWith(Object.assign(document.createElement('p'),{textContent:'تعذر تحميل الصورة'}))" /></figure>` : "";
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>أوردر ${escape(order.order_number)}</title><style>
    @page { size: A4 landscape; margin: 6mm 6mm 10mm;
      @bottom-center { content: counter(page) " / " counter(pages); font-family: Arial, sans-serif; font-size: 9pt; direction: ltr; }
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: white; color: #111; font-family: Tahoma, Arial, sans-serif; }
    .toolbar { display: flex; gap: 12px; align-items: center; padding: 12px; background: #eef1f4; }
    .toolbar button { background: #ed1525; color: white; border: 0; padding: 9px 20px; border-radius: 6px; cursor: pointer; font: inherit; }
    .toolbar button:disabled { opacity: .5; }
    .sheet { width: 285mm; margin: 12px auto; }
    /* The worksheet gets two thirds of the page so its small figures stay readable. */
    .layout { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,2.2fr); gap: 3mm; }
    .layout.single { grid-template-columns: minmax(0,1fr); }
    .info { display: flex; flex-direction: column; min-width: 0; min-height: 191mm; }
    header { display: grid; grid-template-columns: 21mm minmax(0,1fr); align-items: center; gap: 4mm; margin-bottom: 2mm; }
    .header-main { min-width: 0; border-inline-start: .5mm solid #444; padding: 2mm 0; padding-inline-start: 4mm; }
    header h1 { font-size: 18pt; margin: 0; }
    .continuation { font-size: 13pt; font-weight: bold; margin-top: 2mm; }
    .screen-page-number { text-align: center; margin-top: 4mm; font-size: 10pt; }
    .order-number { direction: ltr; unicode-bidi: isolate; display: inline-block; }
    .qr { width: 21mm; height: 21mm; object-fit: contain; }
    .fields { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 1.5mm; }
    .layout.single .fields { grid-template-columns: repeat(4,minmax(0,1fr)); }
    .field { border: 1px solid #555; padding: 1mm 3mm; border-radius: 1.5mm; min-width: 0; }
    .field b { display: block; font-size: 8.5pt; margin-bottom: .5mm; }
    .field span { font-size: 10pt; overflow-wrap: anywhere; }
    .details { margin-top: 3mm; border-top: 1px solid #555; padding-top: 1.5mm; }
    h2 { margin: 0 0 1.5mm; font-size: 14pt; }
    .details p { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12pt; line-height: 1.5; margin: 0; }
    .operation { flex: 1; display: flex; flex-direction: column; min-width: 0; margin-top: 3mm; }
    .operation h2 { overflow-wrap: anywhere; }
    .operation p { font-size: 11pt; margin: 0 0 2mm; }
    figure { margin: 0; min-width: 0; text-align: center; break-inside: avoid; page-break-inside: avoid; }
    .illustration { flex: 1; min-height: 75mm; position: relative; border: 1px solid #555; border-radius: 3mm; overflow: hidden; }
    .illustration img { position: absolute; inset: 2mm; width: calc(100% - 4mm); height: calc(100% - 4mm); object-fit: contain; }
    .work-order { border-inline-start: 1px solid #888; padding-inline-start: 3mm; align-self: start; }
    .work-order img { display: block; width: 100%; height: 191mm; object-fit: contain; object-position: center top; }
    @media screen { body { background: #e5e7eb; } .sheet { background: white; padding: 6mm 6mm 10mm; width: 297mm; min-height: 210mm; box-shadow: 0 2px 12px #0002; } }
    @media print { .toolbar, .screen-page-number { display: none; } .sheet { width: auto; margin: 0; } header, .field { break-inside: avoid; } .sheet + .sheet { break-before: page; page-break-before: always; } }
  </style></head><body><div class="toolbar"><button id="print-button" disabled onclick="window.print()">طباعة A4</button><span id="print-status">جارٍ تجهيز الصور…</span></div>
  ${Array.from({length: Math.max(1, pages.length)}, (_, pageIndex) => {
    const page = pages[pageIndex];
    const pageOperations = page ? [page.operation] : [];
    const workOrder = picture(page?.operation.workOrderImage, "أمر الشغل", "work-order");
    return `<main class="sheet${pageIndex > 0 ? " continued" : ""}"><div class="layout${workOrder ? "" : " single"}"><div class="info"><header>${qr ? `<img class="qr" src="${escape(qr)}" alt="QR">` : "<span></span>"}<div class="header-main"><h1>اوردر رقم <span class="order-number">${escape(order.order_number || "—")}</span></h1>${pageIndex > 0 ? `<div class="continuation">استكمال</div>` : ""}</div></header>
  ${pageIndex === 0 ? `<section class="fields">${field("تاريخ عمل الأوردر",date(order.created_at))}${field("تاريخ التسليم",date(order.delivery_date))}${field("نوع الأوردر",order.order_type)}${field("طرف",order.source_person)}${field("اسم العميل",order.client_name)}${field("كود العميل",order.client_code)}${field("اللون",order.color)}${field("العدد",order.quantity)}</section><section class="details"><h2>التفاصيل</h2><p>${escape(order.details || "—")}</p></section>` : ""}
  ${pageOperations.map(item => `<article class="operation"><h2>طريقة التشغيل ${(page?.methodIndex ?? 0) + 1}: ${escape(item.method || "—")}</h2><p class="print-stitches"><b>عدد الغرز (Stitches):</b> <span dir="ltr">${item.stitches !== undefined ? escape(item.stitches.toLocaleString("en-US")) : "غير مقروء"}</span></p>${picture(item.logoImage,"شكل توضيحي","illustration")}</article>`).join("")}</div>${workOrder}</div><footer class="screen-page-number">صفحة ${pageIndex + 1} من ${Math.max(1, pages.length)}</footer></main>`;
  }).join("")}
  <script>window.printReady=Promise.all([document.fonts.ready,...Array.from(document.images).map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});setTimeout(resolve,15000)}))]).then(()=>{document.getElementById('print-button').disabled=false;document.getElementById('print-status').textContent='A4 أفقي · 297 × 210 مم';});</script></body></html>`;
}

/** Compact finishing label. A4 production printing remains a separate format. */
export function buildFinishingLabelHtml(order: OrderPrintData, qr: string): string {
  const field = (label: string, value: unknown, isDate = false) => `<div class="field${isDate ? " field-date" : ""}"><b>${escape(label)}</b><span${isDate ? ' dir="ltr"' : ""}>${escape(value ?? "—") || "—"}</span></div>`;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ليبل التشطيب ${escape(order.order_number)}</title><style>
    @page { size: 100mm 100mm; margin: 3mm; }
    * { box-sizing: border-box; }
    html,body { margin: 0; padding: 0; color: black; background: white; font-family: Tahoma,Arial,sans-serif; }
    .toolbar { display: flex; align-items: center; gap: 10px; padding: 10px; background: #eee; font-size: 12px; }
    button { background: #ed1525; border: 0; border-radius: 6px; padding: 8px 12px; color: white; cursor: pointer; }
    button:disabled { opacity: .5; }
    .label { width: 94mm; min-height: 94mm; background: white; }
    h1 { font-size: 14pt; margin: 0 0 2mm; text-align: right; line-height: 1.25; overflow-wrap: anywhere; }
    .number { direction: ltr; unicode-bidi: isolate; display: inline-block; }
    .label-header { display: grid; grid-template-columns: minmax(0,1fr) 26mm; gap: 2mm; align-items: center; }
    .qr { width: 26mm; height: 26mm; object-fit: contain; }
    .fields { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 1mm; }
    .field { border: .2mm solid #555; border-radius: .5mm; padding: 1mm; min-width: 0; text-align: center; }
    .field b { display: block; font-size: 6pt; line-height: 1.3; margin-bottom: 1mm; }
    .field span { display: block; font-size: 8pt; line-height: 1.4; overflow-wrap: anywhere; }
    .field-date span { font-size: 6.5pt; white-space: nowrap; }
    @media screen { body { background: #e5e7eb; } .label { margin: 12px auto; box-shadow: 0 2px 10px #0002; } }
    @media print { .toolbar { display: none; } .label { margin: 0; } }
  </style></head><body><div class="toolbar"><button id="print-button" disabled onclick="window.print()">طباعة 10×10 سم</button><span id="print-status">جارٍ تجهيز الليبل…</span></div>
  <main class="label"><h1>اوردر رقم <span class="number">${escape(order.order_number || "—")}</span></h1><div class="label-header"><section class="fields">${field("تاريخ عمل الأوردر",date(order.created_at),true)}${field("تاريخ التسليم",date(order.delivery_date),true)}${field("نوع الأوردر",order.order_type)}${field("طرف",order.source_person)}${field("اسم العميل",order.client_name)}${field("كود العميل",order.client_code)}${field("اللون",order.color)}${field("العدد",order.quantity)}</section>${qr ? `<img class="qr" src="${escape(qr)}" alt="QR">` : ""}</div></main>
  <script>window.printReady=Promise.all([document.fonts.ready,...Array.from(document.images).map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=resolve;img.onerror=resolve}))]).then(()=>{document.getElementById('print-button').disabled=false;document.getElementById('print-status').textContent='10 × 10 سم';});</script></body></html>`;
}
