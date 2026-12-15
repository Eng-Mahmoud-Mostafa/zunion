// Draft autosave rules against the real server code and an in-memory database. Never touches production.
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
 server=app.listen(4793,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:4793';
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

 // 1. The reported case: a customer without a phone, picked with a party.
 const id1=crypto.randomUUID();
 for(const [name,code,pn] of [['منى سعيد','H-0001','حسن'],['نيفين قنديل','A-0065','أحمد'],['منى سعيد','H-0001','أحمد']]){
  const r=await send('POST','/api/orders',draft({id:crypto.randomUUID(),customer_name_snapshot:name,customer_code_snapshot:code,source_party:pn,source_party_id:await party(pn)}));
  assert.equal(r.status,201,'incomplete draft saves ('+name+' / '+pn+'): '+JSON.stringify(r.body));
 }
 assert.equal(await customers(),before,'saving drafts never renames or rewrites existing customers');
 console.log('PASS draft with a no-phone customer and a party saves; other customers untouched');

 // 2. Nothing typed yet, then typed names: drafts create no customers.
 const empty=await send('POST','/api/orders',draft({id:id1,source_party:'أحمد',source_party_id:await party('أحمد')}));
 assert.equal(empty.status,201);
 for(const name of ['ع','عل','علي حسن']){const r=await send('PUT','/api/orders/'+id1,draft({id:id1,customer_name_snapshot:name,source_party:'أحمد',source_party_id:await party('أحمد')}));assert.equal(r.status,200,JSON.stringify(r.body));}
 assert.equal(await customers(),before,'half-typed names create no customers');
 console.log('PASS empty and half-typed drafts save without creating customers');

 // 3. Retry after a lost answer: same id again is one order, the server says it already existed.
 const again=await send('POST','/api/orders',draft({id:id1,customer_name_snapshot:'علي حسن',source_party:'أحمد'}));
 assert.equal(again.status,200);assert.equal(again.body.created,false);
 const num=empty.body.order_number;
 assert.equal((await orders()).filter(o=>o.id===id1).length,1,'no duplicate order');
 assert.equal(again.body.order_number,num);
 console.log('PASS repeating a save never duplicates; the order number stays',num);

 // 4. Submitting: required fields are still enforced...
 const final=o=>draft({id:id1,customer_name_snapshot:'علي حسن',customer_code_snapshot:'A-0900',phone_snapshot:'01012345678',source_party:'أحمد',source_party_id:undefined,type:'تطريز',productName:'تطريز',quantity:5,price:10,operationMethods:['تطريز'],draft:false,...o});
 const bad=await send('PUT','/api/orders/'+id1,final({type:'',source_party:''}));
 assert.equal(bad.status,400);assert.ok(bad.body.issues?.some(i=>i.path.includes('type')),'final order still requires the type');
 assert.equal((await orders()).find(o=>o.id===id1).draft,true,'a refused submit leaves the draft');
 // ...and a complete one creates the customer and keeps the same order.
 const ok=await send('PUT','/api/orders/'+id1,final({}));
 assert.equal(ok.status,200,JSON.stringify(ok.body));
 const row=(await orders()).find(o=>o.id===id1);
 assert.equal(row.draft,false);assert.equal(row.order_number,num);
 const linked=(await db.query("select name,source_party from customers where id=$1",[row.customer_id])).rows[0];
 assert.equal(linked?.name,'علي حسن','submitted order is linked to its new customer');
 console.log('PASS incomplete submit refused; complete submit keeps the draft\'s order number and links the customer');

 // 5. A late autosave cannot bring the submitted order back.
 const late=await send('PUT','/api/orders/'+id1,draft({id:id1,customer_name_snapshot:'علي',source_party:'أحمد'}));
 assert.equal(late.status,409);
 assert.equal((await orders()).find(o=>o.id===id1).draft,false,'order stays submitted');
 assert.equal((await orders()).filter(o=>o.order_number===num).length,1);
 console.log('PASS a late autosave cannot turn a submitted order back into a draft');

 // 5b. A customer saved with a party name only (no party id) can still be ordered under that party.
 await db.exec("insert into customers(name,code,phone,source_party,old_balance,notes) values('بالاسم فقط','N-0001','','حسن',0,'')");
 const id3=crypto.randomUUID();
 await send('POST','/api/orders',draft({id:id3,customer_name_snapshot:'بالاسم فقط',customer_code_snapshot:'N-0001',source_party:'حسن',source_party_id:await party('حسن')}));
 const byName=await send('PUT','/api/orders/'+id3,final({id:id3,customer_name_snapshot:'بالاسم فقط',customer_code_snapshot:'N-0001',phone_snapshot:'',source_party:'حسن',source_party_id:await party('حسن')}));
 assert.equal(byName.status,200,JSON.stringify(byName.body));
 console.log('PASS a name-only customer can be submitted under its own party');

 // 6. The party rule is still enforced when the order is submitted.
 const id2=crypto.randomUUID();
 await send('POST','/api/orders',draft({id:id2,customer_name_snapshot:'منى سعيد',customer_code_snapshot:'H-0001',source_party:'أحمد',source_party_id:await party('أحمد')}));
 const wrongParty=await send('PUT','/api/orders/'+id2,final({id:id2,customer_name_snapshot:'منى سعيد',customer_code_snapshot:'H-0001',phone_snapshot:'',source_party:'أحمد',source_party_id:await party('أحمد')}));
 assert.equal(wrongParty.status,400);assert.match(wrongParty.body.message,/الطرف/);
 console.log('PASS submitting a customer under the wrong party is still refused');
 console.log('ALL PASS');
}finally{if(server)await new Promise(r=>server.close(r));try{unlinkSync(file)}catch{}}
process.exit(0);
