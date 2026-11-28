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
commit;
