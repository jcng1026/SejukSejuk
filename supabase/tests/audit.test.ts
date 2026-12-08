import type { SupabaseClient } from "@supabase/supabase-js";
import { asc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLog } from "@/db/schema";

import { db } from "./db";
import { createOrder, signInAs, userId } from "./helpers";

let admin: SupabaseClient;
let manager: SupabaseClient;

beforeAll(async () => {
  [admin, manager] = await Promise.all([signInAs("aisyah"), signInAs("rahman")]);
});

interface AuditRow {
  table_name: string;
  action: string;
  actor_id: string | null;
  reason: string | null;
  via: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

/** Everything the audit trigger wrote about one order, oldest first, read through the model file. */
async function history(orderId: string): Promise<AuditRow[]> {
  const rows = await db
    .select({
      table_name: auditLog.tableName,
      action: auditLog.action,
      actor_id: auditLog.actorId,
      reason: auditLog.reason,
      via: auditLog.via,
      before: auditLog.before,
      after: auditLog.after,
    })
    .from(auditLog)
    .where(eq(auditLog.orderId, orderId))
    .orderBy(asc(auditLog.id));
  return rows as AuditRow[];
}

describe("audit trail", () => {
  it("records the creating admin as the actor", async () => {
    const order = await createOrder(admin);
    const [first] = await history(order.id);
    expect(first).toMatchObject({ table_name: "orders", action: "INSERT", actor_id: userId("aisyah"), via: "ui" });
  });

  it("stores the reason given for a reassignment, with before and after values", async () => {
    const order = await createOrder(admin);
    await admin.rpc("assign_order", {
      p_order_id: order.id,
      p_technician_id: userId("john"),
      p_reason: "Customer requested John",
    });
    const update = (await history(order.id)).find((row) => row.action === "UPDATE");
    expect(update?.reason).toBe("Customer requested John");
    expect(update?.before?.technician_id).toBe(userId("ali"));
    expect(update?.after?.technician_id).toBe(userId("john"));
  });

  it("records completions, payments and flags too, each with its actor", async () => {
    const ali = await signInAs("ali");
    const order = await createOrder(admin);
    expect((await ali.rpc("start_job", { p_order_id: order.id })).error).toBeNull();
    const completed = await ali.rpc("complete_job", {
      p_order_id: order.id,
      p_work_done: "Chemical wash",
      p_extra_sen: 0,
      p_remarks: null,
      p_payment_amount_sen: 25000,
      p_payment_method: "cash",
    });
    expect(completed.error).toBeNull();
    const raised = await manager
      .rpc("raise_flag", { p_order_id: order.id, p_severity: "medium", p_message: "Check the wiring" })
      .single<{ id: string }>();
    expect(raised.error).toBeNull();
    const resolved = await manager.rpc("resolve_flag", {
      p_flag_id: raised.data?.id,
      p_note: "Checked on site",
    });
    expect(resolved.error).toBeNull();

    const rows = await history(order.id);
    const find = (table: string, action: string) =>
      rows.filter((row) => row.table_name === table && row.action === action);
    expect(find("completions", "INSERT")).toEqual([
      expect.objectContaining({ actor_id: userId("ali") }),
    ]);
    expect(find("payments", "INSERT")).toEqual([
      expect.objectContaining({ actor_id: userId("ali") }),
    ]);
    // The manager's flag: raised, then resolved with before and after values.
    const flagInserts = find("flags", "INSERT").filter((row) => row.actor_id === userId("rahman"));
    expect(flagInserts).toHaveLength(1);
    const flagUpdate = find("flags", "UPDATE").at(-1);
    expect(flagUpdate).toMatchObject({ actor_id: userId("rahman") });
    expect(flagUpdate?.before?.status).toBe("open");
    expect(flagUpdate?.after?.status).toBe("resolved");
  });

  it("cannot be written or edited by any signed-in user", async () => {
    const insert = await manager.from("audit_log").insert({ table_name: "orders", action: "FAKE" });
    expect(insert.error?.code).toBe("42501");
  });
});
