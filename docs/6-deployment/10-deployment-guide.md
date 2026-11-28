# 10 · Deployment Guide

Status: final for v1.1. Day-to-day operations: [13 Ops runbook](../7-maintenance/13-ops-runbook.md).

## Environments

| Env | App | Database | Notes |
|---|---|---|---|
| Local | `npm run dev` → http://127.0.0.1:3000 | Supabase CLI in Docker (`npm run db:start`) | Migrations + `supabase/seed.sql` applied on start/reset |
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

Next.js inlines `NEXT_PUBLIC_*` at build time: redeploy after changing them.

## Database changes

Schema lives in `supabase/migrations/` (timestamped SQL, applied in order).

```powershell
npm run db:reset          # local: rebuild from migrations + seed
npm run test:db           # local: RPC / RLS / audit tests
npx supabase db push --remote   # hosted: apply new migrations (CLI 3.x needs --remote)
```

Seeding the hosted demo (destructive — wipes and reloads demo data):

```powershell
npx supabase db reset --remote
```

Never run `supabase config push`: it would copy the local `site_url` (`127.0.0.1`) over the hosted one.

## Hosted parity notes

- Hosted Supabase auto-exposes new tables to the Data API; local config does not. The first migration revokes all default privileges and grants SELECT explicitly, so both behave the same.
- Sign-up is disabled in both (local `config.jsonc`, hosted dashboard → Authentication).
- Free-tier projects pause after a week of inactivity. The keep-awake Action prevents that; if it has stopped, resume from the dashboard before a demo.

## Release checklist

Vercel deploys `main` to production on every merge; preview deployments come from PRs. A release is therefore a merge plus the database step:

1. On the PR: CI green (lint, typecheck, unit, database tests, e2e on desktop, Pixel 7 and iPhone 15 WebKit) and `/code-review` findings fixed.
2. Squash-merge. Vercel builds `main`; wait for the production deployment to show *Ready*.
3. Straight after, from an up-to-date `main`, apply new migrations: `npx supabase db push --remote`. Until then the new app can call database functions the old schema does not have yet (in v1.1, admin edits sent a parameter the old functions lacked), so keep the gap short.
4. Smoke test production:
   - `curl https://sejuk-sejuk-roan.vercel.app/api/health` answers 200 `{"ok":true,"data":{"database":"up"}}` (header `x-vercel-id` starts `sin1`).
   - Sign in as each role on a phone and on desktop; open an order, the review queue and the technician's Today tab.
   - Ask the AI one question from the suggestions.
5. Update [release notes](11-release-notes.md) and the [test report](../5-testing/09-test-report.md).

Rollback: in Vercel, *Promote* the previous production deployment. Migrations are forward-only; to undo one, write a new migration that reverses it.
