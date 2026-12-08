import type { SupabaseClient } from "@supabase/supabase-js";
import { and, desc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLog, orders } from "@/db/schema";

import { db } from "./db";
import { anonClient, createOrder, expectErrorCode, signInAs, userId } from "./helpers";

let admin: SupabaseClient;
let manager: SupabaseClient;
let ali: SupabaseClient;

beforeAll(async () => {
  [admin, manager, ali] = await Promise.all([signInAs("aisyah"), signInAs("rahman"), signInAs("ali")]);
});

function edits(orderId: string, overrides: Record<string, unknown> = {}) {
  return {
    p_order_id: orderId,
    p_customer_name: "Ahmad bin Ali",
    p_customer_phone: "60198765432",
    p_customer_address: "No. 3, Jalan Bayu, Klang",
    p_problem_description: "Indoor unit leaking",
    p_service_type_id: 3,
    p_quoted_sen: 30000,
    p_admin_notes: "Gate code 1234",
    ...overrides,
  };
}

describe("update_order", () => {
  it("lets an admin edit an Assigned order without a reason", async () => {
    const { id } = await createOrder(admin);
    const { error } = await admin.rpc("update_order", edits(id));
    expect(error).toBeNull();

    const [saved] = await db
      .select({
        customerName: orders.customerName,
        customerPhone: orders.customerPhone,
        serviceTypeId: orders.serviceTypeId,
        quotedSen: orders.quotedSen,
        adminNotes: orders.adminNotes,
      })
      .from(orders)
      .where(eq(orders.id, id));
    expect(saved).toEqual({
      customerName: "Ahmad bin Ali",
      customerPhone: "60198765432",
      serviceTypeId: 3,
      quotedSen: 30000,
      adminNotes: "Gate code 1234",
    });
  });

  it("requires a reason once the job is In Progress, and records it", async () => {
    const { id } = await createOrder(admin);
    await ali.rpc("start_job", { p_order_id: id });

    expectErrorCode((await admin.rpc("update_order", edits(id))).error, "VALIDATION");
    const ok = await admin.rpc("update_order", edits(id, { p_reason: "Customer corrected address" }));
    expect(ok.error).toBeNull();

    const [latest] = await db
      .select({ reason: auditLog.reason })
      .from(auditLog)
      .where(and(eq(auditLog.orderId, id), eq(auditLog.action, "UPDATE")))
      .orderBy(desc(auditLog.id))
      .limit(1);
    expect(latest.reason).toBe("Customer corrected address");
  });

  it("lets an admin edit a New (unassigned) order without a reason", async () => {
    const { id } = await createOrder(admin, { p_technician_id: null });
    expect((await admin.rpc("update_order", edits(id))).error).toBeNull();
  });

  it("refuses anonymous callers at the grant level", async () => {
    const { id } = await createOrder(admin);
    const { error } = await anonClient().rpc("update_order", edits(id));
    expect(error?.code).toBe("42501");
  });

  it("refuses edits once the job is done", async () => {
    const { id } = await createOrder(admin);
    expect((await ali.rpc("start_job", { p_order_id: id })).error).toBeNull();
    expect(
      (await ali.rpc("complete_job", { p_order_id: id, p_work_done: "Done", p_extra_sen: 0 }))
        .error,
    ).toBeNull();

    const { error } = await admin.rpc("update_order", edits(id, { p_reason: "Too late" }));
    expectErrorCode(error, "INVALID_TRANSITION");
  });

  it("validates like create_order", async () => {
    const { id } = await createOrder(admin);
    expectErrorCode(
      (await admin.rpc("update_order", edits(id, { p_customer_phone: "0123" }))).error,
      "VALIDATION",
    );
    expectErrorCode(
      (await admin.rpc("update_order", edits(id, { p_quoted_sen: -5 }))).error,
      "VALIDATION",
    );
  });

  it("is admin-only", async () => {
    const { id } = await createOrder(admin);
    expectErrorCode((await manager.rpc("update_order", edits(id))).error, "FORBIDDEN");
    expectErrorCode((await ali.rpc("update_order", edits(id))).error, "FORBIDDEN");
  });
});

describe("concurrent admin edits (FMEA #8)", () => {
  const updatedAt = async (id: string) =>
    (await db.select({ updatedAt: orders.updatedAt }).from(orders).where(eq(orders.id, id)))[0]
      .updatedAt;

  it("refuses an edit made from a stale copy, instead of overwriting the other admin's change", async () => {
    const { id } = await createOrder(admin);
    const opened = await updatedAt(id);

    // Another admin saves first…
    expect((await admin.rpc("update_order", edits(id, { p_expected_updated_at: opened }))).error).toBeNull();
    // …so the first admin's save, from the page as they opened it, is refused.
    const stale = await admin.rpc(
      "update_order",
      edits(id, { p_customer_name: "Overwritten", p_expected_updated_at: opened }),
    );
    expectErrorCode(stale.error, "CONFLICT");
    const [kept] = await db
      .select({ customerName: orders.customerName })
      .from(orders)
      .where(eq(orders.id, id));
    expect(kept.customerName).toBe("Ahmad bin Ali");
  });

  it("checks reassigning and rescheduling the same way", async () => {
    const { id } = await createOrder(admin);
    const opened = await updatedAt(id);
    expect((await admin.rpc("update_order", edits(id))).error).toBeNull();

    const reassign = await admin.rpc("assign_order", {
      p_order_id: id,
      p_technician_id: userId("john"),
      p_reason: "Ali is off",
      p_expected_updated_at: opened,
    });
    expectErrorCode(reassign.error, "CONFLICT");
    const reschedule = await admin.rpc("reschedule_order", {
      p_order_id: id,
      p_scheduled_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      p_reason: "Customer away",
      p_expected_updated_at: opened,
    });
    expectErrorCode(reschedule.error, "CONFLICT");
  });

  it("accepts an edit from an up-to-date copy, and callers that send no copy", async () => {
    const { id } = await createOrder(admin);
    const current = await admin.rpc("update_order", edits(id, { p_expected_updated_at: await updatedAt(id) }));
    expect(current.error).toBeNull();
    expect((await admin.rpc("update_order", edits(id, { p_admin_notes: "No copy sent" }))).error).toBeNull();
  });
});
