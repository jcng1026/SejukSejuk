# 12 · User Guide

Open https://sejuk-sejuk-roan.vercel.app and pick a demo account on the sign-in page (one click). Times are Malaysia time; money is RM.

**Getting around.** On a phone, every role gets the same layout: the main pages are tabs along the bottom, and everything else (other pages, search, **+ New order**, sound on/off, sign out) is under **Menu** at the top right. On a computer, the pages are in the top bar.

## Admin (Aisyah)

1. **+ New order**: customer, phone (any Malaysian format), address, problem, service type, quote, date and time. Pick a technician: the list shows their jobs that day and warns about clashes within two hours. Submit to get the order number; tap **Notify on WhatsApp** to message the technician, or **Copy message** to send it by SMS or another app.
2. **Orders**: search by order number, name or phone; filter by status, technician, dates or "has flags". Open an order to edit, reassign or reschedule (a reason is asked for once it is assigned) and to see the full history. If someone else changed the order since you opened it, your change is refused with "This order changed since you opened it": reload and make it again.
3. **Flags**: raise a flag on any order (High / Medium / Low with a note); resolve with a note from the order or the **Flags** page.
4. **Customer feedback**: on a finished order, tap **Send feedback request on WhatsApp** to (re)send it, or **Copy message**.

## Technician (Ali, John, Bala, Yusoff — use a phone)

1. **Today** shows your jobs (and any still open from earlier). Tap a job → **Navigate** or **Call**. **Upcoming** and **History** are the other tabs.
2. **Start job**, then fill **Complete job**: work done, extra charges (the final amount works itself out), remarks, photos/videos/PDF (up to 6; a failed upload can be retried or removed), payment and receipt if collected. **Mark job done** records your name and the time.
3. Send the customer the feedback request on WhatsApp from the success screen (or **Copy message**).
4. Flags the office raised on your job appear on the job page.

## Manager (Rahman)

1. **Home**: today's tiles, open flags, the technician × hour schedule (red line = now) and the review queue. It updates by itself.
2. **Review**: approve, send back (say what to redo) or close reviewed orders (a note is required if payment is short). The same buttons are on the order page.
3. **Dashboard**: this week / last week / this month / custom dates; cards, leaderboard, charts (each with **Show as table**).
4. **Calendar**: list / day / week / month (phones open on the list), filter by technician, click a job to open it.
5. **Team**: deactivate or reactivate technicians. A technician with open jobs cannot be deactivated: the message links to their jobs so you can reassign them first. **Audit**: every change, filterable. **AI log**: questions the assistant refused.

## Everyone

- **Bell** (admin, manager): live alerts — High flags individually, other completions grouped. If the connection drops, the page says "Live updates are paused: reconnecting" and catches up by itself when it is back.
- **Sound on/off**: next to the bell on a computer; under **Menu** on a phone.
- **AI button** (round, bottom right): ask about jobs, technicians, schedules or flags, e.g. "Who might be overloaded next week?". Answers name their source. You see only what your role may see; it refuses anything else, and it can only read, never change data. 20 questions an hour.
- **API docs** (for developers and testers): `/api-docs` lists the REST endpoints and lets you try them while signed in, with your role's permissions. An edit, assign or reschedule must include the order's `updatedAt` from `GET /api/orders/{id}` as `expectedUpdatedAt`.
