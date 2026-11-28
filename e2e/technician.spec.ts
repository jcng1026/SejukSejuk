import { expect, test, type Page } from "@playwright/test";

import {
  closeExtraContexts,
  createOrder,
  demoSignIn,
  mytToday,
  openMenuOnPhone,
  projectTechnician,
} from "./helpers";

test.afterEach(closeExtraContexts);

// 1×1 transparent PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

test("a technician completes a job on their phone, and the office sees it", async ({ browser }) => {
  const customer = `E2E Field ${Date.now()}`;

  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  const orderId = await createOrder(office, customer, {
    technician: "Ali",
    date: mytToday(),
    quoted: "180",
  });

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await demoSignIn(phone, "technician Ali");
  await expect(phone.getByRole("navigation", { name: "Jobs" })).toBeVisible();
  await expect(phone.getByText(customer).first()).toBeVisible();

  await phone.goto(`/tech/jobs/${orderId}`);
  await phone.getByRole("button", { name: "Start job" }).click();
  await expect(phone.getByRole("heading", { name: "Complete job" })).toBeVisible();

  await phone.getByLabel("Work done").fill("Cleared drain pipe, chemical wash");
  await phone.getByLabel("Extra charges (RM)").fill("50");
  await expect(phone.getByText("RM 230.00", { exact: true })).toBeVisible();
  await phone.getByLabel("Remarks").fill("Replaced drain pipe");

  await phone.locator('input[type="file"][multiple]').setInputFiles({
    name: "outdoor-unit.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(phone.getByText("1 / 6")).toBeVisible();

  await phone.getByLabel("Payment received from customer").check();
  await expect(phone.getByLabel("Amount (RM)")).toHaveValue("230.00");
  await phone.getByLabel("Method").selectOption("qr");
  await phone.getByRole("button", { name: "Mark job done" }).click();
  await expect(phone.getByText("✓ Job marked done. Nice work.")).toBeVisible();
  await expect(phone.getByText("1 file(s) attached")).toBeVisible();

  await office.goto(`/orders/${orderId}`);
  await expect(office.getByText("RM 230.00 · QR (DuitNow)")).toBeVisible();
  await expect(office.getByText("Files (1)")).toBeVisible();
  await expect(office.getByText("Ali marked the job done")).toBeVisible();
});

test("a technician cannot open another technician's job", async ({ browser }) => {
  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  const customer = `E2E Private ${Date.now()}`;
  const orderId = await createOrder(office, customer, { technician: "John" });

  const phone = await browser.newPage();
  await demoSignIn(phone, "technician Ali");
  // Streamed pages render not-found UI after the 200 status is sent, so check what
  // the technician sees: the not-found page and none of the job's details.
  await phone.goto(`/tech/jobs/${orderId}`);
  await expect(phone.getByText("This page could not be found.")).toBeVisible();
  await expect(phone.getByText(customer)).toHaveCount(0);
});

/** Creates a job for `technician` today and opens it, started, on the technician's page. */
async function startedJob(office: Page, technician: Page, technicianName: string): Promise<string> {
  const orderId = await createOrder(office, `E2E ${technicianName} ${Date.now()}`, {
    technician: technicianName,
    date: mytToday(),
  });
  await technician.goto(`/tech/jobs/${orderId}`);
  await technician.getByRole("button", { name: "Start job" }).click();
  await expect(technician.getByRole("heading", { name: "Complete job" })).toBeVisible();
  await technician.getByLabel("Work done").fill("Chemical wash");
  return orderId;
}

const STORAGE_UPLOAD = "**/storage/v1/object/job-files/**";

test("Mark job done waits for uploads, and a failed upload can be retried (FR-TEC-6, NFR-7)", async ({
  browser,
  page,
}) => {
  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  await demoSignIn(page, "technician Ali");
  await startedJob(office, page, "Ali");

  // Hold the first upload, then fail it; let every later one through.
  let release: (() => void) | undefined;
  let attempts = 0;
  await page.route(STORAGE_UPLOAD, async (route) => {
    attempts += 1;
    if (attempts > 1) return route.continue();
    await new Promise<void>((resolve) => (release = resolve));
    return route.abort("failed");
  });

  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: "indoor-unit.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  const markDone = page.getByRole("button", { name: "Mark job done" });
  await expect(page.getByText("Waiting for uploads…")).toBeVisible();
  await expect(markDone).toBeDisabled();

  await expect.poll(() => release !== undefined).toBe(true);
  release?.();
  await expect(page.getByText("Retry or remove the failed files first")).toBeVisible();
  await expect(markDone).toBeDisabled();

  await page.getByRole("button", { name: "Retry indoor-unit.png" }).click();
  await expect(page.getByRole("img", { name: "indoor-unit.png" })).toBeVisible();
  await expect(markDone).toBeEnabled();
  await markDone.click();
  await expect(page.getByText("✓ Job marked done. Nice work.")).toBeVisible();
  await expect(page.getByText("1 file(s) attached")).toBeVisible();
});

test("large photos are compressed to JPEG in the browser before upload (FR-TEC-4)", async ({
  browser,
  page,
}) => {
  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  await demoSignIn(page, "technician Ali");
  await startedJob(office, page, "Ali");

  // A 1400 × 1400 photo of noise: several MB as PNG, well over the 1.5 MB compression threshold.
  const photo = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1400;
      const context = canvas.getContext("2d");
      const pixels = context!.createImageData(1400, 1400);
      for (let i = 0; i < pixels.data.length; i += 1) {
        pixels.data[i] = i % 4 === 3 ? 255 : Math.floor(Math.random() * 256);
      }
      context!.putImageData(pixels, 0, 0);
      return canvas.toDataURL("image/png").split(",")[1];
    }),
    "base64",
  );
  expect(photo.length).toBeGreaterThan(1.5 * 1024 * 1024);

  const upload = page.waitForRequest((request) =>
    request.url().includes("/storage/v1/object/job-files/"),
  );
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: "outdoor-unit.png",
    mimeType: "image/png",
    buffer: photo,
  });
  const request = await upload;
  // Stored as a JPEG under its new name: compressImage only swaps the file when the JPEG
  // is smaller (not every engine exposes the upload body to measure it directly).
  expect(new URL(request.url()).pathname).toMatch(/-outdoor-unit\.jpg$/);
  // The preview keeps the name the technician chose.
  await expect(page.getByRole("img", { name: "outdoor-unit.png" })).toBeVisible();
});

test("the job-done sound plays, and stays off once the technician switches it off (FR-NOT-4)", async ({
  browser,
  page,
}, testInfo) => {
  // Counts the notes the app starts, which is what the technician would hear.
  await page.addInitScript(() => {
    const counted = window as unknown as { notes: number };
    counted.notes = 0;
    if (!("AudioContext" in window)) return;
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

  const name = projectTechnician(testInfo.project.name);
  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  await demoSignIn(page, `technician ${name}`);
  // The sound switch is in the top bar on desktop and in the Menu on phones.
  await openMenuOnPhone(page);
  const soundOn = page.getByRole("button", { name: "Sound on" });
  await expect(soundOn).toHaveAttribute("aria-pressed", "true");
  // Playwright's WebKit build for Windows has no Web Audio (iOS Safari does), so there the
  // test checks the saved switch but cannot listen.
  const canListen = await page.evaluate(() => "AudioContext" in window);
  if (!canListen) {
    testInfo.annotations.push({ type: "note", description: "No Web Audio in this engine build" });
  }

  await startedJob(office, page, name);
  await page.getByRole("button", { name: "Mark job done" }).click();
  await expect(page.getByText("✓ Job marked done. Nice work.")).toBeVisible();
  if (canListen) await expect.poll(notes).toBe(2);

  // Off, and still off after a reload: the choice is saved per user.
  const soundOff = page.getByRole("button", { name: "Sound off" });
  try {
    await openMenuOnPhone(page);
    await soundOn.click();
    await expect(soundOff).toHaveAttribute("aria-pressed", "false");
    // The switch is disabled while the choice saves; reload only once it is saved.
    await expect(soundOff).toBeEnabled();
    await page.reload();
    await openMenuOnPhone(page);
    await expect(soundOff).toBeVisible();

    await startedJob(office, page, name);
    await page.getByRole("button", { name: "Mark job done" }).click();
    await expect(page.getByText("✓ Job marked done. Nice work.")).toBeVisible();
    // The success screen plays its sound as it appears (the "on" case above heard it by now).
    if (canListen) expect(await notes()).toBe(0);
  } finally {
    // Leave the technician as the seed has them, even after a failure, for later runs.
    await openMenuOnPhone(page);
    if (await soundOff.isVisible()) {
      await soundOff.click();
      await expect(soundOn).toBeEnabled();
    }
  }
});

test("a replaced or dropped receipt is deleted from Storage, not left behind (FMEA #13)", async ({
  browser,
  page,
}) => {
  const office = await browser.newPage();
  await demoSignIn(office, "admin Aisyah");
  await demoSignIn(page, "technician Ali");
  await startedJob(office, page, "Ali");

  // Record what the browser uploads and what it asks Storage to delete.
  const uploaded: string[] = [];
  const deleted: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.includes("/storage/v1/object/job-files")) return;
    if (request.method() === "POST" && /receipt-/.test(url)) {
      uploaded.push(decodeURIComponent(new URL(url).pathname).replace(/^.*\/job-files\//, ""));
    }
    if (request.method() === "DELETE") deleted.push(request.postData() ?? "");
  });

  await page.getByLabel("Payment received from customer").check();
  const receipt = page.getByLabel("Receipt photo (optional)");
  await receipt.setInputFiles({ name: "first.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Receipt uploaded.")).toBeVisible();
  await receipt.setInputFiles({ name: "second.png", mimeType: "image/png", buffer: PNG });
  await expect.poll(() => uploaded.length).toBe(2);
  // The first receipt was replaced: deleted.
  await expect.poll(() => deleted.join(" ")).toContain(uploaded[0]);

  // No payment after all: the second one goes too.
  await expect(page.getByText("Receipt uploaded.")).toBeVisible();
  await page.getByLabel("Payment received from customer").uncheck();
  await expect.poll(() => deleted.join(" ")).toContain(uploaded[1]);
});
