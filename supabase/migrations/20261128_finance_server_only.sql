-- Apply to EACH verified business database, in a controlled release window.
-- No financial rows are inserted, updated or deleted. Back up effective grants
-- first; rollback restores the previous privileges, including insecure ones, so
-- use rollback only together with a reviewed application rollback.
begin;
set local lock_timeout = '5s';
create schema if not exists zunion_security;
revoke all on schema zunion_security from public;
create table if not exists zunion_security.finance_grants_20261128 (
  relation_name text primary key, rls_enabled boolean not null, restore_sql text not null
);
revoke all on zunion_security.finance_grants_20261128 from public;
alter table zunion_security.finance_grants_20261128 enable row level security;
do $migration$
declare t record; g record; restore text; role_name text; column_names text;
begin
 for t in select c.oid,c.relname,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind in ('r','p') and c.relname in (
  'transactions','orders','order_items','customers','customer_accounts','customer_account_transactions',
  'customer_account_periods','customer_account_transfers','monthly_periods','expenses','incomes',
  'users','users_profile','roles','company_settings','app_settings','suppliers','payment_sources',
  'finance_maintenance_state','finance_maintenance_unlocks','finance_maintenance_attempts')
 loop
  restore := '';
  for g in select a.*,case when a.grantee=0 then 'PUBLIC' else quote_ident(pg_get_userbyid(a.grantee)) end as grantee_name
   from aclexplode((select relacl from pg_class where oid=t.oid)) a
   where a.grantee=0 or pg_get_userbyid(a.grantee) in ('anon','authenticated')
  loop
   restore := restore || format('GRANT %s ON public.%I TO %s%s;',g.privilege_type,t.relname,g.grantee_name,case when g.is_grantable then ' WITH GRANT OPTION' else '' end);
  end loop;
  for g in select a.attname,x.*,case when x.grantee=0 then 'PUBLIC' else quote_ident(pg_get_userbyid(x.grantee)) end as grantee_name
   from pg_attribute a cross join lateral aclexplode(a.attacl) x
   where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped and (x.grantee=0 or pg_get_userbyid(x.grantee) in ('anon','authenticated'))
  loop
   restore := restore || format('GRANT %s (%I) ON public.%I TO %s%s;',g.privilege_type,g.attname,t.relname,g.grantee_name,case when g.is_grantable then ' WITH GRANT OPTION' else '' end);
  end loop;
  insert into zunion_security.finance_grants_20261128 values(t.relname,t.relrowsecurity,restore) on conflict do nothing;
  select string_agg(quote_ident(attname),',') into column_names from pg_attribute where attrelid=t.oid and attnum>0 and not attisdropped;
  foreach role_name in array array['PUBLIC','anon','authenticated'] loop
   if role_name='PUBLIC' or exists(select 1 from pg_roles where rolname=role_name) then
    execute format('REVOKE ALL ON public.%I FROM %s',t.relname,case when role_name='PUBLIC' then role_name else quote_ident(role_name) end);
    execute format('REVOKE SELECT (%s), INSERT (%s), UPDATE (%s), REFERENCES (%s) ON public.%I FROM %s',column_names,column_names,column_names,column_names,t.relname,case when role_name='PUBLIC' then role_name else quote_ident(role_name) end);
   end if;
  end loop;
  execute format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t.relname);
 end loop;
end $migration$;
do $$ begin
 if to_regclass('public.transactions') is not null then
  create index if not exists finance_transactions_date_id_idx on public.transactions(date,id);
 end if;
 if to_regclass('public.customer_account_transactions') is not null then
  create index if not exists finance_customer_date_idx on public.customer_account_transactions(customer_id,txn_date);
 end if;
end $$;
commit;

-- Verification must ALSO inspect views, SECURITY DEFINER functions and inherited
-- role privileges. Do not deploy solely because these table grants were revoked.
