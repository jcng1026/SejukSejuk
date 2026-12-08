# 08 · Traceability Matrix

Requirement → where it is built → where it is tested. Test files: unit `src/**`, database `supabase/tests/`, end-to-end `e2e/`.

| Req | Built in | Tested by |
|---|---|---|
| FR-AUTH-1..3 | `features/auth`, `lib/auth.ts`, RLS (`current_app_role`) | `e2e/auth.spec`, `supabase/tests/rls` |
| FR-ORD-1..5 | `create_order`, `features/orders/NewOrderForm` | `supabase/tests/orders`, `orders/schema.test`, `phone.test`, `e2e/orders.spec` |
| FR-ORD-6 | `TechnicianPicker`, `findClashes`, `describeClashes`, `technicianDayLoad` | `orders/schedule.test`, `e2e/orders.spec` (clashes; each technician's job count that day, in the order form and the Reassign dialog) |
| FR-ORD-7 | `orders/whatsapp.ts`, `CopyMessageButton` | `orders/whatsapp.test` (incl. message round-trip, property), `e2e/orders.spec` (incl. copy fallback) |
| FR-ORD-8..10 | `update_order`, `assign_order`, `reschedule_order` (stale edits refused) | `supabase/tests/update-order` (incl. concurrent edits), `transitions`, `orders/schema.test` (version required), `e2e/orders.spec` (incl. second admin refused), `e2e/api.spec` (REST edit without the version refused, stale one 409) |
| FR-ORD-11..13 | `OrdersTable`, `filters.ts`, `order-detail.ts`, `service_types` | `orders/filters.test`, `search.test`, `timeline.test`, `supabase/tests/orders` (service-type lookup), `e2e/orders.spec` (filters, search, 25 per page, Closed included, service types from the table) |
| FR-TEC-1..6 | `features/jobs`, `start_job`, `complete_job`, `register_attachment`, `compress.ts` | `supabase/tests/transitions`, `attachments`, `e2e/technician.spec` (photos compressed to JPEG in the browser; Mark job done blocked until uploads finish) |
| FR-REV-1..3 | `/review`, `review_order`, `close_order`, order page actions | `supabase/tests/transitions`, `e2e/review.spec` (queue order: High → Low, then oldest; approve from the order page) |
| FR-REV-4 (C) | Not built (stretch) | — |
| FR-FLG-1 | `raise_auto_flags` trigger | `supabase/tests/job-done` (boundaries + property test) |
| FR-FLG-2..4 | `raise_flag`, `resolve_flag`, `/flags`, job page | `supabase/tests/flags-messages`, `e2e/review.spec` (flags list sorted High → Medium → Low) |
| FR-NOT-1..2 | `queue_feedback_message` trigger, `WhatsAppSendButton`, `CopyMessageButton`, `mark_whatsapp_sent` | `supabase/tests/job-done`, `flags-messages`, `e2e/review.spec` |
| FR-NOT-3 | Bell + Realtime (`useNotifications`, `subscribeAsUser`) | `notifications/notice.test`, `lib/supabase/realtime.test` (loss and recovery), `e2e/review.spec` (incl. reconnect catch-up) |
| FR-NOT-4 | `notifications/sound.ts`, `SoundToggle`, `set_sound_enabled` | `notifications/sound.test`, `supabase/tests/transitions`, `e2e/technician.spec` (job-done sound plays; switch saved per user and silences it), `e2e/review.spec` (High-flag chime for the office). Sound is heard on Chromium only: Playwright's WebKit on Windows has no Web Audio |
| FR-KPI-1..4 | `kpi_*` functions, `/dashboard`, `kpi/period.ts` | `supabase/tests/kpi` (incl. average start → done checked against the raw rows), `kpi/period.test` (property), `e2e/insights.spec` |
| FR-CAL-1 | `/calendar`, `GET /api/calendar` | `e2e/insights.spec` (week, list and month views; incl. UTC browser) |
| FR-HOME-1 | `/home`, `home/timeline.ts`, `LiveRefresh` | `home/timeline.test` (property), `e2e/insights.spec` |
| FR-AUD-1 | `audit_row` triggers | `supabase/tests/audit` (orders, completions, payments, flags) |
| FR-AUD-2 | `/audit`, `audit/filters.ts` | `audit/filters.test`, `e2e/insights.spec` |
| FR-ADM-1 | `/team`, `set_technician_active` | `supabase/tests/transitions` (deactivation blocked by open jobs; reactivation), `e2e/insights.spec` |
| FR-AI-1, -5 | `AiAssistant`, `AiLauncher` | `e2e/ai.spec` |
| FR-AI-2, -3, -10 | `ai_*` tool RPCs, `ai/tools.ts` | `supabase/tests/ai-tools`, `ai/tools.test` |
| FR-AI-4, -9 | `ai/pipeline.ts`, `screens.ts`, `intent.ts`, `agent.ts` | `ai/pipeline.test`, `screens.test` (incl. unseen figures), [ai-attack-cases.md](ai-attack-cases.md) |
| FR-AI-6, -8 | `ai_take_quota`, `ai_log_blocked`, `/ai-log`, chat route history cap | `supabase/tests/ai-tools`, `e2e/ai.spec` (only the last 3 exchanges sent; longer history refused) |
| FR-AI-7 | Tool set + prompts | `e2e/ai-questions.spec` (live model, opt-in `AI_EVAL=1`); live checks in [09](09-test-report.md) |
| NFR-1 Responsive | Phone layout below 1024px, desktop above, every role | `e2e/layout.spec` (no sideways scroll on every page, right nav, tablet width, touch targets, pinned action) and the e2e suite on Pixel 7 and iPhone 15 (WebKit) |
| NFR-2 Performance | Server Components, route-split charts/calendar | `e2e/performance.spec` (LCP on slow 4G, JS budget); also measured in [09](09-test-report.md) |
| NFR-3 Security | RLS, RPC-only writes, `security-headers.ts` | `supabase/tests/rls`, `security-headers.test`, `e2e/security.spec` |
| NFR-4 Traceability | Audit triggers, reasons on RPCs | `supabase/tests/audit` |
| NFR-5 Data correctness | Integer sen, MYT bucketing | `money.test`, `schedule.test`, `period.test` (property) |
| NFR-6 Accessibility | Labels, focus, contrast tokens, reduced motion | `e2e/a11y.spec` (axe WCAG 2.2 AA; keyboard-only navigation; reduced motion) |
| NFR-7 Reliability | Fail-closed AI, upload retries, fallbacks from the [FMEA](../3-design/fmea.md) | `ai/pipeline.test`, `e2e/technician.spec` (upload retried; receipts cleaned up), `supabase/tests/attachments` (unused files deletable), `e2e/security.spec` (health check), `lib/supabase/realtime.test` |
| NFR-8 Maintainability | Strict TS, CI | `npm run check` in CI |
| NFR-9 Licensing | `CREDITS.md` | `src/lib/licences.test` (package licences, no committed fonts, ITF font from CDN) |
| NFR-10 Locale | `formatSen`, `formatMytWhen` | `money.test`, `schedule.test` |
