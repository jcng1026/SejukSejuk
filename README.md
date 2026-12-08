# Sejuk Sejuk Ops

Internal operations system for an air-conditioner service company: **Order → Assignment → Service Completion → Manager Review**, with rule-based issue flags, WhatsApp feedback links, KPIs and a guarded AI assistant.

**Live demo:** https://sejuk-sejuk-roan.vercel.app (one-click sign-in for each role). Planning, requirements, design and test docs: [docs/](docs/README.md).

## Screenshots

| Manager home (C2 schedule bento)                      | AI assistant                                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| ![Manager home](docs/screenshots/02-manager-home.png) | ![AI assistant answering with its source](docs/screenshots/06-ai-assistant.png) |
| **Dashboard**                                         | **Calendar**                                                                    |
| ![Dashboard](docs/screenshots/04-dashboard.png)       | ![Calendar](docs/screenshots/05-calendar.png)                                   |

| Sign-in                                   | Review queue                                          | Manager home (phone)                                              | Technician jobs (phone)                                     | Technician job (phone)                                    |
| ----------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------- |
| ![Sign-in](docs/screenshots/01-login.jpg) | ![Review queue](docs/screenshots/03-review-queue.png) | ![Manager home on a phone](docs/screenshots/09-manager-phone.png) | ![Technician jobs](docs/screenshots/07-technician-jobs.png) | ![Technician job](docs/screenshots/08-technician-job.png) |

## Demo accounts

| Role       | Account                 | Try                                                                                                |
| ---------- | ----------------------- | -------------------------------------------------------------------------------------------------- |
| Admin      | Aisyah                  | New order → pick a technician (see their day load and clashes) → WhatsApp the technician           |
| Technician | Ali, John, Bala, Yusoff | Open on a phone: start a job, attach photos, record payment, mark done, send the feedback WhatsApp |
| Manager    | Rahman                  | Home schedule, review queue, dashboard, calendar, team, audit log, AI log                          |

Every account can use the round AI button (bottom right). Hafiz is a deactivated technician: his sign-in is refused.

## What I built

An MVP of the full workflow, for three roles: **admin** (takes orders and assigns them), **technician** (does the job on a phone) and **manager** (reviews the work and watches the numbers).

| Module                    | What it does                                                                                                                                                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orders                    | Admin form; the database generates `ORD-YYMMDD-####`; Malaysian phones normalised to `60…`; technician picker with that day's jobs and a 2-hour clash warning; edit / reassign / reschedule with reasons, and a stale edit is refused instead of overwriting; search, filters, full timeline |
| Technician (mobile-first) | Today / Upcoming / History; start → complete with work done, extras, remarks, up to 6 photos/videos/PDFs (compressed, retryable), payment and receipt; name and time stamped by the server                                                                                                   |
| Review                    | Queue sorted by worst open flag, then oldest; approve, send back with a reason, close (note required when underpaid); also from the order page                                                                                                                                               |
| Flags                     | Automatic on Job Done. High: >20 % over quote, extras without remarks, underpaid. Medium: no files. Low: explained extras, completed >24 h late. Plus manual flags; resolve with a note                                                                                                      |
| Notifications             | A database trigger writes the customer's WhatsApp feedback message and `wa.me` link; live bell (High flags one by one, other completions grouped per day); sounds with an off switch; "Copy message" when WhatsApp cannot be used                                                            |
| Insights                  | C2 schedule-bento home (live); KPI dashboard (this/last week, month, custom; Mon–Sun Malaysia weeks) with leaderboard and charts; calendar; technicians page; audit log                                                                                                                      |
| AI assistant              | Plain-English questions about jobs, technicians, flags and revenue, answered only from read-only, role-scoped tools behind six guardrail stages                                                                                                                                              |

Every role gets the same phone layout (top bar with Menu, bottom tabs, AI button above them) and a desktop layout from 1024 px up.

## Tech stack

| Layer   | Choice                                                                                                                     |
| ------- | -------------------------------------------------------------------------------------------------------------------------- |
| App     | Next.js 16 (App Router, Server Actions, Cache Components), TypeScript strict                                               |
| UI      | Tailwind CSS 4, shadcn/ui, Recharts, FullCalendar                                                                          |
| Data    | Supabase: Postgres, Auth, Storage, Realtime; Drizzle ORM for the model file and its migrations                             |
| Hosting | Vercel (functions in Singapore, next to the database)                                                                      |
| AI      | Groq: `openai/gpt-oss-20b` as the intent judge, `openai/gpt-oss-120b` as the main model                                    |
| Tests   | Vitest (unit, property tests with fast-check, database tests), Playwright (desktop Chrome, Pixel 7, iPhone 15 WebKit), axe |
| CI      | GitHub Actions on every pull request; a scheduled Action keeps the free database awake                                     |

Reasons and trade-offs for each: [design doc §2](docs/3-design/04-design.md#2-stack-decisions-pros-and-cons). Licences: [CREDITS.md](CREDITS.md).

## Architecture decisions

```mermaid
flowchart LR
  B[Browser<br/>Next.js client components] -->|Server Actions| S[Next.js server<br/>Vercel]
  B -->|Realtime: bell, live home| DB
  B -->|direct uploads, own job folder only| ST[(Supabase Storage)]
  S -->|RPC as the signed-in user| DB[(Supabase Postgres<br/>RLS default-deny)]
  S -->|/api/ai/chat| G[Groq<br/>gpt-oss-20b judge, gpt-oss-120b]
  DB -->|triggers| T[state machine · audit log ·<br/>flags · WhatsApp message · notifications]
```

1. **The database is the source of truth for the rules.** Signed-in users can only `SELECT`, filtered by row-level security (default deny). Every write is a role-checked function (`SECURITY DEFINER`, `search_path=''`). A technician can only ever reach their own jobs, whatever the browser sends.
2. **A state machine for job status.** `New → Assigned → In Progress → Job Done → Reviewed → Closed`, with "send back" from Job Done to In Progress. A trigger rejects any other change, so the workflow holds even for writes from outside the app.
3. **Side effects in triggers.** On Job Done, one trigger raises flags, writes the WhatsApp feedback message and notifies staff. Audit triggers record who changed what and why. None of this can be skipped by a buggy screen.
4. **Money is integer sen; dates are Malaysia time** (`Asia/Kuala_Lumpur`) end to end, with property tests on the date maths.
5. **WhatsApp by `wa.me` deep links**, not the paid Business API: free, works on any phone, and a person stays in control of what is sent.
6. **Server Actions are thin, and REST shares them.** Each form's Server Action and its REST endpoint (`/api/orders/...`) call the same command, which validates with Zod and calls one database function as the user; no business rule lives only in TypeScript. The OpenAPI document is generated from the same Zod schemas, with Swagger UI at `/api-docs` for trying the endpoints. Edit, assign and reschedule must send the order's version (`expectedUpdatedAt`), so neither a form nor a REST client can overwrite a newer change.
7. **One model file, ORM-generated migrations.** Tables, enums, indexes and constraints are defined in [`src/db/schema.ts`](src/db/schema.ts) (Drizzle); `drizzle-kit` generates every migration from it, and CI fails if the two disagree. Database code a model cannot describe (the functions, triggers, access policies and grants above) lives as plain SQL in [`db/sql/`](db/sql), re-applied in full after every migrate, so the folder is always the exact definition.
8. **An MVP first, built in six phases** (foundation, schema and auth, core workflow, flags and review, insights, AI, hardening), each its own pull request with CI and code review. See the [implementation plan](docs/4-implementation/06-implementation-plan.md).

More decisions and their alternatives: [design doc](docs/3-design/04-design.md) · interfaces: [API spec](docs/3-design/05-api-spec.md).

## How AI was integrated

The assistant is a round button on every screen. A question goes through a pipeline: five checks, and a log of everything blocked (the sixth stage). Any failed check stops the question with "I can't help with that", and nothing reaches the user.

```mermaid
flowchart LR
  Q[Question] --> I[1 Input screen] --> J[2 Intent judge] --> M[3 Main model] --> T[4 Tools: read-only SQL as the user] --> M
  M --> O[5 Output screen] --> A[Answer + source]
  I & J & O -.blocked.-> L[6 Blocked log]
```

**The logic, step by step:**

1. **Input screen** (code, no model). Rejects questions that are too long, contain control characters or encoded blobs, or use injection phrasing ("ignore previous instructions"), after Unicode normalisation. It also re-screens the chat history the browser sends back, since a client can forge it. Each user gets 20 questions an hour.
2. **Intent judge** (small model). Classifies the question and its history as `in_scope`, `out_of_scope` or `malicious`, in strict JSON. Anything else, including a reply that is not valid JSON, counts as blocked.
3. **Main model with tools.** It sees only the tools its role may use, can call at most 3, and every argument is validated with Zod before anything runs. It never writes SQL and never sees a database connection.
4. **Tools.** Read-only SQL functions, run as the signed-in user, so row-level security applies to the AI exactly as it does to the screens. They return whitelisted columns only, never free-text notes. Customer contact details go only to staff or the technician currently assigned. Results reach the model inside an `untrusted_data` block, so text stored in the database cannot act as instructions.
5. **Output screen** (code, no model). Blocks the answer if it mentions an order number, phone number, street address, amount or count that no tool returned (numbers from the question, dates, times and list numbering aside), or any trace of the system prompt. So the model words the answer, but SQL supplies every figure.
6. **Blocked log.** Every refusal is stored with the stage and reason; managers can read it.

Every answer names its source ("Based on: technician_leaderboard, this_week"). If Groq fails, the reply is "Assistant unavailable"; when the free tier's rate limit is hit, "The assistant is busy right now… try again in a minute". There is no silent fallback and no partial data.

### Supported AI queries

Questions in plain English about a period: today, yesterday, this / last / next week, this / last month, or explicit dates (up to 92 days).

| Ask about                                                     | Tool                     | Technician | Admin | Manager |
| ------------------------------------------------------------- | ------------------------ | :--------: | :---: | :-----: |
| Jobs in a period, by technician or status (up to 20)          | `jobs_list`              |  own only  |   ✓   |    ✓    |
| One job by order number, with contact if allowed              | `job_detail`             |  own only  |   ✓   |    ✓    |
| How many jobs, by status, optionally grouped                  | `job_counts`             |  own only  |   ✓   |    ✓    |
| Flags raised, by severity or status                           | `flags_summary`          |  own only  |   ✓   |    ✓    |
| Technician ranking by jobs, revenue, flags or reschedules     | `technician_leaderboard` |            |   ✓   |    ✓    |
| Who is overloaded this / last / next week                     | `technician_workload`    |            |   ✓   |    ✓    |
| "How are we doing?": completions, open flags, awaiting review | `business_overview`      |            |   ✓   |    ✓    |
| Revenue, optionally grouped (e.g. by technician)              | `revenue_summary`        |            |       |    ✓    |

Examples: "How many jobs did I complete this week?" (technician) · "Who might be overloaded next week?" (admin) · "What was revenue last week by technician?" (manager) · "What's the status of ORD-261128-0007?".

### Limitations of the AI

- **Read-only.** It answers questions; it cannot create, assign or review anything.
- **Only what the eight tools cover.** No search over remarks or notes, no customer history, no forecasting.
- **No arithmetic of its own.** The output screen blocks any total or percentage it works out, so a question like "what share of jobs were flagged?" is refused unless a tool returns that figure.
- **English only.** Bahasa Malaysia and mixed-language questions are not tested.
- **Free tier.** Groq's limits mean "busy" replies at peak; there is no second provider to fall back on.
- **Short memory.** Only the last three exchanges go back to the model.

## Challenges and assumptions

**Challenges**

- **Live updates under row-level security.** Realtime joined before the session reached it, so every row was hidden; then connections dropped silently on sleep or a network change. Fixed by handing the session to Realtime first, a "paused, reconnecting" banner on any loss, and a catch-up refetch when it returns.
- **One layout for every role on phones, tested on real engines.** Staff started desktop-first and technicians phone-first; they now share one shell. Testing on Pixel 7 and iPhone 15 (WebKit) surfaced hydration races, overlapping targets and redirect timing that desktop Chrome never showed.
- **Free-tier hosting.** The free Supabase project pauses after a week idle, so a scheduled GitHub Action calls a `/api/health` endpoint every third day.

**Assumptions** (from the [project charter](docs/1-planning/01-project-charter.md))

- One branch is enough to show the design; a `branch` column can be added later.
- Each technician account is one person (the team lead's phone).
- `wa.me` deep links are acceptable in place of a paid WhatsApp API.
- Free tiers (Supabase, Vercel, Groq) are enough for a reviewer demo.
- Final amount = quoted price + extra charges (extras ≥ 0).

## Limitations of the implementation

- **Jobs have no duration.** The schedule draws each as a 2-hour block, and clash warnings use the same rule.
- **Single company, single branch;** no customer portal, no invoicing or accounting export.
- **Demo sign-in.** One-click accounts, sign-up disabled; no password reset or SSO flow.
- **Stretch goals not built:** bulk "mark reviewed" through the AI, and full job transfer with a list of reasons.
- **Free tiers:** database pauses if the keep-awake Action stops; Groq rate limits.
- **Content-Security-Policy allows inline scripts,** which partial prerendering needs.
- **Safari is tested through Playwright's WebKit on Windows,** not on a real iPhone; Firefox is not tested.

## Easiest and hardest module

**Easiest: Calendar.** The data already existed (scheduled orders), and FullCalendar did the heavy lifting. The work was mapping orders to events, the technician filter, and choosing the list view on phones so every job is a full-width row that passes WCAG's target-size rule.

**Hardest: AI assistant.** An LLM is the one component that does not follow rules, so everything around it had to: the intent judge, role-scoped tools running under row-level security, untrusted-data framing, and an output screen that rejects any order number, phone, address or figure the tools did not return. Free-tier limits, a judge that ran out of tokens while reasoning, and false blocks of legitimate answers (dates read as figures, list numbering) each took several rounds of tests, both automated and against the live model.

## What I would improve in a real production system

- **WhatsApp Business API** with delivery receipts and templates, instead of deep links.
- **Paid tiers or self-hosting:** no pausing, point-in-time database backups, a second AI provider for fallback.
- **Job durations and routing** for accurate clash checks and travel time between jobs.
- **Load testing** with a year of realistic data, and indexes tuned from real query plans.
- **Offline support for technicians** (queue completions and uploads when there is no signal).
- **Multi-branch and customer records** (history per customer and per aircond unit).
- **Job Transfer** In case of a technician sudden absent.

## How I used AI tools while building this project

I treated AI (Claude, through Claude Code) as a tool to shorten implementation, while I owned the architecture, the review and the testing.

1. **Understanding the brief.** The requirements were well defined, so I first made sure Claude understood the whole project, using the grill-me skill to question the plan until it was unambiguous.
2. **Planning to SDLC standard.** I wrote the standard deliverables: project charter, risk register, SRS, design, API spec and implementation plan ([docs/](docs/README.md)). Claude helped me plan the core functions, API endpoints, user workflows and edge cases. Claude only made suggestions; I made the final design decisions, such as a state machine for job status and building an MVP instead of the full application.
3. **Implementation in six phases.** The MVP was split into six phases of related modules, recorded in the [implementation plan](docs/4-implementation/06-implementation-plan.md). Each phase was its own pull request with CI and a code review.
4. **Verification at the end of each phase.** Because I take responsibility for what AI produces:
   - **FMEA.** I created a [Failure Mode and Effects Analysis](docs/3-design/fmea.md) from the SRS acceptance criteria and compared it against the modules by hand. Its highest-risk items got fallbacks (copy-message for WhatsApp, Realtime catch-up, stale-edit detection, orphan-file cleanup, the AI figure check, keep-awake).
   - **Basic checks:** unit, end-to-end, negative and regression testing, plus edge cases such as missing values, exceptions, timeouts, retries and rollback.
   - **Security checks:** SQL injection, user token verification, row-level security per role, and hard-coded secrets.
   - **Scalability check:** that the system holds up with real-world volumes (paged lists, capped tool results, indexed queries, KPIs computed in SQL).

Results: [test report](docs/5-testing/09-test-report.md).

## Run locally

Requires Node 24+ and Docker.

```bash
npm install
npm run db:start            # local Supabase in Docker
npm run db:reset            # build the schema from the model file, apply db/sql, load demo data
cp .env.example .env.local  # then fill values from `npx supabase status` (+ GROQ_API_KEY for the AI)
npm run dev                 # http://127.0.0.1:3000
```

## Scripts and tests

| Script                | Does                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`       | lint + typecheck + format check + unit tests (incl. property tests)                                                                                                       |
| `npm run test:db`     | database tests: RPCs, state machine, RLS per role, audit, flags, KPIs, AI tools                                                                                           |
| `npm run test:e2e`    | Playwright on desktop Chrome, Pixel 7 and iPhone 15 (WebKit): journeys, phone and desktop layout, accessibility (axe, WCAG 2.2 AA), security headers, performance budgets |
| `npm run db:reset`    | rebuild the local database: generated migrations, then `db/sql/`, then the demo seed                                                                                      |
| `npm run db:generate` | after editing `src/db/schema.ts`: generate the migration for the change                                                                                                   |
| `npm run db:migrate`  | apply new migrations and the current `db/sql/` to the local database, keeping its data                                                                                    |

CI runs all of them on every pull request against a throwaway Supabase. Regenerate the screenshots with `SCREENSHOTS=1 CI=1 npx playwright test e2e/screenshots.spec.ts --project=desktop`.
