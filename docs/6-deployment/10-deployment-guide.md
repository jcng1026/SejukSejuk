# 10 · Deployment Guide

Status: final for v1.1. Day-to-day operations: [13 Ops runbook](../7-maintenance/13-ops-runbook.md).

## Environments

| Env | App | Database | Notes |
|---|---|---|---|
| Local | `npm run dev` → http://127.0.0.1:3000 | Supabase CLI in Docker (`npm run db:start`) | `npm run db:reset` builds the schema (generated migrations, then `db/sql/`) and loads `supabase/seed.sql` |
| CI | `next build && next start` | Fresh Supabase CLI stack per run | Lint, typecheck, unit, DB tests, e2e (desktop Chrome, Pixel 7, iPhone 15 WebKit) |
| Preview | Vercel preview per PR | Hosted `sejuk-demo` | Same env vars as production |
| Production (demo) | https://sejuk-sejuk-roan.vercel.app | Hosted `sejuk-demo` | Assessor-facing |

Hosted Supabase project: `sejuk-demo`, ref `vwkcuzyjrjeszmruyenh`, region `ap-southeast-1` (Singapore), Postgres 17. Vercel runs the server functions in Singapore too (`vercel.json`: `"regions": ["sin1"]`), next to the database. The **Keep the demo awake** GitHub Action calls `/api/health` every third day so the free project does not pause.

## Environment variables

| Name | Where | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel (Prod + Preview), `.env.local` | No (bundled to browser) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel (Prod + Preview), `.env.local` | No (RLS protects data) |
| `GROQ_API_KEY` | Vercel (Prod + Preview, *Sensitive*), `.env.local` | **Yes** |
| `AI_BASE_URL`, `AI_MAIN_MODEL`, `AI_JUDGE_MODEL` | Vercel, `.env.local` | No |
| `SUPABASE_SECRET_KEY` | Local `.env.local` only, for seed/reset scripts | **Yes** — never in Vercel |
| `DATABASE_URL` | Only in your shell, when running `npm run db:migrate:remote` (the live database's session-pooler connection string) | **Yes** — never committed, never in Vercel |

Next.js inlines `NEXT_PUBLIC_*` at build time: redeploy after changing them.

## Database changes

Two places, and never a handwritten migration:

- **Tables, enums, indexes, constraints:** edit the model file [`src/db/schema.ts`](../../src/db/schema.ts), then `npm run db:generate`. Drizzle writes the migration into `drizzle/`; commit both. CI fails if the model file changed without one.
- **Functions, triggers, access policies, grants, storage and Realtime setup:** edit the SQL in [`db/sql/`](../../db/sql). It is not a migration: every apply removes the app's database code and re-runs the whole folder in one transaction, so the folder is always the exact definition.

`scripts/db-apply.mjs` does both in order (migrations, then `db/sql/`), and refuses a non-local database unless told `--remote`.

```powershell
npm run db:reset          # local: wipe, generated migrations, db/sql, demo seed
npm run db:migrate        # local: apply new migrations and db/sql, keep the data
npm run test:db           # local: RPC / RLS / audit tests
npm run db:migrate:remote # live: same as db:migrate, needs DATABASE_URL set in this shell only
```

Reseeding the hosted demo (destructive: wipes the live database and reloads demo data; the seed refuses a database that already has orders):

```powershell
npx supabase db reset --remote
npx supabase db query --remote "drop schema if exists drizzle cascade"
node scripts/db-apply.mjs --remote --seed
```

Never run `supabase config push`: it would copy the local `site_url` (`127.0.0.1`) over the hosted one.

## Hosted parity notes

- Hosted Supabase auto-exposes new tables to the Data API; local config does not. `db/sql/00_privileges.sql` revokes all default privileges and grants SELECT explicitly, so both behave the same.
- Sign-up is disabled in both (local `config.jsonc`, hosted dashboard → Authentication).
- Free-tier projects pause after a week of inactivity. The keep-awake Action prevents that; if it has stopped, resume from the dashboard before a demo.

## Release checklist

Vercel deploys `main` to production on every merge; preview deployments come from PRs. A release is therefore a merge plus the database step:

1. On the PR: CI green (lint, typecheck, unit, database tests, e2e on desktop, Pixel 7 and iPhone 15 WebKit) and `/code-review` findings fixed.
2. Squash-merge. Vercel builds `main`; wait for the production deployment to show *Ready*.
3. Straight after, from an up-to-date `main`, apply the database changes: `npm run db:migrate:remote` with `DATABASE_URL` set in that shell. Until then the new app can call database functions the old schema does not have yet (in v1.1, admin edits sent a parameter the old functions lacked), so keep the gap short.
4. Smoke test production:
   - `curl https://sejuk-sejuk-roan.vercel.app/api/health` answers 200 `{"ok":true,"data":{"database":"up"}}` (header `x-vercel-id` starts `sin1`).
   - Sign in as each role on a phone and on desktop; open an order, the review queue and the technician's Today tab.
   - Ask the AI one question from the suggestions.
5. Update [release notes](11-release-notes.md) and the [test report](../5-testing/09-test-report.md).

Rollback: in Vercel, *Promote* the previous production deployment. Generated migrations are forward-only: to undo a table change, revert it in the model file and generate a new migration. To roll back database code, check out the previous `db/sql/` and run `npm run db:migrate:remote`.

## Adopting an existing database (one time)

The live database was built by the handwritten migrations this project used before Drizzle. To move it onto the model file without touching its data:

1. Prove its schema matches a fresh build: compare `npx supabase db dump --remote --schema public,private` with the same dump of a local `npm run db:reset`. They must match apart from the migration-history tables.
2. `node scripts/db-apply.mjs --remote --mark-applied` with `DATABASE_URL` set: records the generated baseline as applied without running it, then re-applies `db/sql/` (the same definitions).
3. Only after steps 1 and 2 succeed, and with the owner's go-ahead (it writes to the live database): remove the Supabase CLI's record of the old migrations, `delete from supabase_migrations.schema_migrations;`.
