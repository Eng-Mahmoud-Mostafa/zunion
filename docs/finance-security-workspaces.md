# Financial security and workspaces — release blocked

Status on 2026-11-28: source repairs and isolated validation implemented. **Not a completed production release.** No production financial records or role assignments were changed. The reversible database grant repair has now been applied to the signed-in Zunion project; see the live audit update below. Do not push this branch into an automatic production deployment.

## Implemented locally

- Browser financial reads use authenticated backend endpoints; the direct anonymous transaction-read path and failed-save local-success fallback are removed.
- Finance writes require `dailyAccounts.view`, the maintenance unlock, and the relevant `expenses.create`/`revenues.create` permission. Money/date/type validation rejects invalid input. A deterministic account-scoped transaction ID prevents duplicate concurrent submissions and retries, including a lost successful response. A failed request retains form data and cannot update balances as a success.
- The role editor's Supabase authority, when configured, supplies profiles, role grants, user overrides and notification eligibility. Otherwise, the local PostgreSQL authority is used. No union with old defaults or stale shadow roles is performed. Every protected request resolves current authorization; inactive/missing profiles, revoked claims and authority outages fail closed. The browser and server share the same typed permission registry/calculation. Existing role rows are not overwritten or migrated.
- Server maintenance verification uses a protected salted scrypt verifier, shared PostgreSQL rate counters and random, hashed, session-bound unlock tokens. Unlock lifetime is at most 15 minutes or the remaining login lifetime. Cookies are HttpOnly, SameSite Strict, Secure in production. Configuration generations invalidate old unlocks. The requested password is configured as a verifier only in ignored local server environment files; no raw password or verifier is compiled into the client.
- Year then Arabic month selection opens a unique floating monthly window using `DraggableDialog`. Drag/resize/minimize/maximize/restore/close, retained tabs/filters/form state, existing-window focus, open-window launcher and mobile fullscreen layout are provided. No comparison feature exists.
- General transactions use bounded period reads, page navigation and decimal-string/integer summation; internal transfer types are excluded from cash totals. A customer monthly statement reuses the existing deduplicated order/manual ledger, with an opening balance and database running totals. Backdating a new customer posting before its current accounting period is rejected; retries of an already persisted posting still work after period closure.
- Monetary display preserves two decimal places. Order links use the existing order-details handler. The general print action explicitly prints the displayed page. Monthly customer printing follows every filtered page (up to a controlled 50,000-row bound), checks totals for changes during collection, and refuses to print an incomplete statement. Monthly print columns match the approved customer screenshot.

## Actual production access findings

- The Vercel project `zunion` is accessible. Its production export returns literal `[SENSITIVE]` values for credentials; this is not usable database access.
- The current deployed frontend references Supabase project `qjpghivrxvwruxtvatcb`. Its hostname returned `ENOTFOUND` from this environment.
- A read-only attempt to query that project's policies through Supabase's management API returned HTTP **403**, stating the available account lacks privileges. The other projects visible to that account are not Zunion and were not modified.
- The deployed `/api/health` returned database `ok`. That establishes a working backend connection, but grants no ability to inspect its policies, compare its permission stores, or certify financial data preservation.
- Accordingly, **actual production RLS policies, anonymous financial rejection and before/after production record fingerprints remain unverified**. No production migration or deployment was attempted.

## Approved screenshots received; remaining release work

All three screenshot references were received and inspected on 2026-11-28:

1. الحركات المالية: green income, red expenses, blue net, configured source cards, separate income/expense tables, expense category controls and period actions.
2. يومية المورد: supplier/date controls, income/expense/print actions, three summaries and the eight-column ledger.
3. حساب يومية العميل: customer/party/date controls, three summaries and the nine-column ledger with clickable order references.

The monthly interfaces now implement these layouts without copying sample accounts, amounts, receipts or relationships into live data. Window chrome and removal of redundant month/year selectors follow the original workspace requirements. Existing standalone customer-account management retains its independent layout.

The supplier view now has authenticated server adapters for the existing source contract `suppliers(id,name)` and `transactions.supplier_id` in the original transaction REST database. Reads are scoped by supplier and dates and exclude customer-only receipt rows. Supplier mutation validates the supplier and link column before inserting the single financial record; missing source metadata produces an explicit failure, never an unassigned save. Order references are resolved from existing orders. This contract passes isolated tests but **was not satisfied by the subsequently inspected live Supabase schema**. No supplier tables, supplier identities or synthetic financial records were created. A successful isolated fixture is not evidence of live supplier availability.

Weekly/quarterly/annual financial close and net-transfer actions remain disabled pending verification of existing global accounting semantics. Existing customer-account period/transfer behavior is preserved separately and is not repurposed as global financial closing. Automatic receipt numbering, detailed quantity/unit-price metadata and configured payment-source relationships also require the live schema inventory; absent fields display a dash rather than an invented receipt or value. These are unfinished release requirements, and the branch must not be deployed as a completed financial module.

The chosen source calculation is tested in isolation, but preserving all legitimate production grants still requires the read-only cross-store comparison. Neither conflicting store has been overwritten to force agreement.

## Safe migration and production checks

1. Restore an authorized connection to the **actual Zunion** PostgreSQL and Supabase project. Configure protected environment variables outside chat and Git. Confirm targets match the deployed backend and transaction REST store; do not substitute another reachable project.
2. Run `scripts/inventory-permission-stores.mjs` with the protected variables documented in the existing authorization audit. Review roles, IDs and legitimate grants before changing authority in production.
3. Run `node scripts/audit-finance-production.mjs ABSOLUTE_PRIVATE_DIRECTORY` with `ZUNION_TARGET_ENV=production`, protected `DATABASE_URL`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY`/`SUPABASE_ANON_KEY`. It is read-only and records relation policies, table/column grants, inherited roles, SECURITY DEFINER routines, view inventory, anonymous probes and financial row fingerprints outside the checkout. Review views/functions individually; revoking base-table grants alone is not proof that all exposures are closed.
4. Review and apply `supabase/migrations/20261128_finance_server_only.sql` to every verified business database involved. It saves original grants/RLS state in a private schema and revokes browser/public table and column access without editing financial rows. It adds period lookup indexes with a five-second lock timeout. It is repeatable. Do not run the full bootstrap schema over production as a substitute for this migration.
5. Re-run the audit, verify actual anonymous/unauthorized rejection, and compare counts/fingerprints with the pre-migration inventory. `supabase/rollback_finance_server_only.sql` restores previous privileges/RLS state; it may reopen the old vulnerability and must only accompany a reviewed application rollback. Harmless lookup indexes remain in place on access rollback.
6. Verify the live supplier contract, detailed fields/receipt numbering, configured payment sources and global period actions; complete approved-layout acceptance checks and verify all live relationships/receipts/transfers; configure maintenance, then deploy a tested release candidate through the existing Vercel workflow and verify production. No fake financial records may be created in production.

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

These local results do not certify production. The separate live access repair and unchanged row fingerprints are recorded below; supplier acceptance and deployment remain outstanding.

### Screenshot follow-up validation

The isolated security suite additionally verifies supplier/date scoping, rejection of anonymous supplier reads, supplier-linked persistence and rejection without a supplier source. Screenshot-driven local review uses only loopback fixtures. No sample values from the screenshots are production records.

Browser print verification also confirmed the nine approved customer columns, both filtered fixture rows, and a closing balance of 100.25 from work of 125.50 less payments of 25.25. This was a loopback-only fixture, not a production transaction. The supplier view retains its eight approved columns, and all three views retain exactly the three main tabs.

## Live audit update after browser sign-in — 2026-11-28

The browser authenticated to project `zqfgihbojybskqkcfuxq` (name `zunion`, branch `main`). This is different from the stale `qjpghivrxvwruxtvatcb` URL in the checked local/client configuration. The active project hostname resolves. The previous management-token 403 applies to the old CLI account and does not describe the now-working browser SQL access.

Read-only live inspection confirmed `anon read orders` and `anon read transactions`, both SELECT USING true, with anonymous SELECT grants. All four inspected finance tables (`transactions`, `expenses`, `incomes`, `monthly_periods`) had zero rows. Each ordered-row fingerprint was `d41d8cd98f00b204e9800998ecf8427e`. No supplier/payment-source or customer-ledger/period tables were present in this Supabase project. There were no public SECURITY DEFINER functions or public views in the inspected inventory. Production queue/completion tables had RLS enabled with no granting policies; their broad browser grants were observed but not changed in this finance repair.

Applied the tested `20261128_finance_server_only.sql` access repair through the authenticated SQL editor. Supabase's safeguard also enabled RLS on the private rollback table; the checked-in migration now explicitly includes that same protection. The backup contains 11 existing relation records under `zunion_security.finance_grants_20261128`. No financial-row INSERT, UPDATE or DELETE was executed, and no user/role assignments were changed.

Post-repair verification for transactions/orders/expenses/incomes/monthly_periods: anonymous SELECT false, direct authenticated-role SELECT false, service-role SELECT true. Actual SQL reads under `SET LOCAL ROLE anon` and `SET LOCAL ROLE authenticated` both failed with SQLSTATE 42501 permission denied for transactions. The audit sessions were rolled back and verified restored to postgres. Counts and fingerprints of all four finance tables matched the pre-repair baseline.

Read-only user-store comparison in this project: 18 users, 14 profiles, 14 matching usernames, zero role mismatches and zero override mismatches among matches. Seven configured roles were inspected without changing them. The four user-only records had no password credentials. Their identity mapping and the deployed backend's actual database binding still require reconciliation; these counts do not certify a separate backend store or justify overwriting identities.

A direct connection using the observed session-pooler host and the protected configured password was attempted with TLS verification enabled. It stopped at SELF_SIGNED_CERT_IN_CHAIN, before database authentication, including with the operating system CA store. Certificate validation was not disabled. Direct database access, deployment environment alignment, and the outstanding financial schema/features remain release gates. The application has not been pushed or deployed by this work.


### Verified TLS follow-up

Downloaded the public CA certificate linked by the signed-in project's Database Settings from the official Supabase distribution host. Retrying the observed session-pooler connection with that CA and certificate/hostname validation enabled resolved the certificate-chain failure. The protected configured password was then rejected with PostgreSQL SQLSTATE 28P01. No password reset, credential rotation or repeated password guessing was performed. An authorized current database credential is required to continue the direct cross-store inventory and deployment binding reconciliation.

The backend previously used `rejectUnauthorized: false`. Runtime, migration, seed and password-tool connection setup now share verified TLS configuration. Production always requires TLS; URL SSL parameters cannot override the driver's CA and verification settings. `DATABASE_SSL_CA` accepts a PEM certificate (including escaped newlines), or `DATABASE_SSL_CA_FILE` specifies the official certificate file. The official public certificate is outside the repository, and credentials remain outside Git. Provider-specific CA configuration must be supplied before deployment when system trust alone does not validate the database endpoint.

`node backend/node_modules/tsx/dist/cli.mjs scripts/check-database-tls.ts` exercises pg's actual URL parser, production TLS requirements, custom CA preservation and rejection of insecure production modes. Finance security/client regression checks and the backend TypeScript build pass after this change.
