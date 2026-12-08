# 13 · Ops Runbook

Setup and environment variables: [10 Deployment guide](../6-deployment/10-deployment-guide.md).

## Routine

| Task | How |
|---|---|
| Release | Merge a PR to `main` (CI green). Vercel deploys automatically. Then, from `main`, apply the database changes: `npm run db:migrate:remote` with `DATABASE_URL` set in that shell only. Never apply from a branch: the live database would record that branch's migrations as applied. |
| Check migrations | `npx supabase db query --remote --read-only "select hash, created_at from drizzle.__drizzle_migrations order by created_at"`: one row per file in `drizzle/`, in order. |
| Keep the project awake | The **Keep the demo awake** GitHub Action calls `/api/health` every third day, so the free Supabase project (which pauses after ~7 idle days) stays active. Check its runs under Actions; GitHub disables scheduled workflows after 60 days without repository activity, so re-enable it there if needed. `curl https://sejuk-sejuk-roan.vercel.app/api/health` should answer `{"ok":true,"data":{"database":"up"}}`. |
| Before a demo | If the project paused anyway, resume it in the Supabase dashboard. Demo data is relative to when it was seeded; reseed if "today" looks empty (below). |
| Clean up orphaned uploads (monthly) | Files in Storage that no attachment or receipt points to (a technician closed the app mid-upload). List them: `npx supabase db query --remote --read-only "select name, created_at from storage.objects where bucket_id = 'job-files' and created_at < now() - interval '1 day' and not private.is_referenced_file(name) order by created_at"`. Delete each with `npx supabase storage rm --remote "ss:///job-files/<name>"`. Deleting frees room under the 12-file cap of that job's folder. |
| Reseed demo data | **Destructive**: wipes the live database. `npx supabase db reset --remote`, then `npx supabase db query --remote "drop schema if exists drizzle cascade"` (so the migration history goes with the tables), then `node scripts/db-apply.mjs --remote --seed` with `DATABASE_URL` set. The seed refuses a database that still has orders. |

## Incidents

| Symptom | Likely cause | Fix |
|---|---|---|
| AI always says "Assistant unavailable" | `GROQ_API_KEY` missing/revoked, Groq outage or free-tier limit | Check Vercel env vars and the Groq console; the AI log (`/ai-log`) shows `judge unavailable: provider returned …` with the provider's error code |
| AI refuses normal questions | Intent judge too strict | `/ai-log` shows the stage and reason; adjust examples in `src/features/ai/prompt.ts` |
| "You can ask again at HH:MM" | 20 questions/hour per user | Wait, or delete that user's recent rows from `ai_requests` (SQL editor) |
| Sign-in fails for everyone | Supabase paused or keys rotated | `/api/health` answers 503 when the database is unreachable. Resume the project; update `NEXT_PUBLIC_SUPABASE_*` in Vercel and redeploy |
| "Live updates are paused: reconnecting." stays up | Realtime unreachable | It clears and catches up by itself once Realtime is back; if it stays, reload and check the project's Realtime status |
| Customer or technician not on WhatsApp | No WhatsApp on the phone, or the number is not on WhatsApp | Use **Copy message** beside the WhatsApp link and send the text by SMS, or call the number on the order. The recorded send time only means the link was opened |
| "This order changed since you opened it" | Another admin saved the same order first | Reload the order and make the change again; the other admin's edit is kept |
| A REST edit, assign or reschedule answers 400 with `error.fields.expectedUpdatedAt` | The API client did not send the order's version, or sent something that is not an ISO timestamp | `GET /api/orders/{id}` and send its `updatedAt` unchanged as `expectedUpdatedAt`. On 409 `CONFLICT`, the order changed since: fetch it again, then retry |
| AI refuses an answer that should be fine | The output screen blocked a figure no tool returned (`unseen_figure` in `/ai-log`) | Usually the model computed a total itself; ask for the figure the tools give (e.g. "revenue this month") |
| Deactivate refused | The technician still has open jobs | Use **See <name>'s jobs** in the message, reassign them, then deactivate |
| Vercel toolbar missing on Preview deployments | The CSP blocks `vercel.live` (by design) | Use the Vercel dashboard instead |
| AI answers "I don't have that data" to everything, staff KPIs still work | The live database holds an older version of a function (seen once, before `db/sql/` existed) | `npm run db:migrate:remote`: it re-applies every function from `db/sql/`, so no old version survives |
| `db:migrate:remote` fails | A generated migration conflicts with the live data, or a `db/sql/` file has an error | Nothing was changed (each step is a transaction). Fix the model file or the SQL file on a branch, merge, and run it again |

## Rotating secrets

- **Groq key**: create a new key in the Groq console → update `GROQ_API_KEY` in Vercel (Production + Preview) and `.env.local` (`GROQ_API_KEY=…`) → redeploy → delete the old key.
- **Supabase secret key**: rotate in the dashboard; update local `.env.local` only (it is never in Vercel).

## Where to look

Vercel → Logs (server errors are logged without personal data); Supabase → Logs; `audit_log` (`/audit`) for who changed what; `ai_blocked_log` (`/ai-log`) and `ai_requests` for the assistant.
