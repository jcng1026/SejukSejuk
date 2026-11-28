# 13 · Ops Runbook

Setup and environment variables: [10 Deployment guide](../6-deployment/10-deployment-guide.md).

## Routine

| Task | How |
|---|---|
| Release | Merge a PR to `main` (CI green). Vercel deploys automatically. Then, from `main`, apply new migrations: `npx supabase db push --remote`. Never push migrations from a branch: the hosted database records them as applied and will not take a later, corrected version. |
| Check migrations | `npx supabase migration list --remote` — every local migration must show a remote timestamp. |
| Keep the project awake | The **Keep the demo awake** GitHub Action calls `/api/health` every third day, so the free Supabase project (which pauses after ~7 idle days) stays active. Check its runs under Actions; GitHub disables scheduled workflows after 60 days without repository activity, so re-enable it there if needed. `curl https://sejuk-sejuk-roan.vercel.app/api/health` should answer `{"ok":true,"data":{"database":"up"}}`. |
| Before a demo | If the project paused anyway, resume it in the Supabase dashboard. Demo data is relative to when it was seeded; reseed if "today" looks empty (below). |
| Clean up orphaned uploads (monthly) | Files in Storage that no attachment or receipt points to (a technician closed the app mid-upload). List them: `npx supabase db query --remote --read-only "select name, created_at from storage.objects where bucket_id = 'job-files' and created_at < now() - interval '1 day' and not private.is_referenced_file(name) order by created_at"`. Delete each with `npx supabase storage rm --remote "ss:///job-files/<name>"`. Deleting frees room under the 12-file cap of that job's folder. |
| Reseed demo data | `npx supabase db reset --remote` — **destructive**: wipes the hosted database and reloads migrations + seed. |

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
| AI refuses an answer that should be fine | The output screen blocked a figure no tool returned (`unseen_figure` in `/ai-log`) | Usually the model computed a total itself; ask for the figure the tools give (e.g. "revenue this month") |
| Deactivate refused | The technician still has open jobs | Use **See <name>'s jobs** in the message, reassign them, then deactivate |
| Vercel toolbar missing on Preview deployments | The CSP blocks `vercel.live` (by design) | Use the Vercel dashboard instead |
| AI answers "I don't have that data" to everything, staff KPIs still work | Hosted database holds an early draft of a migration that is recorded as applied (seen once: `20261128000500`) | Compare with `npx supabase db query --remote --read-only "select proname, prosecdef from pg_proc …"`; fix with a new idempotent migration (`20261130000100_kpi_functions_sync.sql`) |
| A migration fails on push | Out-of-order or edited migration | Never edit a pushed migration; add a new one |

## Rotating secrets

- **Groq key**: create a new key in the Groq console → update `GROQ_API_KEY` in Vercel (Production + Preview) and `.env.local` (`GROQ_API_KEY=…`) → redeploy → delete the old key.
- **Supabase secret key**: rotate in the dashboard; update local `.env.local` only (it is never in Vercel).

## Where to look

Vercel → Logs (server errors are logged without personal data); Supabase → Logs; `audit_log` (`/audit`) for who changed what; `ai_blocked_log` (`/ai-log`) and `ai_requests` for the assistant.
