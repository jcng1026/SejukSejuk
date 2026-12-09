import { expect, test, type Page } from "@playwright/test";

import { findDemoUser } from "../src/lib/demo-users";

import { demoSignIn, mytToday, projectTechnician } from "./helpers";

// The REST API (PR 3): the same workflow and the same refusals as the app's forms, driven over
// HTTP with the signed-in session, as Swagger UI's Try it out does.

function technicianId(projectName: string): string {
  const key = projectTechnician(projectName).toLowerCase();
  const id = findDemoUser(key)?.id;
  if (!id) throw new Error(`No demo user ${key}`);
  return id;
}

function newOrderBody(customer: string, technician: string | null) {
  return {
    customerName: customer,
    customerPhone: "012-778 4455",
    customerAddress: "No. 8, Jalan Kenari 2, Puchong",
    problemDescription: "Indoor unit dripping water",
    serviceTypeId: 3,
    quoted: "180",
    date: mytToday(),
    time: "15:00",
    technicianId: technician ?? "",
  };
}

async function signedIn(page: Page, who: string): Promise<Page> {
  await demoSignIn(page, who);
  return page;
}

test("an order runs end to end through the REST API", async ({ browser }, testInfo) => {
  const technician = projectTechnician(testInfo.project.name);
  const admin = await signedIn(await browser.newPage(), "admin Aisyah");
  const tech = await signedIn(await browser.newPage(), `technician ${technician}`);
  const manager = await signedIn(await browser.newPage(), "manager Rahman");

  const created = await admin.request.post("/api/orders", {
    data: newOrderBody(
      `API ${testInfo.project.name} ${Date.now()}`,
      technicianId(testInfo.project.name),
    ),
  });
  expect(created.status()).toBe(201);
  const { data: order } = await created.json();
  expect(order).toMatchObject({ status: "assigned", orderNo: expect.stringMatching(/^ORD-/) });

  const started = await tech.request.post(`/api/orders/${order.id}/start`);
  expect(started.status()).toBe(200);
  // The state machine refuses a second start, over HTTP as in the app.
  const again = await tech.request.post(`/api/orders/${order.id}/start`);
  expect(again.status()).toBe(409);
  expect((await again.json()).error.code).toBe("INVALID_TRANSITION");

  const done = await tech.request.post(`/api/orders/${order.id}/complete`, {
    data: {
      workDone: "Cleaned the drain pipe",
      extra: 0,
      paymentReceived: true,
      paymentAmount: "180",
      paymentMethod: "cash",
    },
  });
  expect(done.status(), await done.text()).toBe(200);

  const approved = await manager.request.post(`/api/orders/${order.id}/review`, {
    data: { decision: "approve" },
  });
  expect(approved.status()).toBe(200);
  expect((await manager.request.post(`/api/orders/${order.id}/close`)).status()).toBe(200);

  const read = await admin.request.get(`/api/orders/${order.id}`);
  expect(read.status()).toBe(200);
  expect((await read.json()).data).toMatchObject({ id: order.id, status: "closed" });
});

test("the API refuses what the app refuses", async ({ browser, playwright }, testInfo) => {
  const technician = projectTechnician(testInfo.project.name);
  const admin = await signedIn(await browser.newPage(), "admin Aisyah");
  const tech = await signedIn(await browser.newPage(), `technician ${technician}`);

  // Signed out: 401 with the error envelope, not a login page.
  const anonymous = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
  const signedOut = await anonymous.post("/api/orders", { data: newOrderBody("Nobody", null) });
  expect(signedOut.status()).toBe(401);
  expect((await signedOut.json()).error.code).toBe("UNAUTHENTICATED");
  await anonymous.dispose();

  // Wrong role: a technician cannot create orders.
  const byTech = await tech.request.post("/api/orders", {
    data: newOrderBody("Not allowed", null),
  });
  expect(byTech.status()).toBe(403);

  // Invalid fields: 400, with a message per field like the form shows.
  const invalid = await admin.request.post("/api/orders", {
    data: { ...newOrderBody("", null), customerPhone: "123" },
  });
  expect(invalid.status()).toBe(400);
  const { error } = await invalid.json();
  expect(error.code).toBe("VALIDATION");
  expect(Object.keys(error.fields)).toEqual(
    expect.arrayContaining(["customerName", "customerPhone"]),
  );

  // Cross-site calls and bodies that are not JSON are refused.
  const crossSite = await admin.request.post("/api/orders", {
    data: newOrderBody("Elsewhere", null),
    headers: { "sec-fetch-site": "cross-site" },
  });
  expect(crossSite.status()).toBe(403);
  // An older browser sends no Sec-Fetch-Site, but its Origin still gives another site away.
  const otherOrigin = await admin.request.post("/api/orders", {
    data: newOrderBody("Elsewhere", null),
    headers: { origin: "https://elsewhere.example" },
  });
  expect(otherOrigin.status()).toBe(403);
  const notJson = await admin.request.post("/api/orders", {
    data: "customerName=Plain",
    headers: { "content-type": "application/x-www-form-urlencoded" },
  });
  expect(notJson.status()).toBe(400);

  // Unknown ids are 404; a technician's list holds only their own jobs.
  expect((await admin.request.get("/api/orders/not-an-id")).status()).toBe(404);
  const list = await tech.request.get("/api/orders");
  expect(list.status()).toBe(200);
  const { data } = await list.json();
  expect(data.rows.length).toBeGreaterThan(0);
  expect(new Set(data.rows.map((row: { technicianName: string }) => row.technicianName))).toEqual(
    new Set([technician]),
  );
});

// FMEA #8 over HTTP: an edit must carry the order's updatedAt as loaded. Without it the
// database could not tell a stale edit from a fresh one, so it is refused, not waved through.
test("an edit without the order's version is refused, and a stale one conflicts", async ({
  browser,
}, testInfo) => {
  const admin = await signedIn(await browser.newPage(), "admin Aisyah");
  const edit = newOrderBody(`Stale ${testInfo.project.name} ${Date.now()}`, null);
  const created = await admin.request.post("/api/orders", { data: edit });
  expect(created.status()).toBe(201);
  const { data: order } = await created.json();
  const { data: loaded } = await (await admin.request.get(`/api/orders/${order.id}`)).json();
  const url = `/api/orders/${order.id}`;

  const unversioned = await admin.request.patch(url, { data: edit });
  expect(unversioned.status()).toBe(400);
  expect((await unversioned.json()).error.fields).toHaveProperty("expectedUpdatedAt");
  const unversionedAssign = await admin.request.post(`${url}/assign`, {
    data: { technicianId: technicianId(testInfo.project.name) },
  });
  expect(unversionedAssign.status()).toBe(400);
  const unversionedReschedule = await admin.request.post(`${url}/reschedule`, {
    data: { date: edit.date, time: "16:00", reason: "Customer asked" },
  });
  expect(unversionedReschedule.status()).toBe(400);

  const versioned = { ...edit, expectedUpdatedAt: loaded.updatedAt };
  const saved = await admin.request.patch(url, { data: versioned });
  expect(saved.status(), await saved.text()).toBe(200);
  // The same copy again is now stale: the first save moved the order on.
  const stale = await admin.request.patch(url, { data: versioned });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).error.code).toBe("CONFLICT");
});

test("Swagger UI shows every endpoint, and fits the screen", async ({ page }) => {
  await demoSignIn(page, "admin Aisyah");
  await page.goto("/api-docs");
  await expect(page.getByRole("heading", { name: "Sejuk Sejuk Ops API" })).toBeVisible({
    timeout: 30_000,
  });
  for (const path of ["/api/orders", "/api/orders/{id}/complete", "/api/flags/{id}/resolve"]) {
    await expect(page.locator(".opblock-summary-path", { hasText: path }).first()).toBeVisible();
  }
  // Like every page, it never scrolls sideways on a phone; wide parts scroll in their own box.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // Opening an operation runs swagger-client's OpenAPI 3.1 resolver, which a bundler can break
  // while the list above still renders. Try it out then calls the endpoint as the signed-in user.
  const listOrders = page.locator(".opblock-get").filter({
    has: page.locator('.opblock-summary-path[data-path="/api/orders"]'),
  });
  await listOrders.locator(".opblock-summary-control").click();
  await listOrders.getByRole("button", { name: "Try it out" }).click();
  await listOrders.getByRole("button", { name: "Execute" }).click();
  await expect(
    listOrders.locator(".live-responses-table .response-col_status:not(.col_header)"),
  ).toHaveText("200");
});
