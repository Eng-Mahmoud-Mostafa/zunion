// Opening one order from the production screens («orders.open»): real server code, in-memory database. Never touches production.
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
 server=app.listen(4798,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:4798';
 await fetch(base+'/api/health');await initialize();
 await db.exec('delete from users where username is null');
 const mkUser=async(u,role,ov)=>{await db.query("insert into users(email,role,username,full_name,password_salt,password_hash,is_active,permission_overrides) values($1,$2,$3,$3,'s',$4,true,$5)",[u+'@t.local',role,u,passwordHash('pw','s'),JSON.stringify(ov)]);
  const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u,password:'pw'})});
  const h={Cookie:(r.headers.get('set-cookie')||'').split(';')[0],Origin:base,'Content-Type':'application/json'};
  return async(m,p,b)=>{const x=await fetch(base+p,{method:m,headers:h,body:b?JSON.stringify(b):undefined});return {status:x.status,body:await x.json().catch(()=>({}))}}};
 const master=await mkUser('m','Master',{});
 await db.exec("insert into parties(name,position,active) values('أحمد',1,true)");
 const pid=(await db.query("select id from parties where name='أحمد'")).rows[0].id;
 const mk=async(stage)=>{const id=crypto.randomUUID();const r=await master('POST','/api/orders',{id,source_party:'أحمد',source_party_id:pid,customer_name_snapshot:'عميل',customer_code_snapshot:'T-1',phone_snapshot:'01000000000',delivery_date:'2026-12-20',type:'تطريز',productName:'تطريز',color:'',paymentMethod:'cash',customPaymentMethod:'',materialsStatus:'available',machineName:'',worker_name:'',operationMethods:['تطريز'],quantity:1,price:10,paid:0,old_account:0,status:'NEW',workStage:'new',notes:'',message_text:'',quality_notes:'',damaged_pieces:0,production_notes:'',finishing_notes:'',details:'',draft:false,operation_attachments:[]});assert.equal(r.status,201,JSON.stringify(r.body));await db.query('update orders set work_stage=$1 where id=$2',[stage,id]);return id};
 await db.exec('delete from orders');
 const inOperation=await mk('operation'),inFinishing=await mk('finishing'),notStarted=await mk('new'),done=await mk('completed');
 const all=[inOperation,inFinishing,notStarted,done];
 const none=(k)=>['orders.view','orders.create','orders.open','orders.openFinishing','operation.view','finishing.view','customers.view'].filter(x=>!k.includes(x));
 const cases=[
  ['no order permission','Supervisor',[],[]],
  ['orders.view','Supervisor',['orders.view'],all],
  ['operation.view only','Supervisor',['operation.view'],[inOperation,done]],
  ['orders.open only','Supervisor',['orders.open'],[inOperation]],
  ['finishing.view only','Supervisor',['finishing.view'],[inOperation,inFinishing]],
  ['orders.openFinishing only','Supervisor',['orders.openFinishing'],[inFinishing]],
  ['default Worker','Worker',null,[inOperation,done]],
  ['default Finishing','Finishing',null,[inOperation,inFinishing]],
  ['default Operator','Operator',null,all],
 ];
 let n=0;
 for(const [label,role,keep,expected] of cases){
  const who=await mkUser('u'+(n++),role,keep?{allow:keep,deny:none(keep)}:{});
  const list=await who('GET','/api/orders');assert.equal(list.status,200,label);
  assert.deepEqual(list.body.orders.map(o=>o.id).sort(),[...expected].sort(),label+' list');
  for(const url of ['/api/search/orders','/api/search/orders?q=T-1','/api/search?q=T-1','/api/orders/archive']){
   const r=await who('GET',url);if(r.status===403)continue;assert.equal(r.status,200,label+' '+url);
   for(const o of r.body.orders)assert.ok(expected.includes(o.id),label+' leaked through '+url);
  }
  const summary=(await who('GET','/api/dashboard/summary'));if(summary.status===200)assert.equal(summary.body.summary.total_orders,expected.length,label+' summary');
  const alerts=await who('GET','/api/dashboard/alerts');if(alerts.status===200)for(const a of alerts.body.alerts)assert.ok(expected.includes(a.order.id),label+' alerts');
  if(!expected.includes(notStarted)){
   for(const url of ['/history','/print',`/files/${crypto.randomUUID()}`])assert.equal((await who('GET','/api/orders/'+notStarted+url)).status,403,label+' '+url);
  }
  if(!keep?.length&&role==='Supervisor'){const s=(await who('GET','/api/search?q=a')).body;assert.equal(s.customersTotal+s.usersTotal,0,label+' search people');}
  console.log('PASS',label,'->',expected.length,'orders');
 }
 console.log('ALL PASS');
}finally{if(server)await new Promise(r=>server.close(r));try{unlinkSync(file)}catch{}}
process.exit(0);
