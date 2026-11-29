import { isAccountDate } from './accountDates.js';
import { decimalSum } from './financeRead.js';
import type { SqlRunner } from './periodStore.js';

export const FINANCIAL_PERIOD_DDL=`
create table if not exists financial_periods (
 id uuid primary key default gen_random_uuid(),kind text not null check(kind in ('week','month','quarter','year')),
 from_date date not null,to_date date not null,opened_by text not null,created_at timestamptz not null default now(),
 closed_at timestamptz,closed_by text,income numeric,expense numeric,closing_balance numeric,
 unique(kind,from_date),check(to_date>from_date)
);
create table if not exists financial_period_transfers (
 id uuid primary key default gen_random_uuid(),source_id uuid not null unique references financial_periods(id),
 target_id uuid not null unique references financial_periods(id),amount numeric not null,
 created_by text not null,created_at timestamptz not null default now(),check(source_id<>target_id)
);
do $$ declare g record; begin
 for g in select distinct c.relname,a.grantee from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(c.relacl) a
 where n.nspname='public' and c.relname in ('financial_periods','financial_period_transfers') and (a.grantee=0 or pg_get_userbyid(a.grantee) in ('anon','authenticated')) loop
 execute format('revoke all on public.%I from %s',g.relname,case when g.grantee=0 then 'PUBLIC' else quote_ident(pg_get_userbyid(g.grantee)) end);
 end loop;
end $$;
alter table financial_periods enable row level security;
alter table financial_period_transfers enable row level security;
`;
export type FinancialPeriodKind='week'|'month'|'quarter'|'year';
const failure=(message:string)=>Object.assign(new Error(message),{status:409});
export function calendarPeriod(kind:FinancialPeriodKind,anchor:string){
 if(!isAccountDate(anchor))throw Object.assign(new Error('التاريخ غير صحيح'),{status:400});
 const date=new Date(`${anchor}T00:00:00Z`),year=date.getUTCFullYear(),month=date.getUTCMonth();
 if(year<2000||year>2100)throw Object.assign(new Error('السنة خارج النطاق المحاسبي المدعوم'),{status:400});
 let from:Date,to:Date;
 if(kind==='week'){from=new Date(date);from.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);to=new Date(from);to.setUTCDate(from.getUTCDate()+7);}
 else if(kind==='month'){from=new Date(Date.UTC(year,month,1));to=new Date(Date.UTC(year,month+1,1));}
 else if(kind==='quarter'){const first=Math.floor(month/3)*3;from=new Date(Date.UTC(year,first,1));to=new Date(Date.UTC(year,first+3,1));}
 else {from=new Date(Date.UTC(year,0,1));to=new Date(Date.UTC(year+1,0,1));}
 return {from:from.toISOString().slice(0,10),to:to.toISOString().slice(0,10)};
}
// All financial posting and close operations take the same transaction lock,
// including the REST write, so the snapshot cannot race a confirmed posting.
export async function lockFinancialPosting(run:SqlRunner){await run("set local lock_timeout='5s'");await run('select pg_advisory_xact_lock(20261128,1)');}
export async function assertFinancialDateOpen(run:SqlRunner,date:string){
 const exists=await run("select to_regclass('public.financial_periods') is not null as ready");
 if(!exists.rows[0]?.ready)return; // An older schema cannot contain closed periods.
 const closed=await run('select id from financial_periods where closed_at is not null and from_date <= $1::date and to_date > $1::date limit 1',[date]);
 if(closed.rows.length)throw failure('الفترة المالية مغلقة. لا يمكن تغيير حركاتها بعد ترحيل الصافي');
}
export async function openFinancialPeriod(run:SqlRunner,kind:FinancialPeriodKind,anchor:string,actor:string){
 await lockFinancialPosting(run);const range=calendarPeriod(kind,anchor);
 const result=await run(`insert into financial_periods(kind,from_date,to_date,opened_by) values($1,$2,$3,$4)
 on conflict(kind,from_date) do update set from_date=excluded.from_date returning *`,[kind,range.from,range.to,actor]);
 return result.rows[0];
}
export async function transferFinancialPeriod(run:SqlRunner,sourceId:string,targetId:string,actor:string,today:string,readRows:(from:string,to:string)=>Promise<Record<string,any>[]>){
 await lockFinancialPosting(run);
 const existing=await run('select * from financial_period_transfers where source_id=$1',[sourceId]);
 if(existing.rows[0]){if(existing.rows[0].target_id!==targetId)throw failure('تم ترحيل هذه الفترة إلى حساب آخر');return existing.rows[0];}
 const periods=await run("select *,to_char(from_date,'YYYY-MM-DD') from_text,to_char(to_date,'YYYY-MM-DD') to_text from financial_periods where id=any($1::uuid[]) order by from_date for update",[[sourceId,targetId]]);
 const source=periods.rows.find(p=>p.id===sourceId),target=periods.rows.find(p=>p.id===targetId);
 if(!source||!target||source.id===target.id||source.kind!==target.kind||source.to_text!==target.from_text)throw failure('اختر فترتين متتاليتين من نفس النوع');
 if(source.closed_at||target.closed_at||source.to_text>today)throw failure('لا يمكن ترحيل فترة لم تنتهِ أو فترة مغلقة');
 const incoming=await run('select amount::text from financial_period_transfers where target_id=$1',[source.id]);
 const rows=await readRows(source.from_text,source.to_text);
 const income=decimalSum(rows.filter(r=>['income','إيراد','الإيراد','الايراد'].includes(r.transaction_type)).map(r=>r.amount));
 const expense=decimalSum(rows.filter(r=>['expense','مصروف','مصروفات'].includes(r.transaction_type)).map(r=>r.amount));
 const closing=decimalSum([incoming.rows[0]?.amount??'0',income,`-${expense}`]);
 await run('update financial_periods set closed_at=now(),closed_by=$2,income=$3,expense=$4,closing_balance=$5 where id=$1',[source.id,actor,income,expense,closing]);
 const transfer=await run('insert into financial_period_transfers(source_id,target_id,amount,created_by) values($1,$2,$3,$4) returning *',[source.id,target.id,closing,actor]);
 return transfer.rows[0];
}
