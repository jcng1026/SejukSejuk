# 11 · Release Notes

Live: https://sejuk-sejuk-roan.vercel.app · Database: hosted Supabase `sejuk-demo` (Singapore) · Server functions: Vercel `sin1` (Singapore).

## Unreleased

| Area | Changes |
|---|---|
| Database | The schema is defined in one model file, `src/db/schema.ts` (Drizzle ORM), and every migration is generated from it by `drizzle-kit`; CI fails if the two disagree. Functions, triggers, access policies, grants, storage and Realtime setup live as plain SQL in `db/sql/`, re-applied in full after every migrate. The handwritten migrations are gone: one generated baseline reproduces the same database exactly (compared with a full schema dump). `npm run db:reset`, `db:migrate` and `db:migrate:remote` replace the Supabase CLI's migration commands |
| API | REST endpoints for the main workflow (list, view, create, edit, assign, reschedule, start, complete, review, close, raise and resolve flags), each calling the same command as its form; OpenAPI 3.1 document at `/api/openapi` generated from the forms' Zod schemas; Swagger UI at `/api-docs`. Edit, assign and reschedule require `expectedUpdatedAt` (the order's `updatedAt` as loaded): without it they are refused with 400 instead of skipping the stale-edit check |
| Tests | Database tests use the model file: typed Drizzle queries for checking results, an `asUser` helper that runs model queries under RLS as a signed-in user (always rolled back), and a test that the model file matches the database: every table, column, type, NOT NULL and enum (defaults and constraints are covered by CI's generated-migration check) |

## v1.1 (29 Nov 2026)

Feedback from the first demo, one layout for every role on phones, and fallbacks for the riskiest failure modes in the [FMEA](../3-design/fmea.md).

| Area | Changes |
|---|---|
| Layout | Every role gets the same phone shell below 1024 px: top bar with Menu, scrolling content, bottom tabs (staff: Home, Orders, Review, Calendar; technicians: Today, Upcoming, History) and the AI button above the tabs. Desktop: pill navigation; technicians get multi-column job lists. Phones and tablets open the calendar in list view |
| Review | Managers approve, send back or close from the order page as well as the queue |
| Team | A refused Deactivate shows on its own line with a link to the technician's jobs |
| WhatsApp | "Copy message" beside every WhatsApp link, for SMS or another app when WhatsApp cannot be used |
| Live updates | "Live updates are paused: reconnecting" on any connection loss; the bell and the home board catch up by themselves when it returns |
| Orders | A stale edit (someone else changed the order since you opened it) is refused instead of overwriting; "Edit details" on New and Assigned orders works again |
| Uploads | Removing an upload, replacing a receipt or unticking Paid deletes the unused file |
| AI | Broad questions ("How are we doing this month?") through a new `business_overview` tool; "busy, try again in a minute" on rate limits; plain-text answers in Malaysia time; any amount or count that neither a tool nor the question gave is blocked |
| Hosting | Public `/api/health`; a GitHub Action calls it every third day so the free Supabase project does not pause; server functions moved next to the database |

Database changes: flags summary row cap, stale-edit check on update, assign and reschedule, delete policy for unused uploads, health check (now part of the model file and `db/sql/`).

## v1.0 (28 Nov 2026)

| Area | Highlights |
|---|---|
| Orders (admin) | Create with database-generated `ORD-YYMMDD-####`, Malaysian phone validation, technician picker with day load and clash warning, WhatsApp notify link, edit / reassign / reschedule with reasons, search and filters, full timeline |
| Technician (phone) | Today / Upcoming / History, start job, completion with photos/videos/PDF (compressed, retryable), payment and receipt, server-stamped name and time, flags on own jobs |
| Review (manager) | Queue flagged-first, approve / send back with reason / close (note required if underpaid) |
| Flags | Automatic rules on Job Done (over quote, extras without remarks, underpaid, no files, late) plus manual flags; resolve with note |
| Notifications | WhatsApp feedback link created by a database trigger; live bell (grouped "jobs completed today", individual High flags); sounds with an off switch |
| Insights | C2 schedule-bento home (live), KPI dashboard with leaderboard and charts, calendar, technicians page, audit log |
| AI assistant | Round button on every screen; answers from role-scoped, read-only tools; six guardrail stages (five checks plus a blocked log); 20 questions/hour; manager-only blocked log |
| Security | Every write through role-checked RPCs; RLS default-deny; audit triggers; CSP and security headers |

Database: schema, RLS, audit and state machine, workflow RPCs, storage bucket and upload policy, function privileges, attachments, Job Done effects, flags and messages, KPI functions, AI tools (now part of the model file and `db/sql/`).

## Known limitations

- AI: English only; answers only what its eight tools cover; it does not work out its own totals or percentages (the screen blocks figures no tool gave); Groq free-tier limits; no automatic fallback provider.
- WhatsApp: deep links, not the Business API: a person taps Send, and the app cannot tell whether the message arrived.
- Jobs have no duration; the schedule draws each as a 2-hour block.
- Bulk "mark reviewed" via AI (FR-REV-4, stretch) and full job transfer with a reason list (stretch) are not built.
- Content-Security-Policy allows inline scripts (required by partial prerendering).
- The free Supabase project still pauses if the keep-awake Action stops (GitHub disables scheduled workflows after 60 days without repository activity).
