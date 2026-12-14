// The public order status page: searches return only "ready or not", for the asked order or customer.
import assert from 'node:assert/strict';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(path.resolve('backend/package.json'));
const {build}=require('esbuild');
const {PGlite}=await import(pathToFileURL(path.resolve('node_modules/@electric-sql/pglite/dist/index.js')));
const out=await build({entryPoints:['backend/src/tracking.ts'],bundle:true,platform:'node',format:'esm',write:false,logLevel:'error',plugins:[{name:'db',setup(b){b.onResolve({filter:/\/db\.js$/},()=>({path:'db',namespace:'t'}));b.onLoad({filter:/.*/,namespace:'t'},()=>({contents:'export const query=()=>{};'}));}}]});
const m=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
const db=new PGlite();
await db.exec(`create table customers(id int primary key,code text,phone text);
create table orders(order_number text,customer_id int,customer_code_snapshot text,phone_snapshot text,work_stage text,status text,draft boolean default false);
insert into customers values(1,'A-0001','01000000001'),(2,'A-0002','01000000002');
insert into orders values('00001',1,'A-0001','01000000001','completed','READY',false),('00002',1,'A-0001','01000000001','operation','SENT_TO_WORKER',false),
('00003',1,'A-0001','01000000001','completed','DELIVERED',false),('00004',1,'A-0001','01000000001','cancelled','CANCELLED',false),('00005',1,'A-0001','01000000001','new','NEW',true),('00006',2,'A-0002','01000000002','finishing','WORKER_DONE',false);`);
const find=(kind,term)=>m.findTrackedOrders((sql,params)=>db.query(sql,params),{kind,term:m.searchTerm(term)});
const pending=[{order_number:'00002',ready:false},{order_number:'00001',ready:true}];
for(const term of ['A-0001',' a-0001 ','01000000001','+201000000001','٠١٠٠٠٠٠٠٠٠١'])assert.deepEqual(await find('customer',term),pending,term);
assert.deepEqual(await find('order','6'),[{order_number:'00006',ready:false}]);
assert.deepEqual(await find('order','00003'),[{order_number:'00003',ready:true}]);
for(const [kind,term] of [['order','00004'],['order','00005'],['order','%'],['order',''],['customer',''],['customer','%'],['customer',"' or 1=1 --"],['customer','0100']])assert.deepEqual(await find(kind,term),[],kind+' '+term);
const page=m.trackingPage({kind:'customer',term:'"><x>'},pending);
assert.ok(page.includes('قيد التنفيذ')&&page.includes('جاهز')&&!page.includes('<x>')&&!page.includes('01000000001'));
assert.ok(m.trackingPage({kind:'order',term:'9'},[]).includes('لم نجد أوردر'));
await db.close();
console.log('PASS order status page searches and escaping');
