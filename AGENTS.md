# AutoCare — notes for coding agents

## Verify commands
- `pnpm typecheck` — tsc strict
- `pnpm lint` — eslint (0 errors expected; ~76 unused-var warnings remain)
- `pnpm vitest run --project unit` / `--project integration` (integration needs DATABASE_URL, Docker: `pnpm db:up`, Postgres on host port 54329, Redis 6380)
- `pnpm build` — Next.js 16 Turbopack
- Demo logins after `pnpm seed`: `quanly@garathanhdat.vn` / `AutoCare@2026` (manager), `khach1@gmail.com` (customer)

## Critical hazard: trigram indexes vs prisma migrate
The GIN trigram search indexes (`customers_name_trgm_idx` etc.) CANNOT be represented in
`schema.prisma`, so every `prisma migrate dev` diff will try to DROP them (this already happened
once in `20260828080858_sync_schema` and silently killed search performance). After any
schema-diff migration, re-add them — see `prisma/migrations/20260829000000_vnpay_txn_and_indexes/migration.sql`.

## Conventions that must not regress
- Money is integer VND, never float — use `src/lib/money.ts`.
- Every garage-owned query must be tenant-scoped by `garageId` from the session, never from client input.
- Customer records are linked to portal accounts ONLY via the OTP flow (`src/features/auth/phone-claim.ts`), never at registration.
- VNPay callbacks resolve strictly through `vnpay_transactions.txnRef`, never through the invoice code.
- Status transitions go through `src/lib/transitions.ts` — no ad-hoc status writes.
- Audit findings/fixes log: `docs/progress/SECURITY-AUDIT-2026-08.md`.

## E2E (Playwright) hard-won facts
- Run: `pnpm test:e2e` with env `E2E_CUSTOMER_EMAIL=khach1@gmail.com E2E_CUSTOMER_PASSWORD=AutoCare@2026 E2E_MANAGER_EMAIL=quanly@garathanhdat.vn E2E_RECEPTIONIST_EMAIL=letan@garathanhdat.vn E2E_TECHNICIAN_EMAIL=kythuat1@garathanhdat.vn E2E_CASHIER_EMAIL=thungan@garathanhdat.vn E2E_STAFF_PASSWORD=AutoCare@2026` — all passwords are `AutoCare@2026` from the seed.
- Port 3000 must be free — zombie `next-server` processes from earlier runs block Playwright's webServer (kill by PID; `pkill -f "next dev"` self-kills the containing shell).
- Login + portal-booking rate limits persist in **Redis** across runs; specs reset `ratelimit:*` keys as part of test isolation.
- Garage opens 07:30 with 60-minute slots — valid booking times are :30, not :00 (`assertAppointmentSlot` rejects off-grid times).
- `/lich-hen` is a **day view** defaulting to today — tests must page forward to the booking date.
- Spec files cannot `import` app modules (Playwright's transform can't handle the generated Prisma client) — DB setup/cleanup goes in standalone tsx scripts run via `execFileSync`, see `full-lifecycle-fixture.ts` / `milestone-3-cleanup.ts`.
- Vehicle plates are normalized on save (separators stripped: `30X-999.99` → `30X99999`) — selectors must use the canonical form.
- RBAC: only GARAGE_MANAGER has `quality-check:write`; cashiers cannot do QC.
