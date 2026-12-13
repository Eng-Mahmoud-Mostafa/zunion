// WhatsApp client messages against an in-memory database and a fake Meta endpoint.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
const require=createRequire(new URL('../backend/package.json',import.meta.url));const {build}=require('esbuild');
const db=new PGlite();globalThis.__q=async(sql,params)=>{if(params?.length){const r=await db.query(sql,params);return {rows:r.rows}}const r=await db.exec(sql);return {rows:r.at(-1)?.rows??[]}};
const out=await build({entryPoints:['backend/src/whatsapp.ts'],bundle:true,format:'esm',platform:'node',write:false,plugins:[{name:'db',setup(b){b.onResolve({filter:/\/db\.js$/},()=>({path:'db',namespace:'t'}));b.onLoad({filter:/.*/,namespace:'t'},()=>({contents:'export const query=(...a)=>globalThis.__q(...a);'}))}}]});
const w=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));

for(const [input,expected] of [['01012345678','201012345678'],['+20 101 234 5678','201012345678'],['00201112345678','201112345678'],['1212345678','201212345678'],['٠١٥١٢٣٤٥٦٧٨','201512345678'],['+966501234567','966501234567'],['22668899',null],['01312345678',null],['',null],['+20123',null]]) assert.equal(w.whatsappNumber(input),expected,input);
console.log('PASS phone numbers');

await db.exec('create table orders(id uuid primary key);create table audit_logs(action text,entity_type text,entity_id uuid,new_value_json jsonb)');
await db.exec(w.WHATSAPP_DDL);
const calls=[];let failNext=false;
globalThis.fetch=async(url,init)=>{calls.push({url,body:JSON.parse(init.body),auth:init.headers.Authorization});if(failNext){failNext=false;return {ok:false,status:400,json:async()=>({error:{code:132001,message:'template not found'}})}}return {ok:true,status:200,json:async()=>({messages:[{id:'wamid.'+calls.length}]})}};
const order=async(extra)=>{const id=crypto.randomUUID();await db.query('insert into orders values($1)',[id]);return {id,order_number:'00100',customer_name_snapshot:'أحمد  \n علي',phone_snapshot:'01012345678',delivery_date:'2026-12-20',work_stage:'new',draft:false,...extra}};
const sent=()=>calls.splice(0).map(c=>c.body.template.name.replace('zunion_order_',''));

let o=await order();await w.sendOrderWhatsApp(null,o);assert.equal(calls.length,0);console.log('PASS off until keys are set');
Object.assign(process.env,{WHATSAPP_ACCESS_TOKEN:'test-token',WHATSAPP_PHONE_NUMBER_ID:'123'});

await w.sendOrderWhatsApp(null,o);
assert.equal(calls[0].url,'https://graph.facebook.com/v24.0/123/messages');assert.equal(calls[0].auth,'Bearer test-token');assert.equal(calls[0].body.to,'201012345678');
assert.deepEqual(calls[0].body.template.components[0].parameters.map(p=>p.text),['أحمد علي','00100','20/12/2026']);
assert.deepEqual(sent(),['created']);
const operation={...o,work_stage:'operation'};await w.sendOrderWhatsApp(o,operation);assert.equal(calls[0].body.template.components[0].parameters.length,2);assert.deepEqual(sent(),['operation']);
await w.sendOrderWhatsApp(operation,operation);await w.sendOrderWhatsApp(o,operation);assert.deepEqual(sent(),[],'no repeats');
await w.sendOrderWhatsApp(operation,{...o,work_stage:'finishing'});await w.sendOrderWhatsApp(operation,{...o,work_stage:'completed'});assert.deepEqual(sent(),['finishing']);
console.log('PASS each stage once');

const draft=await order({draft:true,work_stage:'new'});await w.sendOrderWhatsApp(null,draft);assert.deepEqual(sent(),[]);
await w.sendOrderWhatsApp(draft,{...draft,draft:false,work_stage:'operation'});assert.deepEqual(sent(),['created','operation']);
const old=await order({work_stage:'operation'});await w.sendOrderWhatsApp(old,{...old,details:'edit'});assert.deepEqual(sent(),[],'editing an older order stays silent');
await w.sendOrderWhatsApp(null,await order({phone_snapshot:'123'}));assert.deepEqual(sent(),[]);
console.log('PASS drafts, edits and unusable numbers');

const f=await order();failNext=true;const quiet=console.error;console.error=()=>{};await w.sendOrderWhatsApp(null,f);console.error=quiet;sent();
const row=async()=>(await db.query("select status,error from whatsapp_messages where order_id=$1",[f.id])).rows[0];
assert.equal((await row()).status,'failed');assert.match((await row()).error,/132001/);
await w.sendOrderWhatsApp(null,f);assert.deepEqual(sent(),['created']);assert.equal((await row()).status,'sent');
assert.equal((await db.query("select count(*)::int n from audit_logs where action='WHATSAPP_FAILED'")).rows[0].n,1);
console.log('PASS failures are recorded and can be retried');
await db.close();
