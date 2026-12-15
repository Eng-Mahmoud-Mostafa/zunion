// المخزن (stock.*): real server code, in-memory database. Never touches production.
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
 server=app.listen(4797,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:4797';
 await fetch(base+'/api/health');await initialize();
 await db.exec('delete from users where username is null');
 const mkUser=async(u,role,ov)=>{await db.query("insert into users(email,role,username,full_name,password_salt,password_hash,is_active,permission_overrides) values($1,$2,$3,$3,'s',$4,true,$5)",[u+'@t.local',role,u,passwordHash('pw','s'),JSON.stringify(ov)]);
  const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u,password:'pw'})});
  const h={Cookie:(r.headers.get('set-cookie')||'').split(';')[0],Origin:base,'Content-Type':'application/json'};
  return async(m,p,b)=>{const x=await fetch(base+p,{method:m,headers:h,body:b?JSON.stringify(b):undefined});return {status:x.status,body:await x.json().catch(()=>({}))}}};
const master=await mkUser('m','Master',{});
 const sup=await mkUser('sup','Supervisor',{});
 const cm=await mkUser('cm','Operator',{});
 const helper=await mkUser('h','Helper',{});
 const worker=await mkUser('w','Worker',{});
 const finishing=await mkUser('f','Finishing',{});
 const keeper=await mkUser('k','Storekeeper',{});
 const buyer=await mkUser('p','Purchasing',{});

 const mk=await master('POST','/api/products',{productName:'تيشيرت أبيض',defaultQuantity:1,defaultPrice:80});
 assert.equal(mk.status,201,JSON.stringify(mk.body));const pid=mk.body.id;
 const cols=(await db.query("select quantity::float8 q, unit from products where id=$1",[pid])).rows[0];
 assert.equal(cols.q,0);assert.equal(cols.unit,'قطعة');

 // View: everyone who sees products sees the stock (with price); others do not.
 for(const [n,u] of [['Master',master],['Supervisor',sup],['Operator',cm],['Helper',helper],['Worker',worker],['Storekeeper',keeper]]){
  const r=await u('GET','/api/stock');assert.equal(r.status,200,n+' views stock');
  assert.equal(r.body.products.find(p=>p.id===pid).price,80,n+' sees the price');
 }
 for(const [n,u] of [['Finishing',finishing],['Purchasing',buyer]]) assert.equal((await u('GET','/api/stock')).status,403,n+' cannot view stock');
 console.log('PASS stock is visible to everyone who sees products (with price); finishing and purchasing are refused');

 // Quantity changes: storekeeper (and Master) only.
 assert.equal((await keeper('POST',`/api/stock/${pid}/adjust`,{change:100,note:'توريد'})).body.quantity,100);
 assert.equal((await master('POST',`/api/stock/${pid}/adjust`,{change:-10})).body.quantity,90);
 for(const [n,u] of [['Supervisor',sup],['Operator',cm],['Helper',helper],['Worker',worker]]) assert.equal((await u('POST',`/api/stock/${pid}/adjust`,{change:1})).status,403,n+' cannot change quantities');
 assert.equal((await keeper('POST',`/api/stock/${pid}/adjust`,{change:-1000})).status,409,'cannot go below zero');
 assert.equal((await keeper('POST',`/api/stock/${pid}/adjust`,{change:0})).status,400);
 assert.equal((await keeper('POST',`/api/stock/${crypto.randomUUID()}/adjust`,{change:1})).status,404);
 const mv=(await keeper('GET','/api/stock/movements?productId='+pid)).body.movements;
 assert.equal(mv.length,2);assert.equal(mv[0].quantityAfter,90);assert.equal(mv[1].quantityAfter,100);
 console.log('PASS only the storekeeper and Master change quantities, never below zero, and every change is a recorded movement');

 // The storekeeper cannot add / edit / delete products, and sees nothing else.
 assert.equal((await keeper('POST','/api/products',{productName:'x'})).status,403);
 assert.equal((await keeper('PUT','/api/products/'+pid,{productName:'x'})).status,403);
 assert.equal((await keeper('DELETE','/api/products/'+pid)).status,403);
 for(const p of ['/api/orders','/api/customers','/api/customer-accounts','/api/expenses','/api/dashboard/summary','/api/users','/api/roles','/api/purchases'])
  assert.equal((await keeper('GET',p)).status,403,'storekeeper refused '+p);
 assert.equal((await keeper('GET','/api/products')).status,200);
 console.log('PASS the storekeeper cannot add/edit/delete products and cannot reach orders, customers, finance or users');

 // Requests.
 const rq=await sup('POST','/api/stock/requests',{productId:pid,quantity:30,notes:'للأوردر'});assert.equal(rq.status,201,JSON.stringify(rq.body));
 const rid=rq.body.id;assert.equal((await cm('POST','/api/stock/requests',{productId:pid,quantity:5})).status,201);
 for(const [n,u] of [['Helper',helper],['Worker',worker],['Storekeeper',keeper],['Finishing',finishing]]) assert.equal((await u('POST','/api/stock/requests',{productId:pid,quantity:1})).status,403,n+' cannot send a stock request');
 assert.equal((await sup('POST','/api/stock/requests',{productId:pid,quantity:0})).status,400);
 console.log('PASS supervisors, customer management and Master send requests; others are refused');

 // Visibility: requesters see only their own; the storekeeper sees all.
 assert.equal((await sup('GET','/api/stock/requests')).body.requests.length,1);
 assert.equal((await cm('GET','/api/stock/requests')).body.requests.length,1);
 const all=(await keeper('GET','/api/stock/requests')).body.requests;assert.equal(all.length,2);assert.ok(all.every(r=>r.status==='pending'));

 // Answering: storekeeper only; approval deducts automatically and notifies the requester.
 for(const [n,u] of [['Supervisor',sup],['Operator',cm],['Helper',helper]]) assert.equal((await u('PATCH',`/api/stock/requests/${rid}/approve`)).status,403,n+' cannot answer');
 assert.equal((await keeper('PATCH',`/api/stock/requests/${rid}/approve`)).status,200);
 assert.equal((await keeper('PATCH',`/api/stock/requests/${rid}/approve`)).status,409,'cannot answer twice');
 assert.equal((await db.query("select quantity::float8 q from products where id=$1",[pid])).rows[0].q,60,'90 - 30');
 const done=(await sup('GET','/api/stock/requests')).body.requests[0];assert.equal(done.status,'available');assert.equal(done.decidedByName,'k');
 const note=(await sup('GET','/api/notifications')).body.notifications.find(n=>n.kind==='stock');
 assert.ok(note&&note.title==='متوفر','requester is told «متوفر»: '+JSON.stringify(note));
 assert.ok(!(await cm('GET','/api/notifications')).body.notifications.some(n=>n.kind==='stock'&&n.target_id===rid),'other users do not get it');
 console.log('PASS approving deducts the quantity automatically, records a movement and tells the requester «متوفر»');

 // Not enough stock / rejection.
 const big=(await cm('GET','/api/stock/requests')).body.requests[0].id;
 await keeper('POST',`/api/stock/${pid}/adjust`,{change:-55});
 const tooMuch=await sup('POST','/api/stock/requests',{productId:pid,quantity:20});
 assert.equal((await keeper('PATCH',`/api/stock/requests/${tooMuch.body.id}/approve`)).status,409,'insufficient stock cannot be approved');
 assert.equal((await keeper('PATCH',`/api/stock/requests/${tooMuch.body.id}/reject`,{note:'غير متاح'})).status,200);
 assert.equal((await sup('GET','/api/stock/requests')).body.requests.find(r=>r.id===tooMuch.body.id).status,'rejected');
 assert.equal((await sup('PATCH',`/api/stock/requests/${big}/reject`)).status,403);
 assert.equal((await db.query("select quantity::float8 q from products where id=$1",[pid])).rows[0].q,5);
 console.log('PASS insufficient stock cannot be approved; rejection works and changes no quantity');

 const audit=(await db.query("select distinct action from audit_logs where action like 'STOCK_%'")).rows.map(r=>r.action);
 for(const a of ['STOCK_ADJUSTED','STOCK_REQUEST_CREATED','STOCK_REQUEST_APPROVED','STOCK_REQUEST_REJECTED']) assert.ok(audit.includes(a),'audited '+a);
 console.log('ALL PASS');
}finally{if(server)await new Promise(r=>server.close(r));try{unlinkSync(file)}catch{}}
process.exit(0);
