// The customer tracking link: only a correctly signed link opens an order, and the page shows its stage.
import assert from 'node:assert/strict';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(path.resolve('backend/package.json'));
const {build}=require('esbuild');
const out=await build({entryPoints:['backend/src/tracking.ts'],bundle:true,platform:'node',format:'esm',write:false,logLevel:'error',plugins:[{name:'config',setup(b){b.onResolve({filter:/\/config\.js$/},()=>({path:'config',namespace:'t'}));b.onLoad({filter:/.*/,namespace:'t'},()=>({contents:"export const config={cookieSecret:'tracking-check'};"}));}}]});
const m=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
const id='11111111-2222-3333-4444-555555555555',token=m.trackingToken(id);
assert.equal(m.trackedOrderId(token),id);
assert.equal(m.trackedOrderId(token.slice(0,-1)+(token.endsWith('A')?'B':'A')),null);
assert.equal(m.trackedOrderId(token.replace(/^1/,'9')),null);
assert.equal(m.trackedOrderId(id),null);
for(const [stage,status,step] of [['new','NEW',0],['operation','SENT_TO_WORKER',1],['finishing','WORKER_DONE',2],['completed','READY',3],['completed','DELIVERED',4],['cancelled','CANCELLED',-1]])assert.equal(m.trackingStep({work_stage:stage,status}),step,stage+' '+status);
const page=m.trackingPage({order_number:'00098',type:'<x>',delivery_date:'2026-12-20',work_stage:'finishing',status:'WORKER_DONE'});
assert.ok(page.includes('00098')&&page.includes('aria-current="step">في التشطيب')&&!page.includes('<x>'));
assert.ok(m.trackingPage(null).includes('الرابط غير صحيح'));
console.log('PASS tracking link signature, stages and page');
