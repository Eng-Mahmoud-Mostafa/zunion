# Financial security and workspaces — release blocked

Status on 2026-11-28: source repairs and isolated validation implemented. **Not a completed production release.** No production financial records, policies, roles or configuration were changed. Do not push this branch into an automatic production deployment.

## Implemented locally

- Browser financial reads use authenticated backend endpoints; the direct anonymous transaction-read path and failed-save local-success fallback are removed.
- Finance writes require `dailyAccounts.view`, the maintenance unlock, and the relevant `expenses.create`/`revenues.create` permission. Money/date/type validation rejects invalid input. A deterministic account-scoped transaction ID prevents duplicate concurrent submissions and retries, including a lost successful response. A failed request retains form data and cannot update balances as a success.
- The role editor's Supabase authority, when configured, supplies profiles, role grants, user overrides and notification eligibility. Otherwise, the local PostgreSQL authority is used. No union with old defaults or stale shadow roles is performed. Every protected request resolves current authorization; inactive/missing profiles, revoked claims and authority outages fail closed. The browser and server share the same typed permission registry/calculation. Existing role rows are not overwritten or migrated.
- Server maintenance verification uses a protected salted scrypt verifier, shared PostgreSQL rate counters and random, hashed, session-bound unlock tokens. Unlock lifetime is at most 15 minutes or the remaining login lifetime. Cookies are HttpOnly, SameSite Strict, Secure in production. Configuration generations invalidate old unlocks. The requested password is configured as a verifier only in ignored local server environment files; no raw password or verifier is compiled into the client.
- Year then Arabic month selection opens a unique floating monthly window using `DraggableDialog`. Drag/resize/minimize/maximize/restore/close, retained tabs/filters/form state, existing-window focus, open-window launcher and mobile fullscreen layout are provided. No comparison feature exists.
- General transactions use bounded period reads, page navigation and decimal-string/integer summation; internal transfer types are excluded from cash totals. A customer monthly statement reuses the existing deduplicated order/manual ledger, with an opening balance and database running totals. Backdating a new customer posting before its current accounting period is rejected; retries of an already persisted posting still work after period closure.
- Monetary display preserves two decimal places. Order links use the existing order-details handler. The general print action explicitly prints the displayed page. Customer printing refuses to present a partial paginated statement as complete; narrow the date range to 100 rows or fewer.

## Actual production access findings

- The Vercel project `zunion` is accessible. Its production export returns literal `[SENSITIVE]` values for credentials; this is not usable database access.
- The current deployed frontend references Supabase project `qjpghivrxvwruxtvatcb`. Its hostname returned `ENOTFOUND` from this environment.
- A read-only attempt to query that project's policies through Supabase's management API returned HTTP **403**, stating the available account lacks privileges. The other projects visible to that account are not Zunion and were not modified.
- The deployed `/api/health` returned database `ok`. That establishes a working backend connection, but grants no ability to inspect its policies, compare its permission stores, or certify financial data preservation.
- Accordingly, **actual production RLS policies, anonymous financial rejection and before/after production record fingerprints remain unverified**. No production migration or deployment was attempted.

## Missing approved inputs and unfinished features

All three approved images are absent from the supplied attachments:

1. الحركات المالية (first screenshot).
2. يومية المورد (second screenshot).
3. حساب يومية العميل (third screenshot).

The existing finance and customer designs are reused; visual fidelity to the missing screenshots is not certified. The checked-in schema contains no supplier entity or transaction-to-supplier relationship. The supplier tab explicitly reports unavailable; it does not manufacture suppliers, reuse customer identities as suppliers, or show invented balances. Implement the approved supplier view after inspecting the actual schema and reference.

Weekly/quarterly/annual financial close and net-transfer actions are also not implemented in the current finance dashboard. Existing customer-account period/transfer behavior is preserved separately and is not repurposed as global financial-period closing. Historical global accounting semantics and supplier/payment-source mappings require the live inventory before implementing those actions. No fabricated close/transfer controls were added.

The chosen source calculation is tested in isolation, but preserving all legitimate production grants still requires the read-only cross-store comparison. Neither conflicting store has been overwritten to force agreement.

## Safe migration and production checks

1. Restore an authorized connection to the **actual Zunion** PostgreSQL and Supabase project. Configure protected environment variables outside chat and Git. Confirm targets match the deployed backend and transaction REST store; do not substitute another reachable project.
2. Run `scripts/inventory-permission-stores.mjs` with the protected variables documented in the existing authorization audit. Review roles, IDs and legitimate grants before changing authority in production.
3. Run `node scripts/audit-finance-production.mjs ABSOLUTE_PRIVATE_DIRECTORY` with `ZUNION_TARGET_ENV=production`, protected `DATABASE_URL`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY`/`SUPABASE_ANON_KEY`. It is read-only and records relation policies, table/column grants, inherited roles, SECURITY DEFINER routines, view inventory, anonymous probes and financial row fingerprints outside the checkout. Review views/functions individually; revoking base-table grants alone is not proof that all exposures are closed.
4. Review and apply `supabase/migrations/20261128_finance_server_only.sql` to every verified business database involved. It saves original grants/RLS state in a private schema and revokes browser/public table and column access without editing financial rows. It adds period lookup indexes with a five-second lock timeout. It is repeatable. Do not run the full bootstrap schema over production as a substitute for this migration.
5. Re-run the audit, verify actual anonymous/unauthorized rejection, and compare counts/fingerprints with the pre-migration inventory. `supabase/rollback_finance_server_only.sql` restores previous privileges/RLS state; it may reopen the old vulnerability and must only accompany a reviewed application rollback. Harmless lookup indexes remain in place on access rollback.
6. Complete supplier and approved-layout acceptance checks, verify all live relationships/receipts/transfers, configure maintenance, then deploy a tested release candidate through the existing Vercel workflow and verify production. No fake financial records may be created in production.

## Maintenance configuration

Server-only variables:

```dotenv
FINANCE_MAINTENANCE_ENABLED=true
FINANCE_MAINTENANCE_VERIFIER=scrypt:<32-hex-salt>:<64-hex-derived-key>
FINANCE_MAINTENANCE_VERSION=<new-version-for-each-configuration-change>
```

Generate the verifier with Node scrypt using a random 16-byte hex salt and a 32-byte derived key, delivering the password through protected input. No plaintext-password environment variable is needed. Missing/invalid verifier fails closed while enabled.

Set `FINANCE_MAINTENANCE_ENABLED=false` to remove the password gate and sidebar lock indicator while preserving normal permissions and financial data. Rotate `FINANCE_MAINTENANCE_VERSION` whenever disabling/re-enabling/changing maintenance configuration, including on non-Vercel hosts. Vercel deployment identity also participates in invalidation. Do not share or commit the verifier, cookie secret, unlock cookie or service credentials.

## Validation

- `node scripts/check-finance-security.mjs`: isolated real HTTP endpoints with in-memory PostgreSQL; actual role PATCH revocation, fresh/stale sessions, unauthorized/anonymous/legacy-route rejection, mutation validation, duplicate concurrent retry, changed-payload conflict, lost-response recovery, persistence/auth/database outages, account-bound/expired unlock rejection, rate limiting, disable/re-enable invalidation, actual PostgreSQL table/column rejection and migration repeat/rollback with a preserved record.
- `node scripts/check-finance-client.mjs`: backend/auth/permission/network failures never become local saves, missing persistence confirmation fails, successful persistence alone invalidates balances, and month/page parameters are sent.
- `node scripts/check-account-ledger.mjs`: existing real database accounting regression suite; charges, payments, receipts, draft exclusion, running balances, paging, atomic rollback, closed periods, positive/negative/zero net transfers, immutable history, retry after close, fractional amounts and report failure.
- `scripts/check-permissions.ts`, `scripts/check-role-guards.ts`, `scripts/check-notification-recipients.mjs`, and `scripts/check-workflow-api.mjs`: permission catalog, protected Master behavior, notification audience and unrelated mutation guards. The unrelated workflow unit fixture supplies authorization separately; the finance suite tests the real authority resolver.
- Backend TypeScript build and frontend production build pass. The existing large-bundle warning remains.
- Playwright against `scripts/serve-finance-review.mjs` (loopback only, in-memory fixtures): incorrect/correct unlock, year then month, exactly three tabs, empty month, order callback, drag, resize, maximize/restore, minimize/restore, multiple months, existing-window focus with retained position/selected tab and a 390px mobile viewport. A rejected save retained the entered amount/description and two existing rows; retry after clearing the injected failure produced exactly one third row and updated the confirmed totals. These fixture tests do not constitute production accounting or screenshot approval.

No production data-integrity verification, production policy repair, supplier acceptance or deployment success is claimed by these local results.
