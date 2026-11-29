# Financial module security and workspaces

Implementation and validation record. Production schema repairs are applied and verified; deployment outcomes are tracked separately in Vercel.

## Verified production stores

- Supabase project `zqfgihbojybskqkcfuxq` is the existing transaction/profile/role store. Its predecessor URL in the deployed configuration no longer resolves. The active project's connection and existing server/public keys were retrieved through the user's authorized access and retained outside Git.
- The deployed backend's `DATABASE_URL` belongs to the existing Vercel-linked Prisma Postgres resource `prisma-postgres-cinnabar-garden`. It is a separate store, with the existing customer-account tables. Its binding is preserved.
- Both connections passed certificate and hostname verification. Backend runtime, migration and administrative tools now share verified TLS configuration; URL SSL options cannot override it. No certificate verification was disabled.
- The cross-store inventory found seven matching configured roles and no role-permission differences. Thirteen backend users match Supabase profiles by username, with matching roles, activation and overrides; IDs differ between stores. Two credential-bearing backend-only accounts remain legitimate local principals. No identities, passwords, assignments or grants were merged or overwritten.

## Authorization and maintenance

Every protected request reloads its principal's activation, token version and overrides and calculates permissions using the same configured role registry used by the role editor. When Supabase is configured, it is the role authority for both principal stores. There is no outage-driven fallback or union with stale role grants. Financial masking, dashboard visibility and financial alerts use effective capabilities rather than a separate Master/Helper label check; customer-ledger mutations require the configured customer edit capability. Operational dashboard counts continue to load when financial figures are locked or unavailable, and unavailable figures are hidden with an explicit notice.

New signed sessions retain the actual authentication source and immutable principal ID. Existing local credential-bearing accounts are checked against their backend identity; Supabase principals are checked in Supabase. Local actors are recorded on new transactions with explicit backend provenance instead of using a backend ID in the Supabase `added_by` foreign key. Old local sessions can require a fresh login. Production startup does not seed users or default passwords, seeded-password fallback is rejected in production/Vercel, and development reset codes cannot be returned in production responses. Credential-generation checks use the actual principal store rather than comparing independent Supabase and backend shadow counters.

The temporary maintenance gate is additional to normal permissions. Its server-only scrypt verifier represents the user-requested password. Unlocks are random, hashed, session-bound, HttpOnly/Secure in production, SameSite Strict and expire within 15 minutes or the login session's remaining lifetime. Shared PostgreSQL account/IP limits constrain incorrect attempts. Missing configuration fails closed. Configuration/deployment generation changes invalidate unlocks. Frontend bundles contain neither the password verifier nor service-role keys.

## Live database access repairs and preservation

`supabase/migrations/20261128_finance_server_only.sql` saves existing grants and RLS states in a private RLS-protected rollback table, revokes existing PUBLIC/anonymous/authenticated table and column grants, enables RLS and adds bounded lookup indexes. Only actually existing grants are revoked; providers that reject even no-op ACL commands do not cause a needless failure. A required revocation is never swallowed or bypassed.

The repair was applied to the verified Supabase project and backend Prisma database. The two audited blanket anonymous policies were backed up and removed, in addition to revoking browser table/column grants. Real Supabase REST anonymous transaction reads returned HTTP 401/SQLSTATE 42501; actual anon/authenticated PostgreSQL role reads also returned 42501. Existing server credentials returned HTTP 200. Prisma exposes no anonymous PostgreSQL role or public table grants, and its application authorization remains enforced on the server. The provider's credential model is described in its [connection documentation](https://www.prisma.io/docs/postgres/database/connecting-to-your-database).

All four inspected Supabase financial tables contained zero records before and after repair, with the same ordered-row fingerprints. Twelve existing backend business tables, including users, roles and all customer-account financial tables, retained identical counts and fingerprints after schema/access migration. No synthetic transactions, suppliers, sources, customers, orders or accounting periods were inserted into production. No financial rows were edited or deleted.

Private audit outputs are outside the checkout. They include schema/policy/grant inventory, record fingerprints, cross-store identity comparison, migration preservation checks and local-candidate read tests against the real stores. They are not frontend artifacts.

## Financial behavior

A save succeeds only after the original backend confirms a persisted record. Stable account-scoped request IDs stay with a draft even when it is edited after an uncertain response and make network retries/concurrent submissions idempotent; changing a payload under the same key returns a conflict. Rejected authentication/permissions, outages, missing confirmation and interrupted responses never become successful local records. Drafts remain available for retry. Totals invalidate only after confirmed persistence. Network and lock waits are bounded. The unused legacy expense/income POST endpoints and legacy monthly-summary report return an explicit 410 notice instead of writing or reporting a second, unreconciled cash ledger. Existing legacy rows remain available through protected historical reads; the approved screens use the single confirmed transaction API and canonical report.

The additive `20261128_finance_details.sql` migration creates empty real supplier/source catalogs and adds nullable historical metadata. New-entry receipt numbers use a database sequence and unique index; historical receipts are not fabricated or backfilled. New quantity/unit-price pairs must equal the transaction amount, validated by server and database. Supplier/source references are validated before writes. Payer names are recorded explicitly. New order links are validated against actual backend orders under orders.view; the legacy Supabase order foreign key remains intact. Supplier ledgers resolve real order numbers and use the existing order-details callback. Catalog creation requires normal financial access, maintenance unlock and an existing income/expense creation permission. No screenshot examples are real configured accounts.

Global financial accounts use separate weekly (Monday-start), monthly, quarterly and annual calendar ranges. Opening the same kind/range focuses the same persisted account. Net carry requires two contiguous periods of the same kind and an ended source period. The backend atomically snapshots exact original income/expense plus incoming carry, closes the source and records one unique transfer. Positive, zero and negative carry are supported. These transfers are opening-balance records, never extra income/expense. Period management requires both existing income and expense creation permissions.

A shared transaction advisory lock coordinates period snapshots, manual financial posting and customer-ledger mutations. Local receipt reads participate in the closing transaction. Closed dates reject new/backdated or edited/deleted postings; a confirmed idempotent retry still succeeds after closure. Source-read/database failure rolls back closure. Customers with recorded balances/ledger/period history cannot be deleted, and paid/ledger-linked orders cannot be deleted to erase financial history.

Customer statements retain the existing order/manual ledger union, draft exclusion, exact running balances, receipt metadata and opening balances. Transfers are not counted as customer payments or cash income a second time. Customer period logic remains distinct from global finance accounts.

## Approved interface

All three attached screenshots were accessible and inspected: general transactions, supplier daily ledger and customer daily account. Their red/white RTL layout, summary cards and approved table columns are implemented. No comparison feature exists.

Year selection leads to Arabic month selection and a unique floating monthly workspace. Drag, resize, minimize, maximize, restore, focus, multiple simultaneous months, retained form/filter/tab/window state, expiry suspension and practical mobile fullscreen behavior use the existing window system. There are exactly three main tabs: الحركات المالية, حساب يومية العميل, يومية المورد. Order links use the existing order-details callback.

The source section lists actual configured/recorded sources, including correctly empty configured accounts. Users can add real source/supplier names through confirmed server operations. The transaction form supports real item/quantity/unit-price metadata. Calendar account actions and net carry use a small management dialog and preserve the main approved layouts.

Print output labels displayed-page limitations where relevant. Monthly customer printing collects every filtered page up to a controlled bound, detects changing totals and refuses incomplete statements.

## Validation

- `node scripts/check-finance-security.mjs`: real isolated HTTP authorization, fresh/stale/local principals, revocation, normal permissions and maintenance, persistence/idempotency/failures, suppliers/sources, metadata validation, closed-period posting/retry and real PostgreSQL ACL migration repeat/rollback/preservation.
- `node scripts/check-finance-client.mjs`: API/auth/permission/network rejection and missing confirmation never become local saves or balance updates.
- `node scripts/check-finance-details.mjs`: repeatable additive migration, preserved original row, unique new receipts, correct item totals, valid links and rejected browser access.
- `node backend/node_modules/tsx/dist/cli.mjs scripts/check-financial-periods.ts`: calendar bounds, duplicate opening, atomic rollback, contiguous ranges, future-close rejection, positive/negative/zero/fractional carry, immutable closed dates and retry safety.
- `node scripts/check-account-ledger.mjs`: actual PostgreSQL accounting regression, order/manual charges/payments, drafts, receipts, exact balances, paging, closed periods, rollback, reconciliation and idempotency.
- `scripts/check-database-tls.ts`, permissions/role guards, notification audience, unrelated workflow API guards, backend builds and frontend production build.
- Loopback-only browser fixtures: all three screens, maintenance gate, year/month flow, multiple windows and controls, mobile layout, failed save retention, successful single retry, order callback, print columns and balances, configured-source/supplier creation, quantity multiplication and confirmed period opening. A lost-response browser test produced 503/409/201 for an initial save, changed-payload retry and original-payload retry, with one draft ID and exactly one persisted fixture transaction. These fixtures are never production records.
- A local release candidate using the real stores verified anonymous/unauthorized rejection, the maintenance lock and successful read-only financial/catalog/year/period/report endpoints. Incorrect maintenance passwords are rejected with HTTP 403. Only maintenance security state changed during this candidate check, not business rows.

## Release and rollback

Keep the backend Prisma binding. Configure the verified active Supabase URL/keys in the existing Vercel project, with service credentials only in server variables. Retain its protected cookie secret. Set FINANCE_MAINTENANCE_ENABLED=true and the protected verifier/version. Use official CA configuration when system trust does not validate a database endpoint.

`rollback_finance_server_only.sql` restores original grants/RLS states and can reopen old exposure; use only with a reviewed application rollback. `rollback_finance_details.sql` removes the new receipt default while preserving all actual identities, receipts and links; do not drop recorded financial metadata. Global account/security tables are additive and remain private on application rollback. Before release, commit/push the validated candidate and deploy through the existing Zunion workflow, then verify the live domain, access restrictions, all screens and unchanged financial fingerprints. Do not release on unresolved security or accounting failure.


## Production release — 2026-11-29

Implementation commit `33f1855` was pushed to `codex/finance-security-workspaces` and deployed through the existing authenticated Vercel project. Deployment `dpl_CXxaPC45ByCNsH7xEXbLWt4G3UmN` reached READY and serves both https://zunion.vercel.app and https://zunion.digital-wave.solutions. Backend/database binding is preserved; the active Supabase configuration and protected maintenance gate are configured in production.

Post-deployment HTTP checks on both domains returned health 200/database ok and unauthenticated 401 for maintenance, transactions, suppliers and period APIs. Both domains serve the new financial application bundle, which does not contain the actual service credential. Real Supabase REST anonymous transaction access returned 401. All inspected financial/business table counts remain zero, consistent with the pre-migration baselines, and financial fingerprints remain unchanged. No synthetic production financial data was created.

The backend user-table count remains 16 and its audited identity/role/activation/override fields match the pre-release inventory; its full-row checksum changed with an updated_at timestamp. This is recorded separately from financial-data preservation, rather than claiming every byte in every table was unchanged after application initialization.

Authenticated local-candidate checks against the live stores passed 11/11 before release; isolated browser tests verified the three screens and interaction controls. A fresh signed-in production browser walkthrough remains outstanding because computer/browser access became unavailable in this chat after deployment. No claim is made that this final authenticated production UI check has completed. The deployed application should be accessed with an existing authorized login and the maintenance password to complete that acceptance check.
