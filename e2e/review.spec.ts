import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

import {
  closeExtraContexts,
  createOrder,
  demoSignIn,
  isSeverityThenOldest,
  jobDoneOrder,
  mytToday,
  severityAndTime,
  waitForContent,
} from "./helpers";

test.afterEach(closeExtraContexts);

async function clearBell(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Notifications, \d+ unread$/ }).click();
  await expect(page.getByRole("button", { name: "Notifications, 0 unread" })).toBeVisible();
  await page.keyboard.press("Escape");
}

test("job done reaches the office live, then the manager reviews, flags and closes it", async ({
  browser,
}) => {
  const customer = `E2E Review ${Date.now()}`;

  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  const orderId = await createOrder(office, customer, {
    technician: "Ali",
    date: mytToday(),
    quoted: "180",
  });
  const orderNo = (await office.getByRole("heading", { level: 1 }).textContent())?.trim() ?? "";
  expect(orderNo).toMatch(/^ORD-\d{6}-\d{4}$/);
  await clearBell(office);

  // The technician finishes the job on their phone.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  await demoSignIn(phone, "technician Ali");
  await phone.goto(`/tech/jobs/${orderId}`);
  await phone.getByRole("button", { name: "Start job" }).click();
  await phone.getByLabel("Work done").fill("General service");
  await phone.getByLabel("Payment received from customer").check();
  await phone.getByLabel("Method").selectOption("cash");
  await phone.getByRole("button", { name: "Mark job done" }).click();
  await expect(phone.getByText("✓ Job marked done. Nice work.")).toBeVisible();
  // FR-FLG-4: the technician sees the automatic flag on their own job.
  await expect(phone.getByRole("region", { name: "Flags on this job" })).toContainText(
    "Job done with no photos or documents",
  );

  // FR-NOT-3: the office bell updates without a reload.
  await expect(
    office.getByRole("button", { name: /^Notifications, [1-9]\d* unread$/ }),
  ).toBeVisible();

  // FR-NOT-2: the WhatsApp feedback link uses the brief's template; tapping logs the send.
  await phone.context().route("https://wa.me/**", (route) => route.fulfill({ body: "ok" }));
  const whatsapp = phone.getByRole("link", { name: "Send feedback request on WhatsApp" });
  await expect(whatsapp).toHaveAttribute(
    "href",
    new RegExp(
      `^https://wa\\.me/60127784455\\?text=Hi%20.+Job%20${orderNo}%20has%20been%20completed`,
    ),
  );
  const popup = phone.waitForEvent("popup");
  await whatsapp.click();
  await (await popup).close();
  await expect(phone.getByText(/^Last sent /)).toBeVisible();

  // FR-REV-1/2: the manager approves it from the queue.
  const manager = await browser.newPage();
  await demoSignIn(manager, "manager Rahman");
  await manager.goto("/review");
  await manager.getByRole("button", { name: `Approve ${orderNo}` }).click();
  await expect(manager.getByRole("button", { name: `Close ${orderNo}` })).toBeVisible();

  // FR-FLG-3: staff raise a manual flag and resolve it with a note.
  await manager.goto(`/orders/${orderId}`);
  // FR-NOT-2: managers see when the request went out but do not resend it.
  await expect(manager.getByText(/^Request last sent /)).toBeVisible();
  await manager.getByRole("button", { name: "Raise flag" }).click();
  const raise = manager.getByRole("dialog");
  await raise.getByLabel("Level").selectOption("low");
  await raise.getByLabel("What's the issue?").fill("Customer asked for a call-back");
  await raise.getByRole("button", { name: "Raise flag" }).click();
  await expect(raise).toHaveCount(0);

  await manager.goto("/flags");
  const row = manager.getByRole("listitem").filter({ hasText: "Customer asked for a call-back" });
  await expect(row).toContainText(orderNo);
  await row.getByRole("button", { name: "Resolve" }).click();
  const resolve = manager.getByRole("dialog");
  await resolve.getByLabel("How was it resolved?").fill("Called back, all good");
  await resolve.getByRole("button", { name: "Resolve" }).click();
  await expect(row).toHaveCount(0);

  // FR-REV-3: close once payment is settled.
  await manager.goto("/review");
  await manager.getByRole("button", { name: `Close ${orderNo}` }).click();
  await manager.getByRole("dialog").getByRole("button", { name: "Close order" }).click();
  await expect(manager.getByRole("button", { name: `Close ${orderNo}` })).toHaveCount(0);
});

test("the manager must give a reason to send a job back", async ({ browser, page }) => {
  // The test's own job: the three browser projects run at once and must not share one.
  const { orderNo } = await jobDoneOrder(browser, `E2E Send back ${Date.now()}`);
  await demoSignIn(page, "manager Rahman");
  await page.goto("/review");
  await page.getByRole("button", { name: `Send back ${orderNo}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Send back" }).click();
  await expect(dialog.getByText("Say what needs redoing.")).toBeVisible();
  await dialog.getByLabel("What needs redoing?").fill("Photos of the outdoor unit are missing");
  await dialog.getByRole("button", { name: "Send back" }).click();
  await expect(page.getByRole("button", { name: `Send back ${orderNo}` })).toHaveCount(0);
});

test("admins see the review queue but cannot approve", async ({ page }) => {
  await demoSignIn(page, "admin Aisyah");
  await page.goto("/review");
  await expect(page.getByText("Only managers can approve or send back.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Approve ORD-/ })).toHaveCount(0);
});

test("the manager can approve straight from the order page", async ({ browser, page }) => {
  const { id, orderNo } = await jobDoneOrder(browser, `E2E Approve ${Date.now()}`);
  await demoSignIn(page, "manager Rahman");
  await page.goto("/review");
  await page
    .getByRole("region", { name: /^Awaiting review/ })
    .getByRole("link", { name: orderNo })
    .click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await page.getByRole("button", { name: `Approve ${orderNo}` }).click();
  await expect(page.getByRole("button", { name: `Close ${orderNo}` })).toBeVisible();
  await expect(page.getByRole("button", { name: `Approve ${orderNo}` })).toHaveCount(0);
});

test("the review queue lists flagged jobs first (High → Low), then the oldest", async ({
  page,
}) => {
  await demoSignIn(page, "manager Rahman");
  await page.goto("/review");
  const items = page.getByRole("region", { name: /^Awaiting review/ }).getByRole("listitem");
  await expect(items.first()).toBeVisible();
  const rows = await severityAndTime(items);
  expect(rows.length).toBeGreaterThan(2);
  // The seed has flagged and unflagged jobs, so the order is really tested.
  expect(new Set(rows.map(([rank]) => rank)).size).toBeGreaterThan(1);
  expect(isSeverityThenOldest(rows), JSON.stringify(rows)).toBe(true);
});

test("the open flags list sorts High → Medium → Low, then oldest", async ({ page }) => {
  await demoSignIn(page, "manager Rahman");
  await page.goto("/flags");
  const items = page.getByRole("main").getByRole("listitem");
  await expect(items.first()).toBeVisible();
  const rows = await severityAndTime(items);
  expect(new Set(rows.map(([rank]) => rank))).toEqual(new Set([0, 1, 2]));
  expect(isSeverityThenOldest(rows), JSON.stringify(rows)).toBe(true);
});

test("a High flag chimes for the office, live (FR-NOT-4)", async ({ browser, page }) => {
  // Counts the notes the app starts, which is what the manager would hear, and keeps the
  // page's audio contexts so the test can see when audio is unlocked.
  await page.addInitScript(() => {
    const counted = window as unknown as { notes: number; audioStates: () => string[] };
    counted.notes = 0;
    counted.audioStates = () => [];
    if (!("AudioContext" in window)) return;
    const contexts: AudioContext[] = [];
    counted.audioStates = () => contexts.map((context) => context.state);
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        contexts.push(this);
      }
    };
    const original = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function (this: AudioContext) {
      const oscillator = original.call(this);
      const start = oscillator.start.bind(oscillator);
      oscillator.start = (...args: Parameters<OscillatorNode["start"]>) => {
        counted.notes += 1;
        start(...args);
      };
      return oscillator;
    };
  });
  const notes = () => page.evaluate(() => (window as unknown as { notes: number }).notes);
  const audioStates = () =>
    page.evaluate(() => (window as unknown as { audioStates: () => string[] }).audioStates());
  const canListen = await page.evaluate(() => "AudioContext" in window);
  test.skip(!canListen, "Playwright's WebKit build for Windows has no Web Audio (iOS Safari does)");

  await demoSignIn(page, "manager Rahman");
  // Browsers allow sound only after the user has interacted with the page, and the app can
  // only catch that tap once it has hydrated (slow on a CI machine). As a user would, tap
  // until audio is unlocked; the app unlocks it on any tap.
  const heading = page.getByRole("heading", { level: 1 });
  await expect
    .poll(
      async () => {
        await heading.click();
        return audioStates();
      },
      { message: "audio unlocked by a tap" },
    )
    .toContain("running");
  const before = await notes();

  // Paid RM 100 of RM 180: the job comes in with a High "short" flag.
  const { orderNo } = await jobDoneOrder(browser, `E2E Chime ${Date.now()}`, { paidRm: "100" });
  // First the flag arrives over Realtime (the bell's list only changes on a live event)…
  await page.getByRole("button", { name: /^Notifications, \d+ unread$/ }).click();
  await expect(page.getByText(orderNo).first(), "High flag delivered live").toBeVisible({
    timeout: 15_000,
  });
  // …and with it the High-flag chime: three notes (other tests' High flags may add more).
  await expect.poll(notes, { message: "chime played" }).toBeGreaterThanOrEqual(before + 3);
});

test("live updates that drop say so, then catch up on what was missed (FMEA #19)", async ({
  browser,
  page,
}) => {
  // Stand between the browser and Realtime: pass traffic through, cut it, refuse reconnects.
  let isReachable = true;
  const open: WebSocketRoute[] = [];
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
    if (!isReachable) {
      void socket.close();
      return;
    }
    socket.connectToServer();
    open.push(socket);
  });

  await demoSignIn(page, "manager Rahman");
  await waitForContent(page);
  const paused = page.getByText("Live updates are paused: reconnecting.", { exact: false });
  await expect(paused).toHaveCount(0);

  isReachable = false;
  await Promise.all(open.splice(0).map((socket) => socket.close()));
  await expect(paused.first()).toBeVisible({ timeout: 15_000 });

  // While the connection is down, a High-flag job comes in: no live event can arrive.
  const { orderNo } = await jobDoneOrder(browser, `E2E Reconnect ${Date.now()}`, { paidRm: "100" });

  // Once Realtime is reachable again the warning clears and the bell catches up, no reload.
  isReachable = true;
  await expect(paused).toHaveCount(0, { timeout: 30_000 });
  await page.getByRole("button", { name: /^Notifications, \d+ unread$/ }).click();
  await expect(page.getByText(orderNo).first()).toBeVisible();
});
