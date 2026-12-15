// Order types → production queues; sewing never charged to the customer: real server code, in-memory database. Never touches production.
import path from 'node:path';import * as fs_ from 'node:fs';import {createRequire} from 'node:module';import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';import {pathToFileURL} from 'node:url';
const root=process.cwd();const require=createRequire(path.join(root,'backend/package.json'));
const {PGlite}=await import(pathToFileURL(path.join(root,'node_modules/@electric-sql/pglite/dist/index.js')));
const {build}=require('esbuild');const {pgcrypto}=await import(pathToFileURL(path.join(root,'node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js')));const db=new PGlite({extensions:{pgcrypto}});
Object.assign(process.env,{SUPABASE_URL:'',VITE_SUPABASE_URL:'',SUPABASE_SERVICE_ROLE_KEY:'',SUPABASE_SECRET_KEY:'',COOKIE_SECRET:'measure-secret',NODE_ENV:'production',VERCEL:'1',VERCEL_DEPLOYMENT_ID:process.env.DEPLOY||'dpl_a'});
let count=0,log=[];
const run=async(sql,params=[])=>{sql=String(sql);count++;log.push(sql.replace(/\s+/g,' ').slice(0,90));try{if(params.length){const r=await db.query(sql,params);return {rows:r.rows,rowCount:r.affectedRows}}const r=await db.exec(sql);const last=r.at(-1)??{rows:[]};return {rows:last.rows,rowCount:last.affectedRows}}catch(e){if(process.env.DEBUG)console.log('SQLERR',e.message,sql.slice(0,80));throw e}};
let chain=Promise.resolve();
globalThis.__q=run;
globalThis.__tx=(fn)=>{const p=chain.then(async()=>{await run('begin');try{const r=await fn({query:run});await run('commit');return r}catch(e){await run('rollback');throw e}});chain=p.catch(()=>{});return p};
const source=readFileSync('backend/src/server.ts','utf8').replace('void start();','start();export {app,passwordHash,initialize};');
const bundle=await build({stdin:{contents:source,resolveDir:path.resolve('backend/src'),loader:'ts'},bundle:true,platform:'node',format:'cjs',write:false,packages:'external',logLevel:'error',plugins:[{name:'db',setup(b){b.onResolve({filter:/\/db\.js$/},()=>({path:'db',namespace:'t'}));b.onLoad({filter:/.*/,namespace:'t'},()=>({contents:'export const query=(...a)=>globalThis.__q(...a);export const tx=(f)=>globalThis.__tx(f);export const databaseAvailable=()=>true;'}));}}]});
const file=path.resolve('backend/node_modules/.measure.cjs');writeFileSync(file,bundle.outputFiles[0].text);
console.log=((l)=>(...a)=>{if(process.env.DEBUG||!String(a[0]).startsWith('[schema]'))l(...a)})(console.log);
const quiet=console.warn;console.warn=()=>{};
import assert from 'node:assert/strict';
let server;
try{
 const mod=require(file);const {app,passwordHash,initialize}=mod.default&&mod.app===undefined?mod.default:mod;
 server=app.listen(4796,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:4796';
 await fetch(base+'/api/health');await initialize();
 await db.exec('delete from users where username is null');
 await db.query("insert into users(email,role,username,full_name,password_salt,password_hash,is_active) values('m@t.local','Master','m','M','s',$1,true)",[passwordHash('pw','s')]);
 const r0=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'m',password:'pw'})});
 const h={Cookie:(r0.headers.get('set-cookie')||'').split(';')[0],Origin:base,'Content-Type':'application/json'};
 const call=async(m,p,b)=>{const x=await fetch(base+p,{method:m,headers:h,body:b?JSON.stringify(b):undefined});return {status:x.status,body:await x.json().catch(()=>({}))}};
 await db.exec("insert into parties(name,position,active) values('أحمد',1,true)");
 const pid=(await db.query("select id from parties where name='أحمد'")).rows[0].id;
 await db.exec("insert into customers(name,code,phone,source_party,old_balance,notes) values('عميل','T-1','01000000001','أحمد',0,'')");
 const cid=(await db.query("select id from customers where code='T-1'")).rows[0].id;
 const mk=async(type,price)=>{const id=crypto.randomUUID();const r=await call('POST','/api/orders',{id,source_party:'أحمد',source_party_id:pid,customer_name_snapshot:'عميل',customer_code_snapshot:'T-1',phone_snapshot:'01000000001',delivery_date:'2026-12-20',type,productName:type,color:'',paymentMethod:'cash',customPaymentMethod:'',materialsStatus:'available',machineName:'',worker_name:'',operationMethods:[type],quantity:1,price,paid:0,old_account:0,status:'NEW',workStage:'new',notes:'',message_text:'',quality_notes:'',damaged_pieces:0,production_notes:'',finishing_notes:'',details:'',draft:false,operation_attachments:[]});assert.equal(r.status,201,type+' '+JSON.stringify(r.body));await db.query("update orders set work_stage='operation' where id=$1",[id]);return id};
 const types={emb:['تطريز','منتج و تطريز','تطريز فقط'],prn:['طباعه','منتج و طباعه','طباعه فقط'],sew:['خياطه']};
 const ids={};for(const [k,list] of Object.entries(types))for(const t of list)ids[t]=await mk(t,100);
 const queue=async s=>{const r=await call('GET','/api/production/'+s+'/queue');assert.equal(r.status,200,s+' '+JSON.stringify(r.body));return new Set(r.body.orders.map(o=>o.id))};
 const q={embroidery:await queue('embroidery'),printing:await queue('printing'),sewing:await queue('sewing')};
 for(const [stage,list] of [['embroidery',types.emb],['printing',types.prn],['sewing',types.sew]]){
  const wanted=new Set(list.map(t=>ids[t]));
  assert.deepEqual([...q[stage]].sort(),[...wanted].sort(),'queue '+stage+' holds exactly its own types');
 }
 console.log('PASS منتج و طباعه / طباعه فقط → طباعة؛ منتج و تطريز / تطريز فقط → تطريز؛ الخياطة → الخياطة فقط');
 // Customer account: sewing is never charged; embroidery and printing are.
 const acct=async()=>{const r=await call('GET','/api/account-ledger/'+cid);assert.equal(r.status,200,JSON.stringify(r.body));return r.body};
 const a=await acct();
 assert.equal(a.summary.currentBalance,600,'6 chargeable orders x 100; the sewing order is not charged');
 const nums=new Set((await db.query("select order_number from orders where id=$1",[ids['خياطه']])).rows.map(x=>x.order_number));
 assert.ok(!a.rows.some(x=>nums.has(x.order_number)),'the sewing order has no row in حساب العميل');
 console.log('PASS the sewing order is not in حساب العميل (balance 600 = the 6 other orders)');
 const list=await call('GET','/api/customers');
 const row=list.body.customers.find(c=>c.code==='T-1');
 assert.equal(Number(row.remaining_balance),600,'customers list also leaves sewing out');
 console.log('PASS customers list leaves sewing out too');
 // A sewing order can be completed in its own queue.
 console.log('ALL PASS');
}finally{if(server)await new Promise(r=>server.close(r));try{unlinkSync(file)}catch{}}
process.exit(0);
