# 07 · Test Plan

## Levels

| Level | Tool | Where | What it proves |
|---|---|---|---|
| Unit + property | Vitest, fast-check | `src/**/*.test.ts` | Pure rules: money, phone, MYT dates and periods, schedule layout, filters, audit diffs, AI screens, tool authorisation, guardrail pipeline (scripted fake model), security headers |
| Database | Vitest against local Supabase (a throwaway database in Docker, never the live one) | `supabase/tests/*.test.ts` | RPCs, state machine, RLS per role, audit trail, flag rules, KPIs, AI tools and contact rule, rate limit, blocked log. Tests read results through the model file (`supabase/tests/db.ts`: typed Drizzle queries), and `asUser` runs model queries as a signed-in user under RLS, rolled back afterwards. `model.test.ts` proves the model file matches the database: every table, column, type, NOT NULL and enum |
| API | Vitest + swagger-parser; Playwright request API on the three projects | `src/features/api/openapi.test.ts`, `e2e/api.spec.ts` | The OpenAPI document is valid and lists exactly the route files and the methods they handle; an order runs create → start → complete → approve → close over HTTP; the API refuses what the app refuses (signed out 401, wrong role 403, invalid fields 400 per field, cross-site by Sec-Fetch-Site or Origin 403, not JSON 400, unknown id 404, second start 409); an edit, assign or reschedule without the order's version is refused 400 and a stale edit 409; edit, assign and reschedule bodies list `expectedUpdatedAt` as required in the OpenAPI document; a technician lists only their own jobs; Swagger UI loads and shows the endpoints (three checked by name) without scrolling sideways on phones. A successful assign and reschedule, send back and the flag endpoints are covered through their shared commands by the form tests, not separately over HTTP |
| End-to-end | Playwright on three projects: desktop Chrome, Pixel 7 (Chromium) and iPhone 15 (WebKit, Safari's engine) | `e2e/*.spec.ts` | Real user journeys on the production build, on desktop and on both phone simulators |
| Layout | Playwright, same three projects | `e2e/layout.spec.ts` | Phone layout below 1024px and desktop layout above it for every role; no page scrolls sideways; touch targets ≥ 44px; the technician's main action pinned in view |
| Accessibility | axe-core (WCAG 2.2 A/AA) + keyboard and motion checks | `e2e/a11y.spec.ts` | axe on sign-in, every staff page, order page, AI panel, technician screens; keyboard-only navigation; `prefers-reduced-motion` |
| Performance | Playwright + Chrome DevTools throttling | `e2e/performance.spec.ts` | Technician home on a first visit over slow 4G: LCP < 2.5 s; JS < 300 KB gzipped (Chromium phone project) |
| Licensing | Vitest | `src/lib/licences.test.ts` | Every npm package's licence is allowed; no font files committed; the ITF font loads from its CDN; `CREDITS.md` up to date |
| Security | Playwright | `e2e/security.spec.ts`, `e2e/ai.spec.ts` | Security headers present, no CSP violations, API refuses anonymous / cross-site / non-JSON calls |
| AI attacks | All of the above | [ai-attack-cases.md](ai-attack-cases.md) | 22 attack cases mapped to the test that blocks each |
| AI question types | Playwright, real Groq, opt-in (`AI_EVAL=1`) | `e2e/ai-questions.spec.ts` | Each FR-AI-7 question type is answered from the right tool |
| Live checks | Browser, real Groq | Manual, recorded in [09](09-test-report.md) | Answers match SQL; contact rule; attacks blocked |

DB tests run file by file (`fileParallelism: false`): they share one database and some state is global.

## Approach

- TDD for logic marked 🧪 in the implementation plan: test first (red), then code (green).
- Property tests for parsers and date/money maths (phone, MYT round-trip, periods, schedule axis, AI date ranges).
- Database rules are tested through the same RPCs the app calls, signed in as each seeded role, so RLS is part of every test.
- E2E tests use one-click demo sign-in and create their own uniquely named orders, so they can run in parallel.
- Tests assert on behaviour users see (roles, labels, text), not on CSS classes.
- **Every UI change is checked on the phone simulators too**, not just on desktop: the iPhone 15 (WebKit) and Pixel 7 (Chromium) projects run the e2e suite next to desktop Chrome, and `layout.spec.ts` asserts the phone layout itself. These are Playwright device profiles (screen size, touch, pixel density, the browser engine), not real devices; Xcode's iOS Simulator needs macOS, so Playwright's WebKit stands in for iOS Safari. Exceptions, each skipped with its reason: phone-only and desktop-only checks, the performance budgets (Chromium phone project only), keyboard link checks on WebKit, and the opt-in AI question test (desktop only).
- Known gaps of Playwright's WebKit build on Windows, recorded on the tests that meet them: it has no Web Audio (the sound test checks the saved switch but cannot listen there), and like Safari it leaves links out of the Tab order (keyboard link checks run on Chromium).
- Tests that change per-user state (the sound switch) or count a technician's jobs use a different technician per project (`projectTechnician`), and tests that approve or send back a job make their own (`jobDoneOrder`), so the three projects can run in parallel. The ordering tests read the seeded review queue and flags list, which hold every severity.
- Locally `npm run test:e2e` uses the dev server; `CI=1` serves the production build, which the performance budgets require (they skip otherwise).

## Environments and entry/exit

| | Local | CI (every PR) |
|---|---|---|
| Database | Supabase CLI in Docker, `npm run db:reset` | Fresh Supabase stack per run |
| App | `npm run dev` or `next build && next start` | Production build |
| AI | Real Groq when `GROQ_API_KEY` is set | No key: AI tests cover guardrails and "Assistant unavailable" |

**Entry**: `npm run db:reset` builds the database cleanly (generated migrations, `db/sql/`, seed), and the model file has no ungenerated change. **Exit (merge)**: `npm run check`, `npm run test:db`, `next build` and `npm run test:e2e` all green in CI; `/code-review` findings fixed or answered.

## Out of scope

Load testing; Firefox; real iOS and Android devices (simulated with Playwright device profiles); real WhatsApp delivery (deep links only).
