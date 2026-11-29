import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const db=new PGlite();
try {
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create table transactions(id uuid primary key default gen_random_uuid(),date date,amount numeric,description text);
 insert into transactions(date,amount,description) values('2026-10-01',25.25,'original');`);
 const migration=await fs.readFile(new URL('../supabase/migrations/20261128_finance_details.sql',import.meta.url),'utf8');
 await db.exec(migration);await db.exec(migration);
 const original=(await db.query("select amount::text,description,receipt_number,quantity from transactions")).rows[0];
 assert.deepEqual(original,{amount:'25.25',description:'original',receipt_number:null,quantity:null});
 const first=(await db.query("insert into transactions(date,amount,quantity,unit_price) values('2026-11-01',25.50,3,8.50) returning receipt_number")).rows[0];
 const second=(await db.query("insert into transactions(date,amount) values('2026-11-01',2) returning receipt_number")).rows[0];
 assert.match(first.receipt_number,/^F-\d{12}$/);assert.notEqual(first.receipt_number,second.receipt_number);
 await assert.rejects(db.query("insert into transactions(date,amount,quantity,unit_price) values('2026-11-01',10,3,8.50)"),/transactions_item_total_valid/);
 await assert.rejects(db.query("insert into transactions(date,amount,supplier_id) values('2026-11-01',10,gen_random_uuid())"),/foreign key/);
 for(const role of ['anon','authenticated']){
  await db.exec(`set role ${role}`);
  await assert.rejects(db.query('select * from suppliers'),/permission denied/);
  await assert.rejects(db.query('select * from payment_sources'),/permission denied/);
  await assert.rejects(db.query("select nextval('finance_receipt_number_seq')"),/permission denied/);
  await db.exec('reset role');
 }
 assert.equal((await db.query('select count(*)::int count from suppliers')).rows[0].count,0);
 assert.equal((await db.query('select count(*)::int count from payment_sources')).rows[0].count,0);
 console.log('PASS financial metadata migration: repeatable, original row preserved, unique new receipts, exact item totals, valid supplier links and rejected browser access.');
} finally {await db.close();}
