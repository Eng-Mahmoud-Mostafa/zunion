-- Non-destructive application rollback: keep all posted receipts, identities and
-- relationships intact. The previous application ignores the additive columns.
-- Do not DROP these columns/tables after users have recorded real data.
begin;
set local lock_timeout='5s';
alter table public.transactions alter column receipt_number drop default;
-- Access remains server-only, and existing metadata constraints stay enforced.
commit;
