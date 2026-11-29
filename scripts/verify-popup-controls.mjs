import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { launch, connect, evaluate, cleanup } from './cdp.mjs';
const require = createRequire(import.meta.url);
const { build } = require('../backend/node_modules/esbuild');
const bundle = await build({stdin:{contents:`import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{DraggableDialog}from'./src/components/DraggableDialog';import{PopupWindowControls}from'./src/components/PopupWindowControls';function Test(){const[open,setOpen]=useState(true);const kind=new URLSearchParams(location.search).get('kind');return open?(kind==='legacy'?<div className="settings-modal-backdrop"><div role="dialog" aria-label="Legacy" className="settings-modal"><PopupWindowControls onClose={()=>setOpen(false)}/><input defaultValue="pending edit"/></div></div>:<DraggableDialog modal={kind==='modal'} portal overlayClassName="settings-modal-backdrop" dialogClassName="settings-floating-window" headClassName="settings-modal-head" title="Test" ariaLabel="Test" onClose={()=>setOpen(false)}><input defaultValue="pending edit"/></DraggableDialog>):<p id="closed">closed</p>}createRoot(document.getElementById('root')).render(<Test/>);`,loader:'tsx',resolveDir:process.cwd()},bundle:true,format:'iife',platform:'browser',write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
const css = readFileSync('src/styles.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end('<style>'+css+'</style><div id="root"></div><script>'+bundle.outputFiles[0].text+'</script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let child,cdp;
try{
 const launched=await launch();child=launched.child;cdp=await connect(launched.target.webSocketDebuggerUrl);await cdp.send('Page.enable');await cdp.send('Runtime.enable');
 const page=expression=>evaluate(cdp,expression);
 for(const kind of ['legacy','floating','modal']){
  await cdp.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/?kind=${kind}`});
  for(let i=0;i<40&&!await page(`!!document.querySelector('[aria-label="تصغير"]')`);i++)await new Promise(r=>setTimeout(r,100));
  assert.equal(await page(`['تصغير','تكبير','إغلاق'].every(label=>document.querySelector('[aria-label="'+label+'"]'))`),true,kind+' controls');
  await page(`document.querySelector('[aria-label="تكبير"]').click()`);
  assert.equal(await page(`(()=>{const r=document.querySelector('[role="dialog"]').getBoundingClientRect();return r.width>=innerWidth-20&&r.height>=innerHeight-20})()`),true,kind+' maximize');
  await page(`document.querySelector('[aria-label="استعادة الحجم"]').click();document.querySelector('[aria-label="تصغير"]').click()`);
  assert.equal(await page(`(()=>{const e=document.querySelector('[role="dialog"]');return getComputedStyle(e).display==='none'||getComputedStyle(e).visibility==='hidden'||getComputedStyle(e.parentElement).display==='none'})()`),true,kind+' minimize');
  await page(`document.querySelector('.popup-minimized-bar button,.dd-minimized-bar').click()`);
  assert.equal(await page(`document.querySelector('input').value`),'pending edit',kind+' edits preserved');
  await page(`document.querySelector('[role="dialog"] [aria-label="إغلاق"]').click()`);
  assert.equal(await page(`!!document.getElementById('closed')`),true,kind+' close');
  console.log('PASS '+kind+': controls, maximize/restore, minimize/restore, edits preserved, close');
 }
}finally{if(cdp)await cdp.close();if(child)await cleanup(child);await new Promise(resolve=>server.close(resolve));}
