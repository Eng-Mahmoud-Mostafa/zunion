// Submitted orders and «حساب العميل»: real server code, in-memory database. Never touches production.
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
 server=app.listen(4794,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:4794';
 await fetch(base+'/api/health');await initialize();
 await db.exec('delete from users where username is null');
 await db.query("insert into users(email,role,username,full_name,password_salt,password_hash,is_active) values('o@t.local','Operator','o','O','s',$1,true)",[passwordHash('pw','s')]);
 await db.exec("insert into parties(name,position,active) values('أحمد',1,true),('حسن',2,true)");
 // Most real customers have no phone: two of them, in different parties.
 await db.exec("insert into customers(name,code,phone,source_party,old_balance,notes) values('نيفين قنديل','A-0065','','أحمد',0,''),('منى سعيد','H-0001','','حسن',0,'')");
 const party=async n=>(await db.query('select id from parties where name=$1',[n])).rows[0].id;
 const r0=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'o',password:'pw'})});
 const h={Cookie:(r0.headers.get('set-cookie')||'').split(';')[0],Origin:base,'Content-Type':'application/json'};
 const draft=o=>({source_party:'',customer_name_snapshot:'',customer_code_snapshot:'',phone_snapshot:'',delivery_date:null,type:'',productName:'',color:'',paymentMethod:'cash',customPaymentMethod:'',materialsStatus:'available',machineName:'',worker_name:'',operationMethods:['not_started'],quantity:1,price:0,paid:0,old_account:0,status:'NEW',workStage:'new',notes:'',message_text:'',quality_notes:'',damaged_pieces:0,production_notes:'',finishing_notes:'',details:'',draft:true,operation_attachments:[],...o});
 const send=async(m,p,b)=>{const r=await fetch(base+p,{method:m,headers:h,body:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>({}))}};
 const customers=async()=>JSON.stringify((await db.query('select name,code,source_party from customers order by code')).rows);
 const before=await customers();
 const orders=async()=>(await db.query('select id,order_number,draft,customer_id,customer_name_snapshot from orders order by created_at')).rows;

 await db.query("insert into users(email,role,username,full_name,password_salt,password_hash,is_active) values('m@t.local','Master','m','M','s',$1,true)",[passwordHash('pw','s')]);
 const r1=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'m',password:'pw'})});
 const hm={Cookie:(r1.headers.get('set-cookie')||'').split(';')[0],Origin:base,'Content-Type':'application/json'};
 const sendM=async(m,p,b)=>{const r=await fetch(base+p,{method:m,headers:hm,body:b?JSON.stringify(b):undefined});return {status:r.status,body:await r.json().catch(()=>({}))}};
 await db.exec("insert into customers(name,code,phone,source_party,old_balance,notes) values('عميل أ','T-1','','أحمد',200,''),('عميل ب','T-2','','أحمد',0,''),('عميل ج','T-3','','أحمد',200,''),('عميل د','T-4','','أحمد',200,''),('عميل هـ','T-5','','أحمد',200,'')");
 const cid=async c=>(await db.query('select id from customers where code=$1',[c])).rows[0].id;
 const pid=async n=>(await db.query('select id from parties where name=$1',[n])).rows[0].id;
 // What «حساب العميل» shows: balance, and the entries one by one.
 const acct=async c=>{const r=await sendM('GET','/api/account-ledger/'+await cid(c));assert.equal(r.status,200,JSON.stringify(r.body));return {bal:r.body.summary.currentBalance,rows:r.body.rows.map(x=>({kind:x.kind,no:x.order_number,debit:x.debit,credit:x.credit}))}};
 const charges=a=>a.rows.filter(x=>x.kind==='charge');
 const mk=async(code,name,over={})=>{const id=crypto.randomUUID();const d=draft({id,customer_name_snapshot:name,customer_code_snapshot:code,source_party:'أحمد',source_party_id:await pid('أحمد'),type:'تطريز',productName:'تطريز',quantity:7,price:50,operationMethods:['تطريز'],delivery_date:'2026-12-20',...over});const r=await send('POST','/api/orders',d);assert.equal(r.status,201,JSON.stringify(r.body));return {id,d,number:r.body.order_number}};
 const submit=(o)=>send('PUT','/api/orders/'+o.id,{...o.d,draft:false});

 // 1. A draft has no financial effect; submitting posts the order once, under the right customer.
 const a0=await acct('T-1'),b0=await acct('T-2');
 assert.equal(a0.bal,200);
 const o1=await mk('T-1','عميل أ',{old_account:200});
 assert.deepEqual(await acct('T-1'),a0,'a draft changes nothing in the account');
 assert.deepEqual(await acct('T-2'),b0);
 console.log('PASS saving a draft has no financial effect');
 assert.equal((await submit(o1)).status,200);
 const a1=await acct('T-1');
 assert.equal(a1.bal,550,'owed 200 + unpaid 350 = 550');
 assert.deepEqual(charges(a1),[{kind:'charge',no:o1.number,debit:350,credit:0}],'the order appears as its own entry with its number and amount');
 assert.deepEqual(await acct('T-2'),b0,'another customer\'s account is unchanged');
 assert.deepEqual(await acct('T-1'),a1,'same after a refresh');
 console.log('PASS submitted order is in the right account: balance 550 and a 350 entry for',o1.number);

 // 2. Retrying never posts twice.
 assert.equal((await submit(o1)).status,200);
 assert.equal((await send('POST','/api/orders',o1.d)).status,200);
 assert.equal((await send('PUT','/api/orders/'+o1.id,{...o1.d,draft:false})).status,200);
 await Promise.all([submit(o1),submit(o1)]);
 assert.deepEqual(await acct('T-1'),a1,'double click / retry leaves the account as it was');
 assert.equal((await db.query("select count(*)::int n from orders where customer_code_snapshot='T-1'")).rows[0].n,1,'still one order');
 console.log('PASS double submit and retries post the order exactly once');

 // 3. The cause that was confirmed: a stale or empty «حساب قديم» on the order must not erase the customer's own balance.
 const o2=await mk('T-3','عميل ج',{old_account:0});
 assert.equal((await submit(o2)).status,200);
 assert.equal(Number((await db.query("select old_balance from customers where code='T-3'")).rows[0].old_balance),200,'customer keeps their opening balance');
 const a3=await acct('T-3');assert.equal(a3.bal,550,'200 owed + 350 unpaid order, even though the form sent 0');
 const o2b=await mk('T-3','عميل ج',{old_account:999,quantity:1,price:10});
 await submit(o2b);
 assert.equal(Number((await db.query("select old_balance from customers where code='T-3'")).rows[0].old_balance),200);
 console.log('PASS an order carrying a stale old balance cannot change the customer\'s balance');

 // 4. Partly paid order: charge in full, payment as credit.
 const o3=await mk('T-4','عميل د',{old_account:200,paid:100});
 await submit(o3);
 const a4=await acct('T-4');
 assert.equal(a4.bal,200+350-100);
 assert.deepEqual(a4.rows.filter(x=>x.no===o3.number).map(x=>[x.kind,x.debit,x.credit]).sort(),[['charge',350,0],['payment',0,100]]);
 console.log('PASS paid part is a credit, the order is a full charge');

 // 5. A draft started before the account was closed, submitted after: the order shows up as its own entry in the open account.
 const o4=await mk('T-5','عميل هـ',{old_account:200});
 const c5=await cid('T-5');
 const closed=await sendM('POST','/api/account-ledger/'+c5+'/periods',{client_key:'close-key-1234'});assert.equal(closed.status,201,JSON.stringify(closed.body));
 assert.equal((await submit(o4)).status,200);
 const a5=await acct('T-5');
 assert.equal(a5.bal,550);
 assert.deepEqual(charges(a5).map(x=>[x.no,x.debit]),[[o4.number,350]],'the order is listed in the open account, not hidden in a closed one');
 assert.ok(!a5.rows.some(x=>x.kind==='adjustment'),'no lump adjustment instead of the order');
 console.log('PASS draft submitted after the account was closed lands in the open account');
 console.log('ALL PASS');
}finally{if(server)await new Promise(r=>server.close(r));try{unlinkSync(file)}catch{}}
process.exit(0);
