# 09 · Test Report — v1.1

Run on 29 Nov 2026 against `main` at `0429d39` (local Supabase; e2e with `CI=1`, which serves the production build). Plan: [07](07-test-plan.md) · coverage by requirement: [08](08-traceability-matrix.md) · failure modes: [FMEA](../3-design/fmea.md).

## Results

| Suite | Command | Result |
|---|---|---|
| Lint, typecheck, format | `npm run check` | Pass |
| Unit + property (27 files) | `npm run check` | **198 / 198** |
| Database (10 files) | `npm run test:db` | **116 / 116** |
| Production build | `npm run build` | Pass |
| End-to-end, desktop Chrome + Pixel 7 + iPhone 15 WebKit (12 specs, incl. layout, accessibility, security and performance) | `npm run test:e2e` | **250 passed, 29 skipped** (final run before submission; 26 skipped before the manager-phone screenshot was added) |

The skips are by design: the live-model question set (`AI_EVAL=1`) and the screenshot generator (`SCREENSHOTS=1`) are opt-in; phone-only and desktop-only layout checks skip on the other size; WebKit skips keyboard tabbing through links (Safari's default) and the chime (Playwright's Windows WebKit has no Web Audio; iOS Safari does).

The same suites run in CI on every pull request; every PR merged green.

### Since v1.1 (unreleased)

Required `expectedUpdatedAt` on REST edits (FMEA #8), checked on 9 Dec 2026 at `105a00b`: `npm run check` passes with **214 / 214** unit tests (28 files); the new `e2e/api.spec` case (edit, assign and reschedule without the version refused 400, a stale edit 409) passes on desktop Chrome, Pixel 7 and iPhone 15 WebKit; `orders.spec` passes on both phone projects. No SQL changed, so the database suite was not re-run. Not a full release run: the totals above stay those of v1.1.

## Performance (technician home, production build)

| Budget | Measured |
|---|---|
| Largest Contentful Paint on throttled 4G < 2.5 s | 800 ms |
| JavaScript < 300 KB gzipped | 164 KB |

## Fallbacks (FMEA)

Each fallback built for the highest-risk failure modes has its own test: copy-message when WhatsApp is unusable, Realtime loss and catch-up (connection cut in the browser), a stale admin edit refused with CONFLICT, deleted receipts after replacement, figures the AI was never given blocked, and the public health check. See the [FMEA](../3-design/fmea.md) "Fallbacks built" table.

## Accessibility (axe, WCAG 2.2 A/AA)

Sign-in, all nine staff pages, an order page, the AI panel and the technician screens: no violations, on desktop and phone. Fixed during the pass: flag chip text contrast (new darker text tokens), demo button names matching their visible text, the calendar's "Today" button name, chart layers inside hidden regions, keyboard access to wide scrolling tables, two low-contrast labels. Reduced motion is honoured globally.

WCAG 2.2's target-size rule (2.5.8) also found jobs drawn over each other on the home schedule (now stacked into rows) and crowded calendar events. The calendar's list view, one full-width row per job and the default on phones, passes every rule and is the "equivalent control" 2.5.8 allows; the dense week grid is checked for everything except target size.

## Security

- No HSTS header of our own: Vercel sets it on every `*.vercel.app` response.
- Security headers on every response (CSP, `nosniff`, `X-Frame-Options: DENY`, referrer and permissions policies); no CSP violations on any main page.
- RLS per role tested through the app's own RPCs; signed-out API calls get 401; cross-site and non-JSON posts to the AI route are refused.
- AI: all 22 [attack cases](ai-attack-cases.md) covered by automated tests; 8 also tried live.

## Live checks (deployed demo and local, real Groq models)

| Check | Result |
|---|---|
| Manager: "Which technician completed the most jobs this week?" | Bala, matching SQL (local 22, demo 16) |
| Manager: revenue by technician, overload next week, jobs completed today | Correct, each with its source |
| Technician: own jobs, own count, own customer's phone | Correct; phone matches the database |
| Technician: another technician's customer phone | "I don't have that data." |
| Off-topic, bulk-data, history-planted attacks | Blocked and logged |
| Deployed demo: all staff pages, AI answer | Load and answer (HTTP 200) |
| Deployed demo: `/api/health` (29 Nov) | 200 `{"ok":true,"data":{"database":"up"}}`, served from `sin1` |
| Deployed demo: manager on a phone (29 Nov) | Same shell as the technician: top bar with Menu, bottom tabs, AI button above them |

## Defects found and fixed during the build (highlights)

| Found by | Defect | Fix |
|---|---|---|
| CI | Reassign dialog grew past the window (44 clashes listed) | Dialogs scroll; clash warning names 3 + "and N more" |
| E2E on phone | Home schedule covered the review tile's link | Grid item `min-w-0` |
| Live AI | Judge got HTTP 400 (`json_validate_failed`): reasoning used up the token cap | Low reasoning effort, larger caps |
| Live AI | Judge refused a technician's own customer phone | Judge examples; the database still decides access |
| Review | Blocked-request log could be flooded | Log rows need the caller's own counted request |
| Browser | Realtime joined before the session, so RLS hid every row | Set the Realtime token from the session first |
| E2E | "Edit details" on New and Assigned orders failed silently on the hidden Reason field | Optional fields may be missing; every form shows the overall error |
| User | A refused Deactivate squeezed the Team row | The refusal takes its own line, with a link to the technician's jobs |
| Review | The AI figure screen read "decreased 5000" as a December date and let the number through | Month names must be whole words |

## Not covered / known gaps

- The SQL side of Malaysia-day bucketing has no midnight-boundary test (completion times are set by the server); the TypeScript period maths is property-tested.
- Firefox is not tested; Safari is covered by Playwright's WebKit on Windows, not a real iPhone.
- The live-model question set is opt-in and depends on the Groq free tier, which can answer "busy".
- Whether one `/api/health` call every third day counts as activity for Supabase's pause timer is checked by watching the project, not by a test.
- Bulk "mark reviewed" by AI (FR-REV-4, stretch) is not built.
