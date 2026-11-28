import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { demoSignIn } from "./helpers";

const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** WCAG 2.2 A/AA violations on the current page, as "rule: element" lines. */
async function violations(page: Page, skipRules: string[] = []): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(WCAG_AA)
    .disableRules(skipRules)
    // The Next.js dev indicator is not part of the app.
    .exclude("nextjs-portal")
    .analyze();
  return results.violations.flatMap((violation) =>
    violation.nodes.map((node) => `${violation.id}: ${node.target.join(" ")}`),
  );
}

test("the sign-in page meets WCAG 2.2 AA", async ({ page }) => {
  await page.goto("/login");
  expect(await violations(page)).toEqual([]);
});

// One test per page: each gets its own time budget and they run in parallel.
for (const path of [
  "/home",
  "/orders",
  "/review",
  "/flags",
  "/dashboard",
  "/team",
  "/audit",
  "/ai-log",
]) {
  test(`the staff page ${path} meets WCAG 2.2 AA`, async ({ page }) => {
    await demoSignIn(page, "manager Rahman");
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await violations(page)).toEqual([]);
  });
}

test("the calendar, the order page and the AI panel meet WCAG 2.2 AA", async ({ page }) => {
  await demoSignIn(page, "manager Rahman");
  const found: string[] = [];
  // Calendar: the list view (one full-width row per job) passes every rule, and is the
  // WCAG 2.5.8 "equivalent control" for the dense week grid, which is checked for
  // everything except target size.
  await page.goto("/calendar");
  await page.waitForLoadState("networkidle");
  found.push(...(await violations(page, ["target-size"])).map((line) => `/calendar grid ${line}`));
  await page.getByLabel("List view", { exact: true }).click();
  await page.waitForLoadState("networkidle");
  found.push(...(await violations(page)).map((line) => `/calendar list ${line}`));

  await page.goto("/orders");
  await page.getByRole("main").getByRole("link", { name: /^ORD-/ }).first().click();
  await page.waitForLoadState("networkidle");
  found.push(...(await violations(page)).map((line) => `order page ${line}`));
  await page.getByRole("button", { name: "Ask AI" }).click();
  found.push(...(await violations(page)).map((line) => `AI panel ${line}`));
  expect(found).toEqual([]);
});

test("the technician screens meet WCAG 2.2 AA", async ({ page }) => {
  await demoSignIn(page, "technician Ali");
  const found: string[] = [];
  for (const path of ["/tech", "/tech/upcoming", "/tech/history"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    found.push(...(await violations(page)).map((line) => `${path} ${line}`));
  }
  await page.goto("/tech/upcoming");
  const job = page.getByRole("main").getByRole("link").first();
  if ((await job.count()) > 0) {
    await job.click();
    await page.waitForLoadState("networkidle");
    found.push(...(await violations(page)).map((line) => `job page ${line}`));
  }
  expect(found).toEqual([]);
});

/** Presses Tab until `target` has focus; fails after `max` presses. */
async function tabTo(page: Page, target: Locator, max = 60): Promise<void> {
  await expect(target).toBeAttached();
  for (let presses = 0; presses < max; presses += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${target}`);
}

/** Outline and ring (box-shadow): what draws a focus indicator. */
function focusLook(target: Locator): Promise<string> {
  return target.evaluate((element) => {
    const style = getComputedStyle(element);
    const outline =
      style.outlineStyle === "none" || style.outlineWidth === "0px"
        ? ""
        : `${style.outlineStyle} ${style.outlineWidth}`;
    return `${outline}|${style.boxShadow === "none" ? "" : style.boxShadow}`;
  });
}

/** Tabs to `target` and checks a focus indicator appears that was not there before. */
async function tabToWithVisibleFocus(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  const unfocused = await focusLook(target);
  await tabTo(page, target);
  const focused = await focusLook(target);
  expect(focused, "a focus outline or ring").not.toBe("|");
  expect(focused, "different from the unfocused look").not.toBe(unfocused);
}

// Safari's engine leaves links out of the Tab order unless the user turns on full keyboard
// access, which Playwright's WebKit cannot; there only buttons and fields can be tabbed to.
const LINKS_NOT_TABBABLE = "WebKit leaves links out of the Tab order by default, like Safari";

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 1024;

test("on a phone, the staff Menu opens, keeps focus and closes by keyboard (NFR-6)", async ({
  page,
}) => {
  test.skip(!isPhone(page), "Phone layout only");
  await demoSignIn(page, "manager Rahman");
  await page.waitForLoadState("networkidle");
  const menu = page.getByRole("button", { name: "Menu" });
  await tabToWithVisibleFocus(page, menu);
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Menu" });
  await expect(sheet).toBeVisible();
  // Focus is inside the sheet, and Escape hands it back to the Menu button.
  expect(await sheet.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(menu).toBeFocused();
});

test("staff can open a page by keyboard alone (NFR-6)", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", LINKS_NOT_TABBABLE);
  await demoSignIn(page, "manager Rahman");
  await page.waitForLoadState("networkidle");
  if (isPhone(page)) {
    const menu = page.getByRole("button", { name: "Menu" });
    await tabTo(page, menu);
    await page.keyboard.press("Enter");
    await tabToWithVisibleFocus(
      page,
      page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Orders" }),
    );
  } else {
    await tabToWithVisibleFocus(
      page,
      page.getByRole("banner").getByRole("link", { name: "Orders" }),
    );
  }
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/orders$/);
});

test("technicians can switch between their job tabs by keyboard alone (NFR-6)", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", LINKS_NOT_TABBABLE);
  await demoSignIn(page, "technician Ali");
  await page.waitForLoadState("networkidle");
  await tabToWithVisibleFocus(
    page,
    page.getByRole("navigation", { name: "Jobs" }).getByRole("link", { name: "Upcoming" }),
  );
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/tech\/upcoming$/);
  await expect(page.getByRole("heading", { name: "Upcoming" })).toBeVisible();
});

test("animations are switched off for people who ask for reduced motion (NFR-6)", async ({
  page,
}) => {
  const fadeSeconds = async () => {
    await page.goto("/login");
    const word = page
      .getByRole("heading", { name: "Every job, from order to closed." })
      .locator("span")
      .first();
    return word.evaluate((element) => {
      const value = getComputedStyle(element).animationDuration;
      return value.endsWith("ms") ? Number.parseFloat(value) / 1000 : Number.parseFloat(value);
    });
  };

  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await fadeSeconds()).toBeGreaterThan(0.5);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await fadeSeconds()).toBeLessThan(0.001);
});
