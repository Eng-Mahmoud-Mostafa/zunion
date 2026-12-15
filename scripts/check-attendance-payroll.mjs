// حساب المرتبات من الحضور (salaries.view): real server code, in-memory database. Never touches production.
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

 const supervisor=await mkUser('sup','Supervisor',{});               // import.export, no salaries.view
 const hr=await mkUser('hr','Supervisor',{allow:['salaries.view']}); // may see salaries
 const row=(code,name,dt,mv)=>({code,name,datetime:dt,movement:mv,adjusted:'',exception:''});
 // 1 hourly: 2 days (8h + 4h). 2 daily: 3 days. 3 monthly: 2 days. 4 hourly: one day with only a check-in. 5: no method.
 const rows=[
  row('1','ساعة','01/03/2026 08:00 ص','حضور'),row('1','ساعة','01/03/2026 04:00 م','إنصراف'),
  row('1','ساعة','02/03/2026 09:00 ص','حضور'),row('1','ساعة','02/03/2026 01:00 م','إنصراف'),
  ...[1,2,3].flatMap(d=>[row('2','يوم',`0${d}/03/2026 08:00 ص`,'حضور'),row('2','يوم',`0${d}/03/2026 05:00 م`,'إنصراف')]),
  ...[1,2].flatMap(d=>[row('3','شهر',`0${d}/03/2026 08:00 ص`,'حضور'),row('3','شهر',`0${d}/03/2026 05:00 م`,'إنصراف')]),
  row('4','ناقص','01/03/2026 08:00 ص','حضور'),row('4','ناقص','02/03/2026 08:00 ص','حضور'),row('4','ناقص','02/03/2026 02:00 م','إنصراف'),
  row('5','بلا','01/03/2026 08:00 ص','حضور'),row('5','بلا','01/03/2026 04:00 م','إنصراف'),
 ];
 // Importing needs import.export only; payroll data is hidden without salaries.view.
 const imp=await supervisor('POST','/api/attendance/import',{rows});assert.equal(imp.status,200,JSON.stringify(imp.body));
 assert.equal(imp.body.unsetPayEmployees,undefined,'no salary info in the import reply without salaries.view');
 const ids=Object.fromEntries((await db.query("select code,id from attendance_employees")).rows.map(r=>[r.code,r.id]));
 console.log('PASS import works for import.export without salaries.view and reveals nothing salary-related');

 // Before methods are set: every employee is «غير محدد» and gets no amount (not 0).
 let p=await hr('GET','/api/attendance/payroll?month=2026-03');assert.equal(p.status,200,JSON.stringify(p.body));
 assert.equal(p.body.unsetCount,5);assert.ok(p.body.employees.every(e=>e.payMethod===null&&e.amount===null));assert.equal(p.body.total,0);
 console.log('PASS employees without a pay method are «غير محدد» with no amount, not silently 0');

 // Setting methods: validation + permission.
 const pay=(u,c,b)=>u('PATCH',`/api/attendance/employees/${ids[c]}/pay`,b);
 assert.equal((await pay(supervisor,'1',{payMethod:'hourly',payRate:10})).status,403,'no salaries.view -> 403');
 assert.equal((await pay(hr,'1',{payMethod:'weekly',payRate:10})).status,400);
 assert.equal((await pay(hr,'1',{payMethod:'hourly'})).status,400,'rate is required');
 assert.equal((await pay(hr,'1',{payMethod:'hourly',payRate:-1})).status,400);
 assert.equal((await hr('PATCH','/api/attendance/employees/'+crypto.randomUUID()+'/pay',{payMethod:'daily',payRate:1})).status,404);
 for(const [c,m,r] of [['1','hourly',10],['2','daily',100],['3','monthly',3000],['4','hourly',10]]) assert.equal((await pay(hr,c,{payMethod:m,payRate:r})).status,200);

 p=await hr('GET','/api/attendance/payroll?month=2026-03');const by=Object.fromEntries(p.body.employees.map(e=>[e.code,e]));
 assert.equal(by['1'].hours,12);assert.equal(by['1'].amount,120,'hourly = hours x rate');
 assert.equal(by['2'].days,3);assert.equal(by['2'].amount,300,'daily = days x rate');
 assert.equal(by['3'].amount,3000,'monthly = fixed salary');
 assert.equal(by['4'].incompleteDays,1);assert.equal(by['4'].hours,6,'check-in without check-out adds 0 hours');assert.equal(by['4'].amount,60);
 assert.equal(by['5'].amount,null);assert.equal(p.body.unsetCount,1);assert.equal(p.body.total,120+300+3000+60);
 console.log('PASS hourly, daily, monthly + missing punch (0 hours, flagged) computed; unset excluded and counted');

 // Re-import of the same sheet changes nothing; a new sheet with extra punches adds only those.
 const again=await supervisor('POST','/api/attendance/import',{rows});assert.equal(again.body.insertedPunches,0);
 p=await hr('GET','/api/attendance/payroll?month=2026-03');assert.equal(p.body.total,3480,'re-import does not double pay');
 await supervisor('POST','/api/attendance/import',{rows:[row('2','يوم','04/03/2026 08:00 ص','حضور'),row('2','يوم','04/03/2026 05:00 م','إنصراف')]});
 p=await hr('GET','/api/attendance/payroll?month=2026-03');assert.equal(p.body.employees.find(e=>e.code==='2').amount,400);
 assert.equal((await hr('GET','/api/attendance/payroll?month=2026-04')).body.employees.length,0,'other months are separate');
 console.log('PASS re-import is idempotent, new punches add only themselves, months are separate');

 // Add a new employee: method + rate are mandatory.
 assert.equal((await hr('POST','/api/attendance/employees',{name:'جديد',code:'9'})).status,400);
 assert.equal((await hr('POST','/api/attendance/employees',{name:'جديد',code:'9',payMethod:'daily'})).status,400);
 assert.equal((await hr('POST','/api/attendance/employees',{name:'',payMethod:'daily',payRate:5})).status,400);
 const created=await hr('POST','/api/attendance/employees',{name:'جديد',code:'9',payMethod:'daily',payRate:150});assert.equal(created.status,201,JSON.stringify(created.body));
 assert.equal((await hr('POST','/api/attendance/employees',{name:'تاني',code:'9',payMethod:'daily',payRate:5})).status,409,'duplicate code');
 assert.equal((await supervisor('POST','/api/attendance/employees',{name:'x',payMethod:'daily',payRate:5})).status,403);
 // an imported punch for that code attaches to the same employee and is paid by its method
 await supervisor('POST','/api/attendance/import',{rows:[row('9','جديد','01/03/2026 08:00 ص','حضور'),row('9','جديد','01/03/2026 05:00 م','إنصراف')]});
 p=await hr('GET','/api/attendance/payroll?month=2026-03');assert.equal(p.body.employees.find(e=>e.code==='9').amount,150);
 console.log('PASS new employee requires method + rate and is paid from imports by code');

 // Nobody without salaries.view sees salary data anywhere.
 for(const path of ['/api/attendance/payroll?month=2026-03']) assert.equal((await supervisor('GET',path)).status,403);
 const list=await supervisor('GET','/api/attendance/employees');assert.equal(list.status,200);
 assert.ok(list.body.employees.every(e=>!('pay_method' in e)&&!('pay_rate' in e)),'employee list hides pay fields');
 assert.ok('pay_rate' in (await hr('GET','/api/attendance/employees')).body.employees[0]);
 const audit=(await db.query("select action from audit_logs where entity_type='attendance_employees'")).rows.map(r=>r.action);
 assert.ok(audit.includes('ATTENDANCE_PAY_UPDATED')&&audit.includes('ATTENDANCE_EMPLOYEE_CREATED'));
 console.log('PASS pay data is hidden from anyone without salaries.view; changes are audited');
 console.log('ALL PASS');
}finally{if(server)await new Promise(r=>server.close(r));try{unlinkSync(file)}catch{}}
process.exit(0);
