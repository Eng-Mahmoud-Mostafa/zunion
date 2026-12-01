import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {createServer} from 'node:http';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {launch,connect,evaluate,cleanup} from './cdp.mjs';
const require=createRequire(import.meta.url);
const {build}=require('../backend/node_modules/esbuild');
const bundle=await build({entryPoints:['src/lib/orderPrint.ts'],bundle:true,format:'esm',platform:'node',write:false});
const {buildOrderPrintHtml}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const out=mkdtempSync(join(tmpdir(),'zunion-a4-'));
const picture='data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#eee"/><rect x="40" y="40" width="520" height="720" fill="white" stroke="#333"/><text x="300" y="380" font-size="48" text-anchor="middle">WORK ORDER</text></svg>').toString('base64');
const logo='data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><rect width="600" height="300" fill="#eee"/><text x="300" y="160" font-size="60" text-anchor="middle">LOGO</text></svg>').toString('base64');
const base={order_number:'00057',created_at:'2026-11-29',delivery_date:'2026-12-04',client_name:'عميل الاختبار',client_code:'C-0001',source_person:'المصنع',order_type:'تطريز',color:'كحلي',quantity:250,details:'تفاصيل الأوردر والتشغيل، مع الحفاظ على وضوح الصور والنص.'};
const qr=await QRCode.toDataURL('https://zunion.vercel.app/api/orders/test/qr',{width:320});
const server=createServer((req,res)=>{const count=Number(req.url.slice(1))||1;const methodCount=count===5||count===6?1:count===9?4:count;const order={...base,details:count===9?'تفاصيل طويلة لا يجب إخفاؤها. '.repeat(900)+' END-OF-DETAILS':base.details,operationItems:Array.from({length:methodCount},(_,i)=>({method:['صدر','ظهر','كم يمين','كم شمال'][i],workOrderImage:count===6?'':picture,logoImage:count===5?'':logo,stitches:2144+i}))};res.setHeader('Content-Type','text/html; charset=utf-8');res.end(buildOrderPrintHtml(order,qr));});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let child,cdp;
try{
 const launched=await launch();child=launched.child;cdp=await connect(launched.target.webSocketDebuggerUrl);await cdp.send('Page.enable');await cdp.send('Runtime.enable');
 for(const count of [1,2,4,5,6,9]){
  await cdp.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/${count}`});
  for(let i=0;i<50&&!await evaluate(cdp,`!!window.printReady`);i++)await new Promise(r=>setTimeout(r,50));
  await evaluate(cdp,'window.printReady.then(()=>true)');
  assert.equal(await evaluate(cdp,'document.querySelectorAll(".operation").length'),count===5||count===6?1:count===9?4:count);
  await cdp.send('Emulation.setEmulatedMedia',{media:'print'});
  assert.equal(await evaluate(cdp,'Array.from(document.querySelectorAll(".operation")).every(e=>e.scrollWidth<=e.clientWidth+1)'),true);
  assert.equal(await evaluate(cdp,'Array.from(document.querySelectorAll(".sheet")).every(e=>e.querySelectorAll(".operation").length<=1 && e.querySelectorAll("figure img").length<=2)'),true);
  assert.equal(await evaluate(cdp,'Array.from(document.querySelectorAll(".operation")).every(e=>e.getBoundingClientRect().width>650)'),true,'Methods use full page width');
  assert.equal(await evaluate(cdp,'Array.from(document.querySelectorAll("figure img")).every(e=>e.getBoundingClientRect().width>480)'),true,'Photos use half of the landscape page or more');
  assert.equal(await evaluate(cdp,'Array.from(document.querySelectorAll(".pictures")).every(e=>{const f=Array.from(e.children);return f.length<2||Math.abs(f[1].getBoundingClientRect().top-f[0].getBoundingClientRect().top)<1 && f[0].getBoundingClientRect().left>f[1].getBoundingClientRect().right;})'),true,'Work order is on the right with illustration beside it');
  assert.equal(await evaluate(cdp,'document.querySelectorAll(".continuation").length === document.querySelectorAll(".sheet").length-1 && Array.from(document.querySelectorAll("header h1")).every(e=>e.textContent.includes("اوردر رقم") && e.textContent.includes("00057"))'),true,'Continuation pages identify the order');
  assert.equal(await evaluate(cdp,'Array.from(document.querySelectorAll("figcaption")).filter(e=>e.textContent === "شكل توضيحي").length'),count===5?0:count===6?1:count===9?4:count,'Illustration captions use the new name');
  assert.equal(await evaluate(cdp,'document.body.textContent.includes("أمر اللوجو")'),false);
  assert.equal(await evaluate(cdp,'Array.from(document.querySelectorAll(".print-stitches")).every((e,i)=>e.textContent.includes((2144+i).toLocaleString("en-US")))'),true,'Each page prints the correct per-method stitch count');
  const pdf=await cdp.send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false});
  const path=join(out,`order-${count}.pdf`);writeFileSync(path,Buffer.from(pdf.data,'base64'));
  const info=spawnSync('pdfinfo',[path],{encoding:'utf8'});assert.equal(info.status,0,info.stderr);
  const pages=Number(info.stdout.match(/Pages:\s+(\d+)/)[1]);
  assert.match(info.stdout,/A4/);
  assert.match(info.stdout,/Page size:\s+[78]\d\d(?:\.\d+)? x 5\d\d(?:\.\d+)? pts/,'A4 landscape dimensions');
  if(count!==9)assert.equal(pages,count===5||count===6?1:count,`${count} fixture should print one method per sheet with its photos together`);
  else{assert(pages>1);const text=spawnSync('python',['-c','import sys; from pypdf import PdfReader; print("".join(p.extract_text() for p in PdfReader(sys.argv[1]).pages).encode("ascii", "ignore").decode())',path],{encoding:'utf8'});assert(text.stdout.includes('END-OF-DETAILS'));}
  const numbering=spawnSync('python',['-c','import sys,re; from pypdf import PdfReader; pages=PdfReader(sys.argv[1]).pages; assert all(re.search(str(i+1)+r"\\s*/\\s*"+str(len(pages)), p.extract_text()) for i,p in enumerate(pages))',path],{encoding:'utf8'});
  assert.equal(numbering.status,0,numbering.stderr);
  console.log(`PASS ${count===9?'long details':count+' methods'}: A4, ${pages} page(s), all methods present, no horizontal clipping`);
 }
 console.log('PDF previews: '+out);
}finally{cdp?.close();if(child)await cleanup(child);await new Promise(resolve=>server.close(resolve));}
