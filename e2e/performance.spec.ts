import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";

import { demoSignIn } from "./helpers";

// NFR-2: LCP < 2.5 s on 4G for the technician home; app-page JS < 300 KB gzipped.
// Budgets apply to the production build, so this runs only with CI=1 (next start); the dev
// server ships unminified code. Throttling needs Chromium's DevTools protocol, so it runs on
// the phone-sized Chromium project; WebKit has no equivalent hook.

const LCP_BUDGET_MS = 2500;
const JS_BUDGET_BYTES = 300 * 1024;
/** Lighthouse's mobile throttling ("slow 4G"): 150 ms round trip, 1.6 Mbps down, 750 Kbps up. */
const SLOW_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(!process.env.CI, "Budgets apply to the production build: run with CI=1");
  test.skip(
    browserName !== "chromium" || testInfo.project.name !== "mobile",
    "Measured once, on the Chromium phone project",
  );
});

/**
 * Opens the technician home as a first visit over slow 4G: signed in, but in a fresh context
 * with the HTTP cache off, so every script and style really crosses the network.
 */
async function firstVisit<T>(
  browser: Browser,
  page: Page,
  testInfo: TestInfo,
  measure: (first: Page) => Promise<T>,
): Promise<T> {
  await demoSignIn(page, "technician Ali");
  const fresh = await browser.newContext({
    ...testInfo.project.use,
    storageState: await page.context().storageState(),
  });
  try {
    const first = await fresh.newPage();
    const devtools = await fresh.newCDPSession(first);
    await devtools.send("Network.enable");
    await devtools.send("Network.setCacheDisabled", { cacheDisabled: true });
    await devtools.send("Network.emulateNetworkConditions", SLOW_4G);
    await first.goto(new URL("/tech", testInfo.project.use.baseURL).href, { waitUntil: "load" });
    return await measure(first);
  } finally {
    await fresh.close();
  }
}

test("the technician home paints its main content within 2.5 s on 4G", async ({
  browser,
  page,
}, testInfo) => {
  const lcp = await firstVisit(browser, page, testInfo, (first) =>
    first.evaluate(
      () =>
        new Promise<number>((resolve) => {
          new PerformanceObserver((entries) => {
            const last = entries.getEntries().at(-1);
            if (last) resolve(last.startTime);
          }).observe({ type: "largest-contentful-paint", buffered: true });
        }),
    ),
  );
  testInfo.annotations.push({ type: "measured", description: `LCP ${Math.round(lcp)} ms` });
  expect(lcp).toBeGreaterThan(0);
  expect(lcp).toBeLessThan(LCP_BUDGET_MS);
});

test("the technician home loads under 300 KB of JavaScript, gzipped", async ({
  browser,
  page,
}, testInfo) => {
  const sizes = await firstVisit(browser, page, testInfo, async (first) => {
    await first.waitForLoadState("networkidle");
    return first.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter((entry) => (entry as PerformanceResourceTiming).initiatorType === "script")
        .map((entry) => (entry as PerformanceResourceTiming).encodedBodySize),
    );
  });
  const total = sizes.reduce((sum, size) => sum + size, 0);
  testInfo.annotations.push({
    type: "measured",
    description: `JS ${Math.round(total / 1024)} KB gzipped`,
  });
  // With the cache off, every script was fetched and has a real size.
  expect(sizes.length).toBeGreaterThan(0);
  expect(sizes.every((size) => size > 0)).toBe(true);
  expect(total).toBeLessThan(JS_BUDGET_BYTES);
});
