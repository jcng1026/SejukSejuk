# 11 · Release Notes

Live: https://sejuk-sejuk-roan.vercel.app · Database: hosted Supabase `sejuk-demo` (Singapore) · Server functions: Vercel `sin1` (Singapore).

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

New migrations (apply in order): `20261130000200` flags summary row cap · `20261201000100` stale-edit check on update, assign and reschedule · `20261201000200` delete policy for unused uploads · `20261201000300` health check.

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

Migrations: `20261127000100`–`000600` schema, RLS, audit and state machine, workflow RPCs, storage bucket and upload policy, function privileges · `20261128000100` update order · `000200` attachments · `000300` Job Done effects · `000400` flags/messages RPCs · `000500` KPI functions · `20261129000100` AI tools · `20261130000100` KPI functions repair (idempotent; fixes a hosted copy of `000500` applied from an early draft).

## Known limitations

- AI: English only; answers only what its eight tools cover; it does not work out its own totals or percentages (the screen blocks figures no tool gave); Groq free-tier limits; no automatic fallback provider.
- WhatsApp: deep links, not the Business API: a person taps Send, and the app cannot tell whether the message arrived.
- Jobs have no duration; the schedule draws each as a 2-hour block.
- Bulk "mark reviewed" via AI (FR-REV-4, stretch) and full job transfer with a reason list (stretch) are not built.
- Content-Security-Policy allows inline scripts (required by partial prerendering).
- The free Supabase project still pauses if the keep-awake Action stops (GitHub disables scheduled workflows after 60 days without repository activity).
