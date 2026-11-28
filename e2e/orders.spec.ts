import { expect, test, type Page } from "@playwright/test";

import { createOrder as createOrderFor, openMenuOnPhone, projectTechnician } from "./helpers";

async function demoSignIn(page: Page, who: string): Promise<void> {
  await page.goto("/login");
  await page.getByRole("button", { name: `Sign in as ${who}` }).click();
  await page.waitForURL(/\/(home|tech)$/);
}

async function createOrder(page: Page, customer: string): Promise<void> {
  await page.goto("/orders/new");
  await page.getByLabel("Customer name").fill(customer);
  await page.getByLabel("Phone").fill("012-778 4455");
  await page.getByLabel("Address").fill("No. 8, Jalan Kenari 2, Puchong");
  await page.getByLabel("Problem description").fill("Indoor unit dripping water");
  await page.getByLabel("Service type").selectOption({ label: "Repair" });
  await page.getByLabel("Quoted price (RM)").fill("180");
  const technician = page.getByLabel("Technician");
  const yusoff = await technician.locator("option", { hasText: "Yusoff" }).getAttribute("value");
  await technician.selectOption(yusoff ?? "");
  await page.getByRole("button", { name: "Create order" }).click();
  await expect(page.getByText(/^Order ORD-\d{6}-\d{4} created\.$/)).toBeVisible();
}

test.describe("admin", () => {
  test.beforeEach(async ({ page }) => demoSignIn(page, "admin Aisyah"));

  test("sees every field's problem when submitting an empty order form", async ({ page }) => {
    await page.goto("/orders/new");
    await page.getByRole("button", { name: "Create order" }).click();
    await expect(page.getByText("Enter the customer's name.")).toBeVisible();
    await expect(page.getByText("Enter a Malaysian number, e.g. 012-345 6789.")).toBeVisible();
    await expect(page.getByText("Choose a service type.")).toBeVisible();
    await expect(page.getByLabel("Customer name")).toHaveAttribute("aria-invalid", "true");
  });

  test("creates an order and can notify the technician on WhatsApp", async ({ page }) => {
    const customer = `E2E Create ${Date.now()}`;
    await createOrder(page, customer);

    const notify = page.getByRole("link", { name: "Notify Yusoff on WhatsApp" });
    await expect(notify).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\/60131110004\?text=Hi%20Yusoff/,
    );
    await expect(page.getByText(customer)).toBeVisible();
    await expect(page.getByText("012-778 4455")).toBeVisible();
    await expect(page.getByText("created the order and assigned it to Yusoff")).toBeVisible();
  });

  test("a second admin's edit from a stale page is refused, not saved over the first (FMEA #8)", async ({
    browser,
    page,
  }) => {
    const customer = `E2E Conflict ${Date.now()}`;
    await createOrder(page, customer);
    const orderUrl = page.url().replace(/\?.*$/, "");

    // A second admin opens the same order…
    const other = await browser.newPage();
    try {
      await demoSignIn(other, "admin Aisyah");
      await other.goto(orderUrl);
      await other.getByRole("button", { name: "Edit details" }).click();

      // …meanwhile the first admin saves a change.
      await page.getByRole("button", { name: "Edit details" }).click();
      await page.getByRole("dialog").getByLabel("Customer name").fill(`${customer} (first)`);
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByRole("dialog")).toBeHidden();

      // The second admin's save, from the page as they opened it, is refused with a way out.
      await other.getByRole("dialog").getByLabel("Customer name").fill(`${customer} (second)`);
      await other.getByRole("button", { name: "Save changes" }).click();
      await expect(other.getByRole("dialog").getByRole("alert")).toContainText(
        "This order changed since you opened it",
      );
      await other.goto(orderUrl);
      await expect(other.getByText(`${customer} (first)`)).toBeVisible();
    } finally {
      await other.close();
    }
  });

  test("when WhatsApp cannot be used, the same message can be copied (FMEA #11)", async ({
    page,
    context,
    browserName,
  }) => {
    if (browserName === "chromium") await context.grantPermissions(["clipboard-write"]);
    // Records what the app writes to the clipboard (reading it back is not allowed in every
    // engine); the write itself still goes through.
    await page.addInitScript(() => {
      const recorded = window as unknown as { copiedText?: string };
      const write = navigator.clipboard?.writeText.bind(navigator.clipboard);
      if (!write) return;
      navigator.clipboard.writeText = async (text: string) => {
        await write(text);
        recorded.copiedText = text;
      };
    });
    const customer = `E2E Copy ${Date.now()}`;
    await createOrder(page, customer);
    await page.getByRole("button", { name: "Copy message" }).click();

    // Copied, or (where the browser refuses the clipboard) shown to select by hand.
    const copied = page.getByText("Copied. Paste it into SMS or another app.");
    const manual = page.getByRole("textbox", { name: /Copying is blocked here/ });
    await expect(copied.or(manual)).toBeVisible();
    const text = (await copied.isVisible())
      ? await page.evaluate(() => (window as unknown as { copiedText?: string }).copiedText ?? "")
      : await manual.inputValue();
    expect(text).toContain("Hi Yusoff, new job assigned:");
    expect(text).toContain(customer);
  });

  test("reassigns with a reason, which appears in the history", async ({ page }) => {
    await createOrder(page, `E2E Reassign ${Date.now()}`);

    await page.getByRole("button", { name: "Reassign" }).click();
    const dialog = page.getByRole("dialog", { name: "Reassign technician" });
    const picker = dialog.getByLabel("Technician");
    const ali = await picker.locator("option", { hasText: "Ali" }).getAttribute("value");
    await picker.selectOption(ali ?? "");
    await dialog.getByRole("button", { name: "Assign" }).click();
    await expect(dialog.getByText("A reason for reassigning is required")).toBeVisible();

    await dialog.getByLabel("Reason").fill("Yusoff on medical leave");
    await dialog.getByRole("button", { name: "Assign" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("reassigned from Yusoff to Ali")).toBeVisible();
    await expect(page.getByText("“Yusoff on medical leave”")).toBeVisible();
  });

  test("finds an order by customer name", async ({ page }) => {
    const customer = `E2E Search ${Date.now()}`;
    await createOrder(page, customer);

    // The top-bar search box (in the Menu sheet on phones) submits to the order list.
    await openMenuOnPhone(page);
    // By role, so the hidden desktop box does not also match on phones.
    const search = page.getByRole("searchbox", { name: "Search orders" });
    await search.fill(customer);
    await search.press("Enter");
    await expect(page).toHaveURL(/\/orders\?q=/);
    await expect(page.getByText("1 order", { exact: true })).toBeVisible();
    // A table row on desktop, a card on phones.
    await expect(
      page.getByRole("main").getByText(customer).locator("visible=true").first(),
    ).toBeVisible();
  });
});

test("managers can browse orders but cannot create or edit them", async ({ page }) => {
  await demoSignIn(page, "manager Rahman");
  await page.goto("/orders");
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(page.getByRole("link", { name: "+ New order" })).toHaveCount(0);

  await page.getByRole("link", { name: /^ORD-/ }).first().click();
  await expect(page.getByRole("heading", { name: /^ORD-/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit details" })).toHaveCount(0);

  await page.goto("/orders/new");
  await expect(page).toHaveURL(/\/home$/);
});

test("technicians cannot open the staff order screens", async ({ page }) => {
  await demoSignIn(page, "technician Ali");
  await page.goto("/orders");
  await expect(page).toHaveURL(/\/tech$/);
});

test.describe("order list and form details", () => {
  test.beforeEach(async ({ page }) => demoSignIn(page, "admin Aisyah"));

  test("the service types come from the lookup table (FR-ORD-13)", async ({ page }) => {
    await page.goto("/orders/new");
    const options = await page.getByLabel("Service type").locator("option").allInnerTexts();
    // The seeded service_types rows, in id order (also asserted in supabase/tests/orders).
    expect(options.slice(1)).toEqual([
      "Installation",
      "Aircond Cleaning / Servicing",
      "Repair",
      "Gas Refill",
      "Inspection / Troubleshooting",
      "Other",
    ]);
  });

  test("the technician picker counts each technician's jobs that day (FR-ORD-6)", async ({
    page,
  }, testInfo) => {
    // One technician per browser project, on a date no other test uses, so parallel runs never meet.
    const technician = projectTechnician(testInfo.project.name);
    const offsetDays = 400 + (Math.floor(Date.now() / 1000) % 500);
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(
      new Date(Date.now() + offsetDays * 86_400_000),
    );
    const countOn = async (): Promise<number> => {
      await page.goto("/orders/new");
      // Let the form hydrate first: a date typed before then changes no schedules.
      await page.waitForLoadState("networkidle");
      // Changing the date reloads that day's schedules (a server action POST); wait for it,
      // or the counts are still the default date's.
      const reloaded = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" && response.url().includes("/orders/new"),
      );
      await page.getByLabel("Date").fill(date);
      await reloaded;
      await expect(page.getByText("Job counts are for the job's date.")).toBeVisible();
      const label = await page
        .getByLabel("Technician")
        .locator("option", { hasText: technician })
        .innerText();
      return Number(/· (\d+) jobs?$/.exec(label)?.[1]);
    };

    const before = await countOn();
    await createOrderFor(page, `E2E Day load ${Date.now()}`, { technician, date });
    expect(await countOn()).toBe(before + 1);

    // The Reassign dialog counts the same way, for the job's own date: on another job that
    // day (Ali's), our technician shows the new total.
    await createOrderFor(page, `E2E Day load reassign ${Date.now()}`, { technician: "Ali", date });
    await page.getByRole("button", { name: "Reassign" }).click();
    const dialog = page.getByRole("dialog", { name: "Reassign technician" });
    await expect(
      dialog
        .getByLabel("Technician")
        .locator("option", { hasText: `${technician} · ${before + 1} job` }),
    ).toHaveCount(1);
  });

  test("lists 25 orders a page, Closed ones included (FR-ORD-11)", async ({ page }) => {
    await page.goto("/orders");
    // One link per order: a table row on desktop, a card on phones (hidden copies drop out).
    const orderLinks = page.getByRole("main").getByRole("link", { name: /^ORD-/ });
    await expect(orderLinks).toHaveCount(25);
    await expect(page.getByText(/^Page 1 of \d+$/)).toBeVisible();
    await page.getByRole("link", { name: "Next" }).click();
    await expect(page.getByText(/^Page 2 of \d+$/)).toBeVisible();
    await expect(orderLinks.first()).toBeVisible();

    // A Closed order also turns up in the unfiltered list when searched for.
    await page.goto("/orders?status=closed");
    const closedNo = (await orderLinks.first().innerText()).match(/ORD-\d{6}-\d{4}/)?.[0] ?? "";
    expect(closedNo).not.toBe("");
    await page.goto(`/orders?q=${closedNo}`);
    await expect(page.getByText("1 order", { exact: true })).toBeVisible();
    await expect(orderLinks.first()).toContainText(closedNo);
  });
});
