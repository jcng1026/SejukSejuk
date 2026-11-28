import { expect, test, type Page } from "@playwright/test";

import { closeExtraContexts, createOrder, demoSignIn, mytToday, waitForContent } from "./helpers";

test.afterEach(closeExtraContexts);

// NFR-1: a phone layout below 1024px and a desktop layout from 1024px, for every role.
// Runs on every project: desktop Chrome, Pixel 7 (Chromium) and iPhone 15 (WebKit).

const STAFF_PAGES = [
  "/home",
  "/orders",
  "/orders/new",
  "/review",
  "/flags",
  "/calendar",
  "/dashboard",
  "/team",
  "/audit",
  "/ai-log",
];
const TECH_PAGES = ["/tech", "/tech/upcoming", "/tech/history"];
/** WCAG 2.5.5 / NFR-1 touch target for the technician's phone screens. */
const TOUCH_PX = 44;

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 1024;

/** How far the page itself scrolls sideways (0 = fits). Wide tables scroll inside their own box. */
function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

function expectTouchSize(name: string, box: { width: number; height: number } | null): void {
  expect(box, `${name} is on screen`).not.toBeNull();
  expect(box!.height, `${name} height`).toBeGreaterThanOrEqual(TOUCH_PX);
  expect(box!.width, `${name} width`).toBeGreaterThanOrEqual(TOUCH_PX);
}

// Every role gets the same shell: on a phone a top bar with Menu and bottom tabs (and only
// the content between them scrolls); on desktop the tabs move into the top bar as pills.
for (const { who, home, nav, tabs } of [
  { who: "manager Rahman", home: /\/home$/, nav: "Main", tabs: 4 },
  { who: "technician Ali", home: /\/tech$/, nav: "Jobs", tabs: 3 },
]) {
  test(`${who} gets the shared phone or desktop layout to match the screen`, async ({ page }) => {
    await demoSignIn(page, who);
    await expect(page).toHaveURL(home);
    const topNav = page.getByRole("banner").getByRole("navigation");
    // Hidden elements drop out of getByRole, so these counts check what is on screen.
    await expect(topNav).toHaveCount(isPhone(page) ? 0 : 1);
    await expect(page.getByRole("button", { name: "Menu" })).toHaveCount(isPhone(page) ? 1 : 0);
    // Exactly one main nav shows: the bottom tabs on a phone, the top-bar pills on desktop.
    await expect(page.getByRole("navigation", { name: nav })).toHaveCount(1);
    if (isPhone(page)) {
      const bottomTabs = page.getByRole("navigation", { name: nav }).getByRole("link");
      await expect(bottomTabs).toHaveCount(tabs);
      for (const tab of await bottomTabs.all()) {
        expectTouchSize(await tab.innerText(), await tab.boundingBox());
      }
      // The tabs sit below the content, never over it: the page itself does not scroll.
      expect(
        await page.evaluate(
          () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
        ),
      ).toBeLessThanOrEqual(1);
    }
  });
}

// One test per page: each gets its own time budget and they run in parallel.
for (const path of STAFF_PAGES) {
  test(`the staff page ${path} does not scroll sideways`, async ({ page }) => {
    await demoSignIn(page, "manager Rahman");
    await page.goto(path);
    await waitForContent(page);
    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(1);
  });
}

for (const path of TECH_PAGES) {
  test(`the technician page ${path} does not scroll sideways`, async ({ page }) => {
    await demoSignIn(page, "technician Ali");
    await page.goto(path);
    await waitForContent(page);
    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(1);
  });
}

test("the order page and the technician's job page do not scroll sideways", async ({
  browser,
  page,
}) => {
  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  const orderId = await createOrder(office, `E2E Layout ${Date.now()}`, { technician: "Ali" });
  await office.close();

  await demoSignIn(page, "manager Rahman");
  await page.goto(`/orders/${orderId}`);
  await waitForContent(page);
  expect(await sidewaysOverflow(page), "order page").toBeLessThanOrEqual(1);

  await demoSignIn(page, "technician Ali");
  await page.goto(`/tech/jobs/${orderId}`);
  await waitForContent(page);
  expect(await sidewaysOverflow(page), "job page").toBeLessThanOrEqual(1);
});

test("on a phone the job's main action is pinned at the bottom, with large Navigate and Call buttons", async ({
  browser,
  page,
}) => {
  test.skip(!isPhone(page), "Phone layout only: on desktop the action follows the content");
  // The test's own job, so there is always one waiting to be started.
  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  const orderId = await createOrder(office, `E2E Pinned ${Date.now()}`, { technician: "Ali" });
  await office.close();

  await demoSignIn(page, "technician Ali");
  await page.goto(`/tech/jobs/${orderId}`);
  const startJob = page.getByRole("button", { name: "Start job" });
  expectTouchSize("Start job", await startJob.boundingBox());
  for (const name of ["Navigate", /^Call /]) {
    expectTouchSize(String(name), await page.getByRole("link", { name }).boundingBox());
  }

  // In the bottom quarter of the screen, at the top of the page and after scrolling to its end
  // (on phones the content area between header and tabs is what scrolls).
  const viewportHeight = page.viewportSize()!.height;
  for (const scrollTo of ["top", "end"]) {
    if (scrollTo === "end") {
      await page.getByRole("main").evaluate((main) => main.scrollTo(0, main.scrollHeight));
    }
    await expect(startJob).toBeInViewport();
    const box = await startJob.boundingBox();
    expect(box!.y, `Start job near the bottom (${scrollTo})`).toBeGreaterThan(
      viewportHeight * 0.75 - box!.height,
    );
  }
});

test("a tablet under 1024px gets the phone layout", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await demoSignIn(page, "manager Rahman");
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("navigation")).toHaveCount(0);
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(1);
});

test("the phone Menu closes when the screen grows into the desktop layout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await demoSignIn(page, "manager Rahman");
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole("dialog", { name: "Menu" })).toHaveCount(0);
  await expect(page.getByRole("banner").getByRole("navigation", { name: "Main" })).toBeVisible();
});

// On desktop the round AI button must never sit on top of a link or button (WCAG 2.5.8:
// a covered target is a smaller target). Phones scroll content clear of it instead.
for (const { who, path } of [
  { who: "technician Ali", path: "/tech/upcoming" },
  { who: "manager Rahman", path: "/review" },
  { who: "manager Rahman", path: "/flags" },
]) {
  test(`on desktop the AI button covers nothing on ${path}`, async ({ page }) => {
    test.skip(isPhone(page), "Desktop layout only");
    await demoSignIn(page, who);
    await page.goto(path);
    await waitForContent(page);
    const ai = await page.getByRole("button", { name: "Ask AI" }).boundingBox();
    expect(ai).not.toBeNull();
    const covered = await page.getByRole("main").evaluate((main, button) => {
      const overlaps = (rect: DOMRect) =>
        rect.left < button.x + button.width &&
        rect.right > button.x &&
        rect.top < button.y + button.height &&
        rect.bottom > button.y;
      return [...main.querySelectorAll("a, button")]
        .filter((element) => overlaps(element.getBoundingClientRect()))
        .map((element) => element.textContent?.trim().slice(0, 40));
    }, ai!);
    expect(covered).toEqual([]);
  });
}

test("on desktop the technician's main action follows the content instead of floating over it", async ({
  browser,
  page,
}) => {
  test.skip(isPhone(page), "Desktop layout only: phones pin the main action above the tabs");
  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  const orderId = await createOrder(office, `E2E Desktop action ${Date.now()}`, {
    technician: "Ali",
    date: mytToday(),
  });

  await demoSignIn(page, "technician Ali");
  await waitForContent(page);
  // A pinned button would sit over the job list once the day is busy (CI's axe run caught it).
  const openJob = page.getByRole("link", { name: /^(Open|Continue) job$/ });
  const pinned = await openJob.evaluate((link) => {
    for (let element: Element | null = link; element; element = element.parentElement) {
      if (["sticky", "fixed"].includes(getComputedStyle(element).position)) return true;
    }
    return false;
  });
  expect(pinned).toBe(false);

  await page.goto(`/tech/jobs/${orderId}`);
  await waitForContent(page);
  const startJob = page.getByRole("button", { name: "Start job" });
  expect(
    await startJob.evaluate((button) => {
      for (let element: Element | null = button; element; element = element.parentElement) {
        if (["sticky", "fixed"].includes(getComputedStyle(element).position)) return true;
      }
      return false;
    }),
  ).toBe(false);
});
