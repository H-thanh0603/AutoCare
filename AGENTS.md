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
