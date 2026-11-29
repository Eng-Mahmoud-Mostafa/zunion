-- Operational rollback only: restores old grants, potentially reopening exposure.
-- Requires explicit target verification and a coordinated application rollback.
begin;
set local lock_timeout='5s';
do $$ declare r record; begin
 for r in select * from zunion_security.finance_grants_20261128 loop
  if r.restore_sql<>'' then execute r.restore_sql; end if;
  if not r.rls_enabled then execute format('alter table public.%I disable row level security',r.relation_name); end if;
 end loop;
end $$;
do $$ declare p record; begin
 if to_regclass('zunion_security.finance_policies_20261128') is not null then
  for p in select * from zunion_security.finance_policies_20261128 loop
   if not exists(select 1 from pg_policies where schemaname='public' and tablename=p.relation_name and policyname=p.policy_name) then
    execute p.restore_sql;
   end if;
  end loop;
 end if;
end $$;
commit;
