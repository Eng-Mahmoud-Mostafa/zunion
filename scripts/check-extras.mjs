// مشتريات في المصروفات، نقص المخزون، يوميات البصمة، ربح الأوردر: real server code, in-memory database. Never touches production.
import path from 'node:path';import * as fs_ from 'node:fs';import {createRequire} from 'node:module';import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';import {pathToFileURL} from 'node:url';
const root=process.cwd();const require=createRequire(path.join(root,'backend/package.json'));
const {PGlite}=await import(pathToFileURL(path.join(root,'node_modules/@electric-sql/pglite/dist/index.js')));
const {build}=require('esbuild');const {pgcrypto}=await import(pathToFileURL(path.join(root,'node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js')));const db=new PGlite({extensions:{pgcrypto}});
Object.assign(process.env,{SUPABASE_URL:'',VITE_SUPABASE_URL:'',SUPABASE_SERVICE_ROLE_KEY:'',SUPABASE_SECRET_KEY:'',COOKIE_SECRET:'measure-secret',NODE_ENV:'production',FINANCE_MAINTENANCE_ENABLED:'false',VERCEL:'1',VERCEL_DEPLOYMENT_ID:process.env.DEPLOY||'dpl_a'});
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
 server=app.listen(4799,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:4799';
 await fetch(base+'/api/health');await initialize();
 await db.exec('delete from users where username is null');
 const mkUser=async(u,role,ov)=>{await db.query("insert into users(email,role,username,full_name,password_salt,password_hash,is_active,permission_overrides) values($1,$2,$3,$3,'s',$4,true,$5)",[u+'@t.local',role,u,passwordHash('pw','s'),JSON.stringify(ov)]);
  const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u,password:'pw'})});
  const h={Cookie:(r.headers.get('set-cookie')||'').split(';')[0],Origin:base,'Content-Type':'application/json'};
  return async(m,p,b)=>{const x=await fetch(base+p,{method:m,headers:h,body:b?JSON.stringify(b):undefined});return {status:x.status,body:await x.json().catch(()=>({}))}}};
 const master=await mkUser('m','Master',{});
 const operator=await mkUser('op','Operator',{});
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(new Date()),month=today.slice(0,7);
 const [y,m]=month.split('-').map(Number),next=new Date(Date.UTC(y,m,1)).toISOString().slice(0,10);
 const fr=await build({entryPoints:['backend/src/financeRead.ts'],bundle:true,platform:'node',format:'cjs',write:false,plugins:[{name:'db',setup(b){b.onResolve({filter:/\/db\.js$/},()=>({path:'db',namespace:'t'}));b.onLoad({filter:/.*/,namespace:'t'},()=>({contents:'export const query=(...a)=>globalThis.__q(...a);'}));}}]});
 const frFile=path.resolve('backend/node_modules/.finance-read-check.cjs');writeFileSync(frFile,fr.outputFiles[0].text);
 const {financialRows}=require(frFile);unlinkSync(frFile);
 const expenses=async()=>(await financialRows(async()=>[],month+'-01',next)).filter(r=>r.transaction_type==='expense');

 const pr=await master('POST','/api/purchases',{quantity:3,item:'خيط',notes:''});assert.equal(pr.status,201,JSON.stringify(pr.body));
 const id=pr.body.request.id;
 assert.equal((await master('PATCH',`/api/purchases/${id}/approve`,{})).status,200);
 assert.equal((await expenses()).length,0,'approved is not paid yet');
 assert.equal((await master('PATCH',`/api/purchases/${id}/fulfill`,{unitPrice:12.5,details:''})).status,200);
 const e=await expenses();assert.equal(e.length,1);assert.equal(Number(e[0].amount),37.5);assert.equal(e[0].date,today);assert.match(e[0].description,/خيط × 3/);
 console.log('PASS a bought purchase is one expense:',e[0].description,e[0].amount);

 await db.query("insert into products(product_name,status,quantity) values('قليل','active',2),('كتير','active',50)");
 const notices=async()=>(await master('GET','/api/notifications')).body.notifications.filter(n=>n.kind==='stock');
 assert.equal((await notices()).length,0,'no limit set, no alert');
 assert.equal((await master('PUT','/api/stock/threshold',{threshold:5})).status,200);
 assert.equal((await operator('PUT','/api/stock/threshold',{threshold:1})).status,403);
 const n=await notices();assert.equal(n.length,1);assert.match(n[0].body,/قليل/);assert.equal((await notices()).length,1,'not repeated');
 console.log('PASS low stock alert once:',n[0].body);

 const w=(await db.query("insert into workers(name) values('محمد علي') returning id")).rows[0].id;
 const emp=(await db.query("insert into attendance_employees(code,name,normalized_name,pay_method,pay_rate) values('1','محمد علي','محمد علي','daily',150) returning id")).rows[0].id;
 for(const d of ['01','02'])for(const t of ['09:00','17:00'])await db.query("insert into attendance_punches(employee_id,punched_at,work_date,work_month,movement) values($1,$2,$3,$4,$5)",[emp,`${month}-${d} ${t}`,`${month}-${d}`,month,t]);
 let rows=(await master('GET','/api/finance/workers/attendance?month='+month)).body.rows;
 assert.deepEqual([rows[0].amount,rows[0].workerId,rows[0].added],[300,w,null]);
 const add=()=>master('POST','/api/finance/workers/attendance',{month,items:[{employeeId:emp,workerId:w}]});
 assert.equal((await add()).body.added,1);assert.equal((await add()).body.added,0);
 const l=(await master('GET',`/api/finance/workers/${w}/ledger?from=${month}-01&to=${next}`)).body;
 assert.deepEqual([l.wages,l.entries.length,l.balance],[300,1,300]);
 assert.equal((await operator('GET','/api/finance/workers/attendance?month='+month)).status,403);
 assert.equal((await expenses()).length,1,'earned wages are not cash out');
 console.log('PASS attendance wages added once: 300');

 await db.query("insert into orders(order_number,draft,work_stage,customer_name_snapshot,quantity,price) values('P1',false,'new','عميل',10,100)").catch(e=>console.log(e.message));
 let o=(await master('GET',`/api/finance/order-profit?from=${month}-01&to=${next}`)).body.orders;
 assert.equal(o.length,1);assert.equal(o[0].materials,null);
 assert.equal((await master('PUT','/api/finance/order-profit/'+o[0].id,{materials:200,wages:150})).status,200);
 o=(await master('GET',`/api/finance/order-profit?from=${month}-01&to=${next}`)).body.orders;
 assert.deepEqual([o[0].materials,o[0].wages],[200,150]);
 assert.equal((await operator('GET',`/api/finance/order-profit?from=${month}-01&to=${next}`)).status,403);
 console.log('PASS order costs saved, Master only. price =',o[0].price);
 console.log('ALL PASS');
}finally{if(server)await new Promise(r=>server.close(r));try{unlinkSync(file)}catch{}}
process.exit(0);
