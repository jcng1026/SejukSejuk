import { expect, type Browser, type Locator, type Page } from "@playwright/test";

export async function demoSignIn(page: Page, who: string): Promise<void> {
  await page.goto("/login");
  // Click once the form has hydrated: a click during hydration can be lost under load.
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: `Sign in as ${who}` }).click();
  await page.waitForURL(/\/(home|tech)$/);
  // WebKit can still be finishing the redirect; a goto before it settles is interrupted.
  await page.waitForLoadState("networkidle");
}

/**
 * Below 1024px every role's top bar folds its account controls (and, for staff, every page
 * and search) into a Menu sheet; open it so they are reachable. Safe to call when open.
 */
export async function openMenuOnPhone(page: Page): Promise<void> {
  // Decide from the viewport, not from the button: the top bar streams in, so the
  // button may not be there yet. click() then waits for it.
  if ((page.viewportSize()?.width ?? 0) >= 1024) return;
  const sheet = page.getByRole("dialog", { name: "Menu" });
  if (await sheet.isVisible()) return;
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(sheet).toBeVisible();
}

/**
 * One technician per browser project, for tests that change per-user state or count a
 * technician's jobs: the three projects run in parallel and must never share one.
 */
export function projectTechnician(projectName: string): string {
  const technician = (
    { desktop: "John", mobile: "Bala", iphone: "Yusoff" } as Record<string, string>
  )[projectName];
  if (!technician) throw new Error(`No technician set aside for project "${projectName}"`);
  return technician;
}

/** Today's date in Malaysia, as the order form's date input expects it. */
export function mytToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());
}

interface OrderOptions {
  technician?: string;
  date?: string;
  quoted?: string;
}

/** Creates an order through the admin form; returns the new order's id. */
export async function createOrder(
  page: Page,
  customer: string,
  options: OrderOptions = {},
): Promise<string> {
  await page.goto("/orders/new");
  // Fill only once the form has hydrated: earlier input can be lost under load.
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Customer name").fill(customer);
  await page.getByLabel("Phone").fill("012-778 4455");
  await page.getByLabel("Address").fill("No. 8, Jalan Kenari 2, Puchong");
  await page.getByLabel("Problem description").fill("Indoor unit dripping water");
  await page.getByLabel("Service type").selectOption({ label: "Repair" });
  await page.getByLabel("Quoted price (RM)").fill(options.quoted ?? "180");
  if (options.date) await page.getByLabel("Date").fill(options.date);
  const technician = page.getByLabel("Technician");
  const value = await technician
    .locator("option", { hasText: options.technician ?? "Yusoff" })
    .getAttribute("value");
  await technician.selectOption(value ?? "");
  await page.getByRole("button", { name: "Create order" }).click();
  // A database write and a redirect: allow for a busy machine running three browsers at once.
  // If the form refuses instead, fail with what it said rather than a bare timeout.
  const created = page.getByText(/^Order ORD-\d{6}-\d{4} created\.$/);
  const fieldErrors = page.locator('[aria-invalid="true"]');
  await expect(created.or(fieldErrors).first()).toBeVisible({ timeout: 15_000 });
  if (!(await created.isVisible())) {
    const problems = await page.getByRole("alert").allInnerTexts();
    throw new Error(`The order form refused the order: ${problems.filter(Boolean).join(" | ")}`);
  }
  return new URL(page.url()).pathname.split("/").at(-1) as string;
}

/**
 * A test's own job (quoted RM 180), marked done by Ali today, so it waits in the review queue.
 * Tests that approve or send back a job use this, never a job from the shared seed queue.
 * `paidRm` records a payment; less than RM 180 raises a High "short" flag.
 */
export async function jobDoneOrder(
  browser: Browser,
  customer: string,
  { paidRm }: { paidRm?: string } = {},
): Promise<{ id: string; orderNo: string }> {
  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  const id = await createOrder(office, customer, {
    technician: "Ali",
    date: mytToday(),
    quoted: "180",
  });
  const orderNo = (await office.getByRole("heading", { level: 1 }).textContent())?.trim() ?? "";
  expect(orderNo).toMatch(/^ORD-\d{6}-\d{4}$/);

  const phone = await browser.newPage();
  await demoSignIn(phone, "technician Ali");
  await phone.goto(`/tech/jobs/${id}`);
  await phone.getByRole("button", { name: "Start job" }).click();
  await phone.getByLabel("Work done").fill("Chemical wash");
  if (paidRm) {
    await phone.getByLabel("Payment received from customer").check();
    await phone.getByLabel("Amount (RM)").fill(paidRm);
    await phone.getByLabel("Method").selectOption("cash");
  }
  await phone.getByRole("button", { name: "Mark job done" }).click();
  await expect(phone.getByText("✓ Job marked done. Nice work.")).toBeVisible();
  // Pages from browser.newPage() own their context; closing the page closes it.
  await Promise.all([office.close(), phone.close()]);
  return { id, orderNo };
}

const SEVERITY_RANK: Record<string, number> = { High: 0, Medium: 1, Low: 2 };

/**
 * For each list item: its flag severity rank (High 0 … none 3) and the first
 * "Ddd dd/mm/yyyy, hh:mm" time it shows, as epoch minutes. For checking list order.
 */
export async function severityAndTime(items: Locator): Promise<[number, number][]> {
  const texts = await items.allInnerTexts();
  return texts.map((text) => {
    const severity = /^(High|Medium|Low)\b/.exec(text.trim())?.[1];
    const when = /(\d{2})\/(\d{2})\/(\d{4}), (\d{2}):(\d{2})/.exec(text);
    if (!when) throw new Error(`No time in list item: ${text}`);
    const [, day, month, year, hour, minute] = when.map(Number);
    return [
      severity ? SEVERITY_RANK[severity] : 3,
      Date.UTC(year, month - 1, day, hour, minute) / 60_000,
    ];
  });
}

/** True when every pair is in order: by severity rank, then by time. */
export function isSeverityThenOldest(rows: [number, number][]): boolean {
  return rows.every(
    ([rank, time], i) =>
      i === 0 || rows[i - 1][0] < rank || (rows[i - 1][0] === rank && rows[i - 1][1] <= time),
  );
}

/**
 * Closes every context a test opened besides its own page's (office and phone pages from
 * browser.newPage()). Register with test.afterEach in specs that open them: left open, they
 * pile up for the worker's lifetime and the browser runs out of resources.
 */
export async function closeExtraContexts({
  browser,
  page,
}: {
  browser: Browser;
  page: Page;
}): Promise<void> {
  const own = page.context();
  await Promise.all(
    browser
      .contexts()
      .filter((context) => context !== own)
      .map((context) => context.close()),
  );
}

/**
 * Waits until the page has finished streaming in: no "Loading…" placeholder is left. Use
 * before scanning or measuring a page; "networkidle" alone can fire while it still loads.
 */
export async function waitForContent(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/^Loading\b.*…$/)).toHaveCount(0, { timeout: 15_000 });
}
