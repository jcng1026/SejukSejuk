# 05 · API Specification

Status: matches v1.1 plus the unreleased REST endpoints (§3b) and the required edit version (see [release notes](../6-deployment/11-release-notes.md)). Three layers: **Postgres RPC** (source of truth), **Next.js Server Actions** (thin wrappers that validate with Zod and call RPCs as the user), and **HTTP routes**: the AI assistant, the public health check, the calendar feed, and REST endpoints for the main workflow with an OpenAPI document and Swagger UI (§3b).

## 0. API style: RPC, not REST

The app uses an **RPC-style API**: screens call named actions (`createOrder`, `startJob`, `completeJob`, `reviewOrder`, …) instead of editing resources with generic CRUD verbs.

| Reason | Detail |
|---|---|
| It's a workflow | Most writes are steps with rules (start, complete, review, close), not "update a row". Named actions match those steps one to one. |
| One locked door per step | `start_job` always checks "is this your job, and is it Assigned?". A generic `PATCH /orders/{id}` that could set any field would let a caller try any status and would need extra guards. The REST `PATCH /api/orders/{id}` (§3b) edits details only; each status change has its own endpoint. |
| All or nothing | Completing a job writes completion, payment and attachments, changes status, raises flags, builds the WhatsApp link and notifies managers — one transaction in one RPC, not several requests that can fail halfway. |
| Rules in one place | Rules already live in the database, so the app's own screens use Server Actions (typed calls, automatic page refresh). The REST endpoints added later (§3b) are thin: each calls the same command as its form, so no rule is written twice. They are same-origin only (no CORS), and rate limiting is not yet in place for them. |

**CRUD still exists underneath:** Create (`create_order`, `raise_flag`), Read (Server Component queries), Update (`update_order`, `reschedule_order`, `resolve_flag`), Delete deliberately absent — orders and audit history are never deleted; technicians are deactivated.

**REST over the same rules:** for other clients and endpoint testing, the main workflow is also offered as REST endpoints with an OpenAPI document and Swagger UI (§3b). Each endpoint and its form's Server Action call the same command (`src/features/*/commands.ts`), so both validate the same fields with the same messages and call the same database function. No rule moved.

## 1. Response envelope
Every Server Action and the AI route return:

```ts
type Result<T> =
  | { ok: true;  data: T }
  | { ok: false; error: { code: ErrorCode; message: string; field?: string; fields?: Record<string, string> } };
// `fields` carries one message per form field for VALIDATION errors.

type ErrorCode =
  | 'VALIDATION' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND'
  | 'INVALID_TRANSITION' | 'CONFLICT' | 'RATE_LIMITED'
  | 'AI_BLOCKED' | 'AI_UNAVAILABLE' | 'INTERNAL';
```

- `message` is user-safe; raw Postgres errors are logged server-side and never returned.

| ErrorCode | Meaning | Example | HTTP status (AI route) | Screen behaviour |
|---|---|---|---|---|
| `VALIDATION` | Input failed the Zod or database checks | Phone `12345`; extra charges `-50`; 7th attachment; a REST edit without `expectedUpdatedAt` | 400 | Highlight `field`, show message |
| `UNAUTHENTICATED` | No valid session | Session expired | 401 | Redirect to login |
| `FORBIDDEN` | Signed in, but this role or user may not do this | Technician starting someone else's job; admin reviewing | 403 | Show message, no retry |
| `NOT_FOUND` | Record doesn't exist **or** isn't visible to you (RLS hides it) | Technician opening another technician's order | 404 | "Order not found" |
| `INVALID_TRANSITION` | Action not allowed from the order's current status | Closing a Job Done order before review; starting a Closed order | 409 | Show message, refresh page to latest status |
| `CONFLICT` | Data changed since you loaded it, or a uniqueness clash | Two admins reassigning the same order at once; an edit sent with an old `expectedUpdatedAt` | 409 | "This order changed — reload" |
| `RATE_LIMITED` | Too many requests in the window | 21st AI question within an hour | 429 | Show when the limit resets |
| `AI_BLOCKED` | A guardrail stage refused the question or answer (logged) | Prompt-injection attempt; off-topic question | 200 (`ok:false`) | Generic "I can't help with that" |
| `AI_UNAVAILABLE` | AI provider failed or timed out (fail closed) | Groq outage; Groq 429 rate limit | 503 | "Assistant unavailable, try later"; on a 429: "The assistant is busy right now … try again in a minute" |
| `INTERNAL` | Unexpected server error (logged with details) | Bug, database down | 500 | "Something went wrong" + retry |

`NOT_FOUND` is deliberately used instead of `FORBIDDEN` when RLS hides a row, so the app never confirms that someone else's order exists.
- RPCs raise `SQLSTATE` codes mapped to `ErrorCode` (e.g. `P0001` + prefix `INVALID_TRANSITION:`).

## 2. RPC endpoints (Postgres functions)
Each function below is an **RPC API endpoint**: Supabase exposes it over HTTP at `POST /rest/v1/rpc/<function_name>` (e.g. `/rest/v1/rpc/start_job`). Our screens reach them through Server Actions, but **any signed-in user could call them directly**, so every function enforces role, ownership and current status itself and never trusts the UI.

All take the caller from `auth.uid()`; none accept an actor id. Money in sen. Times `timestamptz`.
Argument names are `p_`-prefixed in SQL (`id` → `p_order_id`, `reason` → `p_reason`, …) so they never collide with column names; the table shows them unprefixed for readability. Error codes come back as the message prefix, e.g. `VALIDATION: Reason is required`.

| Function | Caller | Args | Effect / returns |
|---|---|---|---|
| `create_order` | admin | customer_name, customer_phone, customer_address, problem_description, service_type_id, quoted_sen, scheduled_at, technician_id?, admin_notes? | Inserts order (New or Assigned), returns `{id, order_no, status}` |
| `update_order` | admin | id, customer_name, customer_phone, customer_address, problem_description, service_type_id, quoted_sen, admin_notes?, reason?, expected_updated_at | New/Assigned: free; In Progress: `reason` required (override); Job Done onwards: INVALID_TRANSITION. CONFLICT if the order changed since `expected_updated_at`. Technician and schedule change via their own RPCs |
| `assign_order` | admin | id, technician_id, reason?, expected_updated_at | New→Assigned; reassign while Assigned, or override while In Progress (reason required for both). CONFLICT if stale |
| `reschedule_order` | admin | id, scheduled_at, reason, expected_updated_at | Updates time, `reschedule_count += 1`. CONFLICT if stale |
| `start_job` | tech (assigned) / admin + reason | id, reason? | Assigned→In Progress, `started_at = now()` |
| `complete_job` | tech (assigned) / admin + reason | id, work_done, extra_sen, remarks?, payment_amount_sen?, payment_method?, payment_receipt_path?, reason? | Writes completion and one payment per job (upsert), In Progress→Job Done; the `orders_on_job_done` trigger then raises flags, queues the WhatsApp message and notifies staff (design §4). Attachments are registered separately (`register_attachment`, Phase 2) |
| `review_order` | manager | id, decision `approve`\|`send_back`, reason? | Job Done→Reviewed, or →In Progress (reason required) |
| `close_order` | manager | id, note? | Reviewed→Closed; note required when payment < final |
| `raise_flag` | admin, manager | order_id, severity, message | Manual flag |
| `resolve_flag` | admin, manager | flag_id, note | Open→Resolved |
| `mark_whatsapp_sent` | tech (own), admin | message_id | Sets `sent_at`, `sent_by`; every send is kept in `audit_log` |
| `set_technician_active` | manager | profile_id, active | Fails if deactivating with open jobs |
| `set_sound_enabled` | any | enabled | Own profile |
| `mark_notifications_read` | any | — | Marks all of the caller's unread rows (the bell opens the whole list) |
| ~~`technician_day_load`~~ | — | — | Not an RPC: a plain read under RLS (`technicianDayLoad` in `src/features/orders/queries.ts`); counts and clashes are computed client-side by `findClashes` |

**Read RPCs used by AI tools**: `ai_jobs_list`, `ai_job_detail`, `ai_job_counts`, `ai_technician_workload`, `ai_flags_summary`, `ai_revenue_summary` (`db/sql/70_ai.sql`), plus the dashboard's `kpi_leaderboard` for the leaderboard tool. All are SECURITY INVOKER (RLS applies), check the role inside, force technicians to their own jobs and return only the columns listed in §4. Guardrail RPCs: `ai_take_quota(question)` → `{request_id, allowed, message}` (20 per user per rolling hour; a refusal says when it resets and is logged once an hour), `ai_log_blocked(request_id, stage, reason, input)` (only for the caller's own open request, once; input capped at 500 chars) and `ai_mark_answered(request_id, tools)`.

## 3. Server Actions (Next.js)
One per write RPC, colocated with its feature (`src/features/<feature>/actions.ts`). Each:
1. Gets the user's Supabase client from cookies.
2. Validates input with the shared Zod schema (same schema as the form).
3. Calls the RPC; maps errors to the envelope.
4. `revalidatePath` for affected pages.

File uploads: the browser uploads directly to Storage with the user's session (path `job-files/orders/{orderId}/{uuid}-{name}`), allowed by the `storage.objects` policy only for the assigned technician's open job and only while the folder holds fewer than 12 objects. It then calls `registerAttachmentAction(orderId, path)` → `register_attachment(p_order_id, p_storage_path)`, which reads **type and size from Storage's own object metadata** (never from the browser) and enforces the type list, 10 MB / 50 MB limits and ≤ 6 files. Photos are compressed in the browser first. A file whose registration fails stays in the folder as an orphan (bounded by the 12-object cap) and can be retried without re-uploading. The payment receipt is uploaded the same way but not registered: it sits outside the 6-file limit and `complete_job` checks it exists and is an image or PDF.

## 3a. Screen-to-backend map

How to read it: **Front-end call** is what the screen invokes. A *Server Component* loads data while the page renders (a direct Supabase query as the signed-in user, so RLS applies). An *action* is a Next.js Server Action — not a public URL. **Backend** is the RPC, table query, Storage call or channel that does the work. Besides the REST endpoints in §3b, the HTTP endpoints are `/api/ai/chat` and the read-only `GET /api/calendar` (FullCalendar fetches events while it renders, which a Server Action cannot serve), both for signed-in users, and `GET /api/health`, open to anyone: it answers `{"ok":true,"data":{"database":"up"}}` or 503, and a scheduled GitHub Action calls it to keep the free Supabase project awake.

**Stale edits**: `update_order`, `assign_order` and `reschedule_order` take `expected_updated_at`, the order's `updated_at` as the page loaded it. If the order changed since, they refuse with `CONFLICT` ("This order changed since you opened it…") instead of overwriting another admin's change. The app requires it on every admin edit: the forms always send it, and a REST edit without a valid `expectedUpdatedAt` is refused with 400 `VALIDATION` (field `expectedUpdatedAt`) before the database is called (§3b). In SQL the argument still defaults to NULL, which skips the check, so an admin calling the RPC directly could skip it (FMEA #8).

### Sign-in
| Screen / control | Front-end call | Backend | Role |
|---|---|---|---|
| Login → Sign in | `signIn` action | Supabase Auth `signInWithPassword`; then `profiles` (role, `is_active`) | All |
| Login → demo button | `signInDemo(user)` action | Same as above with seeded credentials | All |
| Any page (guard) | Middleware | Supabase Auth session refresh; `profiles.role` → redirect | All |
| Sign out | `signOut` action | Supabase Auth `signOut` | All |

### Admin / Manager — home (C2 schedule bento)
| Screen / control | Front-end call | Backend | Role |
|---|---|---|---|
| KPI tiles | Server Component | `orders` counts for today; `kpi_summary(p_from, p_to)` for week revenue | Admin, Manager |
| Flags-by-severity bar | Server Component | `flags` count by severity where `status = open` | Admin, Manager |
| Technician × hour schedule | Server Component + Realtime refresh | `orders` where `scheduled_at` is today; one lane per active technician (plus any deactivated one with a job today) and an Unassigned lane; axis 08:00–20:00, widened to fit earlier/later jobs; each job drawn as a 2 h block; `orders` channel triggers a page refresh | Admin, Manager |
| Review queue tile | Server Component + Realtime refresh | `orders` where `status = job_done`, worst open flag first, showing that flag's message | Admin, Manager |

### Orders
| Screen / control | Front-end call | Backend | Role |
|---|---|---|---|
| Order list (search, filters, pages) | Server Component (URL search params) | `orders` query with filters, `range()` 25 per page | Admin, Manager |
| New order form → service type dropdown | Server Component | `service_types` where `active` | Admin |
| New order form / Reassign dialog → technician picker | Server Component + `dayLoadAction` on date change | read of `orders` for the MYT day (RLS) | Admin |
| New order form → Submit | `createOrder` action | `create_order` | Admin |
| Post-submit summary → Notify technician | Link (no call) | `wa.me` link built from returned order | Admin |
| Order detail (fields, flags, payment, timeline) | Server Component | `orders` + `completions` + `payments` + `flags` + `audit_log` for the order | Admin, Manager, assigned Technician |
| Order detail → attachments | Server Component | `attachments` rows + Storage `createSignedUrls` | Admin, Manager, assigned Technician |
| Edit order | `updateOrder` action | `update_order` | Admin |
| Reassign | `assignOrder` action | `assign_order` | Admin |
| Reschedule | `rescheduleOrder` action | `reschedule_order` | Admin |
| Override start / complete | `startJob` / `completeJob` action with `reason` | `start_job` / `complete_job` | Admin |
| Resend WhatsApp feedback | Link + `markWhatsappSent` action | `whatsapp_messages` row → `mark_whatsapp_sent` | Admin |

### Review and flags
| Screen / control | Front-end call | Backend | Role |
|---|---|---|---|
| Review queue page | Server Component | `orders` where `status = job_done` (worst open flag first, then oldest; sorted in the app over up to 500 rows) and `reviewed` orders ready to close | Manager (admins view read-only) |
| Approve / Send back | `reviewOrder` action | `review_order` | Manager |
| Close order | `closeOrder` action | `close_order` | Manager |
| Flags page | Server Component | `flags` joined to `orders`, sorted High → Low | Admin, Manager |
| Raise flag | `raiseFlag` action | `raise_flag` | Admin, Manager |
| Resolve flag | `resolveFlag` action | `resolve_flag` | Admin, Manager |

### Technician (mobile)
| Screen / control | Front-end call | Backend | Role |
|---|---|---|---|
| Today / Upcoming / History tabs | Server Component | `orders` where `technician_id = auth.uid()` (RLS), filtered by date | Technician |
| Next-job card → Navigate / Call | Links (no call) | Google Maps URL / `tel:` from the order | Technician |
| Start job | `startJob` action | `start_job` | Technician |
| Completion → add files | direct `storage.upload` (user session, RLS), then `registerAttachmentAction` | `register_attachment` | Technician |
| Completion → Mark job done | `completeJob` action | `complete_job` (fires flag, WhatsApp and notification triggers) | Technician |
| Success → Send feedback on WhatsApp | Link + `markWhatsappSent` action | `whatsapp_messages` row → `mark_whatsapp_sent` | Technician |

### Insights and admin
| Screen / control | Front-end call | Backend | Role |
|---|---|---|---|
| Dashboard cards, leaderboard, charts | Server Component (period in URL) | `kpi_summary`, `kpi_leaderboard`, `kpi_jobs_per_day`, `kpi_service_mix` | Admin, Manager |
| Calendar (day / week / month, technician filter) | `GET /api/calendar?start&end&technician` (≤ 45 days, staff only) | `orders` in date range, shown in Malaysia time | Admin, Manager |
| Technicians page | Server Component | `profiles` where `role = technician` + open job counts | Manager acts; Admin views |
| Deactivate / reactivate | `setTechnicianActive` action | `set_technician_active` | Manager |
| Audit log page | Server Component | `audit_log` filtered by record type, change, actor, channel (app/AI/system), order number and MYT date range; 50 per page, newest first | Admin, Manager |
| Blocked AI requests page (`/ai-log`) | Server Component | `ai_blocked_log`, newest 100 | Manager |

### Shared (every screen)
| Screen / control | Front-end call | Backend | Role |
|---|---|---|---|
| Bell (list + unread count) | Client Component + Realtime subscription | `notifications` where `recipient_id = auth.uid()`; `notifications` channel | Admin, Manager |
| Bell → mark read | `markNotificationsRead` action | `mark_notifications_read` | All |
| Sound toggle | `setSoundEnabled` action | `set_sound_enabled` | All |
| AI button → chat panel | `fetch('POST /api/ai/chat')` | Guardrail pipeline → `ai_*` read RPCs + Groq | All |
| AI bulk-review card → Confirm (stretch) | `reviewOrder` action per order, `via = ai` | `review_order` | Manager |

New read functions introduced by this map: `kpi_summary`, `kpi_leaderboard`, `kpi_jobs_per_day`, `kpi_service_mix`, each `(p_from date, p_to date)` with inclusive Malaysia dates (≤ 366 days) — `SECURITY INVOKER` (RLS applies) plus an explicit Admin/Manager check. A job counts on the MYT day it was completed while it is Job Done, Reviewed or Closed. `open_flags` is the current count, not tied to the period. Leaderboard: reschedules go to the technician the job was with at the time; flags to the technician who completed the job (else the one assigned); technicians deactivated since still appear for periods they worked in.

## 3b. REST endpoints (`/api/...`) and Swagger UI

The OpenAPI 3.1 document is served at `GET /api/openapi` and shown, with Try it out, at **`/api-docs`** (any signed-in role). Request bodies in the document are generated from the forms' Zod schemas, and a unit test checks the document is valid and lists exactly the route files that exist.

| Method and path | Does | Who | Success |
|---|---|---|---|
| `GET /api/orders` | List orders (`q`, `status`, `technician`, `from`, `to`, `flagged=1`, `page`; 25 a page) | Any; RLS scopes the rows | 200 |
| `POST /api/orders` | Create an order | Admin | 201 `{ id, orderNo, status }` |
| `GET /api/orders/{id}` | One order with job record, payment, flags, timeline | Any who can see it | 200 |
| `PATCH /api/orders/{id}` | Edit details (`expectedUpdatedAt` required, CONFLICT if stale) | Admin | 200 |
| `POST /api/orders/{id}/assign` | Assign or reassign (`expectedUpdatedAt` required) | Admin | 200 |
| `POST /api/orders/{id}/reschedule` | Move the visit (`expectedUpdatedAt` required) | Admin | 200 |
| `POST /api/orders/{id}/start` | Assigned → In Progress | Assigned technician | 200 |
| `POST /api/orders/{id}/complete` | In Progress → Job Done, with work done and payment | Assigned technician | 200 |
| `POST /api/orders/{id}/review` | `decision`: `approve` or `send_back` (with `reason`) | Manager | 200 |
| `POST /api/orders/{id}/close` | Reviewed → Closed (`note` if underpaid) | Manager | 200 |
| `POST /api/orders/{id}/flags` | Raise a flag | Admin or manager | 201 `{ id }` |
| `POST /api/flags/{id}/resolve` | Resolve with a `note` | Staff | 200 |

- **Auth and CSRF:** the app's session cookie (`SameSite=Lax`). A body, when sent, must be JSON; `start` and `approve`-style calls need none.
- **Bodies** use the form's field names and text values (RM amounts as `"250.50"`, dates `YYYY-MM-DD`, times `HH:MM`); numbers may be numbers, and `true` ticks a checkbox field. `null` and `false` count as absent, like an empty or unticked form field, and unknown fields are ignored.
- **Version on edits:** `PATCH /api/orders/{id}`, `assign` and `reschedule` must send `expectedUpdatedAt`: the `updatedAt` from `GET /api/orders/{id}`, unchanged (an ISO timestamp with offset). Missing or not a timestamp → 400 `VALIDATION` with `error.fields.expectedUpdatedAt`, listed with any other field errors; the order changed since → 409 `CONFLICT`: GET it again and retry. The OpenAPI document marks the field required on all three.

  ```json
  POST /api/orders/{id}/assign
  { "technicianId": "…", "reason": "Ali is off sick", "expectedUpdatedAt": "2026-12-08T03:14:15.926535+00:00" }
  ```
- **Cross-site writes** are refused when the browser marks them so (`Sec-Fetch-Site`) or sends another site's `Origin`.
- **Status codes** from the envelope's error code: VALIDATION 400, UNAUTHENTICATED 401, FORBIDDEN 403, NOT_FOUND 404, INVALID_TRANSITION and CONFLICT 409, RATE_LIMITED 429, INTERNAL 500.
- Photos and receipts are uploaded by the app straight to Storage; `complete` takes a receipt's path.

## 4. AI route — `POST /api/ai/chat`

**Request**
```json
{ "message": "Which technician completed the most jobs this week?",
  "history": [{ "role": "user", "content": "…" }, { "role": "assistant", "content": "…" }] }
```
- Auth: Supabase session cookie (required). `history` ≤ 3 turns, each ≤ 500 chars, server re-validates.

**Response (200)**
```json
{ "ok": true,
  "data": {
    "answer": "Bala completed 11 jobs this week — the team average is 7.",
    "sources": [{ "tool": "technician_leaderboard", "period": "this_week" }],
    "proposal": null } }
```
`proposal` is non-null only for the stretch bulk-review tool: `{ "type": "bulk_review", "order_ids": [...], "count": 7 }`.

**Errors**: `RATE_LIMITED` (429, message says when you can ask again), `AI_BLOCKED` (200 with `ok:false`, generic message, stage logged), `AI_UNAVAILABLE` (503), `UNAUTHENTICATED` (401, returned by the proxy for any signed-out `/api/*` call), `FORBIDDEN` (403, cross-site request), `VALIDATION` (400, non-JSON or malformed body), `INTERNAL` (500).

**Tool schemas** (sent to the model; Zod mirrors them server-side)

```ts
const DateRange = z.union([
  z.enum(['today','yesterday','this_week','last_week','next_week','this_month','last_month']),
  z.object({ from: z.string().date(), to: z.string().date() })   // ≤ 92 days
]);

jobs_list:              { technician?: string; status?: Status; date_range: DateRange; limit?: number /* default 10, ≤ 20 */ }
job_detail:             { order_no: string /* ^ORD-\d{6}-\d{4}$ */ }
job_counts:             { status?: Status | 'completed'; date_range: DateRange; group_by?: 'technician'|'service_type'|'day' }  // 'completed' counts finished jobs by completion date
technician_leaderboard: { date_range: DateRange; metric: 'jobs_completed'|'revenue'|'flags'|'reschedules' }
technician_workload:    { week: 'this_week'|'last_week'|'next_week' }
flags_summary:          { severity?: 'high'|'medium'|'low'; status?: 'open'|'resolved'; date_range: DateRange }  // → { total, by_severity, by_rule, most_serious: 10 rows, truncated? } from ≤ 500 rows
revenue_summary:        { date_range: DateRange; group_by?: 'technician'|'service_type'|'day' }
business_overview:      { date_range: DateRange }  // kpi_summary + open flags + awaiting review; revenue/payments for managers only
```

**Tool result columns (whitelist)**: `order_no, status, service_type, technician_name, scheduled_at, completed_at, quoted_rm, final_rm, flag_severity, flag_rule_code` (flags summary adds the flag's `status` and `raised_at`; the leaderboard adds average start→done minutes), plus aggregates.
**Customer contact** `customer_name, customer_phone, customer_address` is added per row only when the caller is Admin, Manager, or the technician currently assigned to that order (checked inside the RPC, backed by RLS). Address is capped at 200 chars and wrapped as untrusted data.
**Never returned**: problem description, remarks, admin notes, work done, flag/resolution notes.

**Intent judge contract** (`gpt-oss-20b`, `response_format: json_object`)
```json
{ "intent": "in_scope" | "out_of_scope" | "malicious", "reason": "string ≤ 120 chars" }
```
Anything else → block (`stage: "intent"`).

## 5. Realtime channels
| Channel | Filter | Consumer |
|---|---|---|
| `notifications` (postgres_changes INSERT/UPDATE) | `recipient_id=eq.{uid}` | Bell + chime |

Notification rows: `type = 'flag'` (`severity = 'high'`, payload `{order_no, message}`, one per High-flagged job) or `type = 'jobs_done'` (payload `{count}`, one row per recipient per MYT day, count incremented and marked unread on each clean completion).

Automatic flag `rule_code`s: `over_quote` (High, final > quote + 20%), `extras_without_remarks` (High), `underpaid` (High, payment recorded below final), `no_attachments` (Medium), `over_quote_explained` (Low, extra ≤ 20% with remarks), `late_completion` (Low, > 24 h after schedule). Thresholds come from `app_config` (`flag.over_quote_pct`, `flag.late_hours`).
| `orders` (INSERT/UPDATE) | RLS-filtered (staff see all) | Home schedule and review queue refresh (debounced page refresh) |

## 6. WhatsApp deep link format
```
https://wa.me/{customer_phone}?text={urlencoded body}
```
Feedback body (brief's template):
```
Hi {customer_name},
Job {order_no} has been completed by Technician {technician_name} at {completed_at dd/mm/yyyy HH:mm}.
Please check and leave feedback.
Thank you!
```
