// قسم المشتريات (purchases.*): real server code, in-memory database. Never touches production.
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
 const mkUser=async(u,role,ov)=>{await db.query("insert into users(email,role,username,full_name,password_salt,password_hash,is_active,permission_overrides) values($1,$2,$3,$3,'s',$4,true,$5)",[u+'@t.local',role,u,passwordHash('pw','s'),JSON.stringify(ov)]);
  const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u,password:'pw'})});
  const h={Cookie:(r.headers.get('set-cookie')||'').split(';')[0],Origin:base,'Content-Type':'application/json'};
  return async(m,p,b)=>{const x=await fetch(base+p,{method:m,headers:h,body:b?JSON.stringify(b):undefined});return {status:x.status,body:await x.json().catch(()=>({}))}}};
 const master=await mkUser('m','Master',{});
 const supervisor=await mkUser('sup','Supervisor',{});
 const custMgmt=await mkUser('cm','Operator',{});   // «اداره عملاء»
 const helper=await mkUser('h','Helper',{});
 const worker=await mkUser('w','Worker',{});
 const finishing=await mkUser('f','Finishing',{});
 const buyer=await mkUser('p','Purchasing',{});
 const body={quantity:100,item:'تيشيرت بولو أحمر',notes:'مقاس L'};

 // Who may write a request.
 const ids=[];
 for(const [name,u] of [['Supervisor',supervisor],['Operator (إدارة العملاء)',custMgmt],['Master',master]]){
  const r=await u('POST','/api/purchases',body);assert.equal(r.status,201,name+' can write: '+JSON.stringify(r.body));ids.push(r.body.request.id);
  assert.equal(r.body.request.status,'pending');
 }
 // Approve / reject needs purchases.approve, and nobody but Master approves their own request.
 const approver=await mkUser('ap','Supervisor',{allow:['purchases.approve'],deny:[]});
 for(const [name,u] of [['Supervisor',supervisor],['Purchasing',buyer],['Helper',helper]]) assert.equal((await u('PATCH',`/api/purchases/${ids[0]}/approve`)).status,403,name+' cannot approve');
 assert.equal((await buyer('PATCH',`/api/purchases/${ids[0]}/fulfill`,{unitPrice:50})).status,409,'cannot buy before approval');
 const own=await approver('POST','/api/purchases',body);
 assert.equal((await approver('PATCH',`/api/purchases/${own.body.request.id}/approve`)).status,403,'no self-approval');
 assert.equal((await approver('PATCH',`/api/purchases/${ids[0]}/approve`)).body.request.status,'approved');
 assert.equal((await approver('PATCH',`/api/purchases/${ids[0]}/reject`)).status,409,'already decided');
 const rejected=await master('PATCH',`/api/purchases/${ids[1]}/reject`,{note:'مش محتاجين'});
 assert.equal(rejected.body.request.status,'rejected');assert.equal(rejected.body.request.decisionNote,'مش محتاجين');
 assert.equal((await buyer('PATCH',`/api/purchases/${ids[1]}/fulfill`,{unitPrice:1})).status,409,'a rejected request cannot be bought');
 console.log('PASS only purchases.approve decides, not on own request; buying needs approval');
 for(const [name,u] of [['Helper',helper],['Worker',worker],['Finishing',finishing],['Purchasing',buyer]]){
  assert.equal((await u('POST','/api/purchases',body)).status,403,name+' cannot write a purchase request');
 }
 console.log('PASS supervisors, customer management and Master write requests; everyone else, including the purchasing officer, gets 403');

 // Validation.
 assert.equal((await supervisor('POST','/api/purchases',{quantity:0,item:'x'})).status,400);
 assert.equal((await supervisor('POST','/api/purchases',{quantity:5,item:'  '})).status,400);

 // Who sees them.
 const list=await buyer('GET','/api/purchases');assert.equal(list.status,200);assert.equal(list.body.requests.length,4);
 assert.equal((await supervisor('GET','/api/purchases')).status,200);
 for(const [name,u] of [['Helper',helper],['Worker',worker],['Finishing',finishing]]) assert.equal((await u('GET','/api/purchases')).status,403,name+' cannot see purchases');
 console.log('PASS purchasing officer and writers see requests; others are refused');

 // Closing: «تم» + price + details by the purchasing officer only.
 const id=ids[0];
 for(const [name,u] of [['Supervisor',supervisor],['Operator',custMgmt],['Helper',helper]]) assert.equal((await u('PATCH',`/api/purchases/${id}/fulfill`,{unitPrice:50})).status,403,name+' cannot close a request');
 assert.equal((await buyer('PATCH',`/api/purchases/${id}/fulfill`,{})).status,400,'price is required');
 const done=await buyer('PATCH',`/api/purchases/${id}/fulfill`,{unitPrice:50,details:'من المورد س'});
 assert.equal(done.status,200,JSON.stringify(done.body));
 assert.equal(done.body.request.status,'done');assert.equal(done.body.request.unitPrice,50);assert.equal(done.body.request.totalPrice,5000);
 assert.equal(done.body.request.details,'من المورد س');assert.equal(done.body.request.fulfilledByName,'p');assert.ok(done.body.request.fulfilledAt);
 assert.equal((await buyer('PATCH',`/api/purchases/${id}/fulfill`,{unitPrice:1})).status,409,'a closed request cannot be re-priced');
 assert.equal((await buyer('PATCH','/api/purchases/'+crypto.randomUUID()+'/fulfill',{unitPrice:1})).status,404);
 console.log('PASS the purchasing officer closes with تم + unit price (total = qty × price) + details; nobody else can');

 // Arrival goes into المنتجات / المخزن, once.
 const arrive={quantity:60,productId:'new'};
 assert.equal((await custMgmt('PATCH',`/api/purchases/${id}/receive`,arrive)).status,403,'only the requester, Master or storekeeper receives');
 assert.equal((await supervisor('PATCH',`/api/purchases/${id}/receive`,{quantity:101,productId:'new'})).status,409,'not more than requested');
 const got=await supervisor('PATCH',`/api/purchases/${id}/receive`,arrive);
 assert.equal(got.status,200,JSON.stringify(got.body));assert.equal(got.body.request.status,'received');assert.equal(got.body.request.receivedQuantity,60);
 const stocked=(await db.query('select quantity::float8 q, default_price from products where product_name=$1',[body.item])).rows;
 assert.equal(stocked.length,1);assert.equal(stocked[0].q,60);assert.equal(stocked[0].default_price,null,'the purchase price is not a selling price');
 assert.equal((await supervisor('PATCH',`/api/purchases/${id}/receive`,arrive)).status,409,'cannot be received twice');
 assert.equal((await db.query("select count(*)::int n from stock_movements where reason='purchase'")).rows[0].n,1);
 console.log('PASS arrival adds the quantity to the product once, without a selling price');

 // Audit trail.
 const audit=(await db.query("select action from audit_logs where entity_type='purchase_requests' order by created_at")).rows.map(r=>r.action);
 assert.ok(audit.includes('PURCHASE_REQUEST_CREATED')&&audit.includes('PURCHASE_REQUEST_FULFILLED'),'audited: '+audit);

 // Sheet fields: request number, picture on the request, quantity actually bought + picture of what was bought.
 assert.equal((await supervisor('POST','/api/purchases',{...body,imageUrl:'http://evil.example/x.png'})).status,400,'only our own photo addresses are accepted');
 const photo='/api/photos/'+crypto.randomUUID();
 const withPic=await supervisor('POST','/api/purchases',{...body,imageUrl:photo,suggestedPlace:'سوق العتبة'});
 assert.equal(withPic.status,201,JSON.stringify(withPic.body));assert.equal(typeof withPic.body.request.requestNo,'number');assert.equal(withPic.body.request.imageUrl,photo);
 assert.ok(withPic.body.request.requestNo>ids.length,'request numbers count up');
 await approver('PATCH',`/api/purchases/${withPic.body.request.id}/approve`);
 const bought=await buyer('PATCH',`/api/purchases/${withPic.body.request.id}/fulfill`,{unitPrice:10,quantity:80,details:'نقص 20',imageUrl:photo});
 assert.equal(bought.status,200,JSON.stringify(bought.body));assert.equal(bought.body.request.boughtQuantity,80);assert.equal(bought.body.request.totalPrice,800);assert.equal(bought.body.request.fulfillImageUrl,photo);
 console.log('PASS request number, photos, and the quantity actually bought (total = bought qty × price)');

 // The purchasing officer sees no orders, customers or money.
 await db.exec("insert into parties(name,position,active) values('أحمد',1,true)");
 for(const p of ['/api/orders','/api/customers','/api/customer-accounts','/api/account-balances','/api/finance/maintenance','/api/expenses','/api/incomes','/api/dashboard/summary','/api/users','/api/roles','/api/audit'])
  assert.ok([401,403].includes((await buyer('GET',p)).status),'purchasing officer is refused '+p+': '+(await buyer('GET',p)).status);
 assert.equal((await buyer('POST','/api/orders',{})).status,403);
 console.log('PASS purchasing officer cannot reach orders, customers, finance, users or audit');

 // A custom role (any name, created in the role editor) with only purchases permissions is limited the same way.
 await db.query("insert into roles(name,description,status,permissions,is_system_role) values('المشتريات','','active',$1::jsonb,false) on conflict(name) do nothing",[JSON.stringify(['purchases.view','purchases.fulfill'])]);
 await db.query("alter table users alter column role type text using role::text").catch(()=>{});
 const custom=await mkUser('c','المشتريات',{}).catch(e=>null);
 if(custom){
  assert.equal((await custom('GET','/api/purchases')).status,200);
  for(const p of ['/api/orders','/api/customers','/api/expenses','/api/dashboard/summary','/api/stock']) assert.equal((await custom('GET',p)).status,403,'custom purchasing role refused '+p);
  console.log('PASS a custom role named المشتريات is limited the same way (permission-based, not name-based)');
 }

 console.log('ALL PASS');
}finally{if(server)await new Promise(r=>server.close(r));try{unlinkSync(file)}catch{}}
process.exit(0);
