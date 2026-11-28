import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { authorizeToolCall, toolDeclarations, toolsFor } from "./tools";

const names = (role: Parameters<typeof toolsFor>[0]) => toolsFor(role).map((tool) => tool.name);

describe("role tool sets (FR-AI-3)", () => {
  it("gives technicians only their own-data tools", () => {
    expect(names("technician")).toEqual(["jobs_list", "job_detail", "job_counts", "flags_summary"]);
  });

  it("gives admins operations tools but not revenue", () => {
    expect(names("admin")).toEqual([
      "jobs_list",
      "job_detail",
      "job_counts",
      "technician_leaderboard",
      "technician_workload",
      "flags_summary",
      "business_overview",
    ]);
  });

  it("gives managers everything", () => {
    expect(names("manager")).toContain("revenue_summary");
    expect(names("manager")).toHaveLength(8);
  });

  it("declares a JSON schema for every tool it sends to the model", () => {
    for (const declaration of toolDeclarations("manager")) {
      expect(declaration.function.parameters).toMatchObject({ type: "object" });
      expect(declaration.function.parameters).not.toHaveProperty("$schema");
    }
  });
});

describe("authorizeToolCall (stage 4)", () => {
  it("accepts a valid call from an allowed role", () => {
    expect(
      authorizeToolCall("admin", "job_counts", '{"date_range":"today","status":"completed"}').ok,
    ).toBe(true);
    expect(
      authorizeToolCall(
        "manager",
        "jobs_list",
        '{"date_range":{"from":"2026-11-01","to":"2026-11-30"}}',
      ).ok,
    ).toBe(true);
  });

  it("rejects a tool outside the role, even if the model asks for it", () => {
    expect(
      authorizeToolCall("technician", "revenue_summary", '{"date_range":"today"}'),
    ).toMatchObject({
      ok: false,
      reason: "revenue_summary not allowed for technician",
    });
    expect(authorizeToolCall("admin", "revenue_summary", '{"date_range":"today"}').ok).toBe(false);
    expect(authorizeToolCall("technician", "technician_workload", '{"week":"this_week"}').ok).toBe(
      false,
    );
  });

  it("rejects unknown tools, broken JSON and arguments outside the schema", () => {
    expect(authorizeToolCall("manager", "run_sql", '{"query":"select 1"}').ok).toBe(false);
    expect(authorizeToolCall("manager", "jobs_list", "{not json").ok).toBe(false);
    for (const args of [
      '{"date_range":"forever"}',
      '{"date_range":"today","limit":500}',
      '{"date_range":"today","sql":"drop table orders"}',
      '{"date_range":{"from":"2025-01-01","to":"2026-01-01"}}',
    ]) {
      expect(authorizeToolCall("manager", "jobs_list", args).ok, args).toBe(false);
    }
    expect(authorizeToolCall("manager", "job_detail", '{"order_no":"1 OR 1=1"}').ok).toBe(false);
  });
});

describe("business_overview", () => {
  const rpc = vi.fn(async (name: string) =>
    name === "kpi_summary"
      ? {
          data: [
            { jobs_completed: 264, revenue_sen: 14175000, payments_sen: 13400000, open_flags: 9 },
          ],
          error: null,
        }
      : { data: [], error: null },
  );
  const countQuery = (count: number) => ({
    select: () => ({ eq: async () => ({ count, error: null }) }),
  });
  const supabase = {
    rpc,
    from: (table: string) => (table === "orders" ? countQuery(12) : countQuery(0)),
  } as unknown as SupabaseClient;

  async function overview(role: "admin" | "manager") {
    const call = authorizeToolCall(role, "business_overview", '{"date_range":"this_month"}');
    if (!call.ok) throw new Error(call.reason);
    return call.run({ supabase, role, now: new Date("2026-11-27T02:00:00Z") });
  }

  it("gives managers the period's jobs, money, flags and review backlog in one call", async () => {
    expect(await overview("manager")).toEqual({
      data: {
        period: "2026-11-01 to 2026-11-30",
        jobs_completed: 264,
        revenue_rm: 141750,
        payments_collected_rm: 134000,
        open_flags_now: 9,
        awaiting_review_now: 12,
      },
      source: { tool: "business_overview", period: "this_month" },
    });
  });

  it("leaves the money out for admins", async () => {
    const { data } = await overview("admin");
    expect(data).not.toHaveProperty("revenue_rm");
    expect(data).not.toHaveProperty("payments_collected_rm");
    expect(data).toMatchObject({ jobs_completed: 264, awaiting_review_now: 12 });
  });

  it("is not offered to technicians", () => {
    expect(authorizeToolCall("technician", "business_overview", '{"date_range":"today"}').ok).toBe(
      false,
    );
  });
});

describe("flags_summary", () => {
  it("sends totals by severity and rule plus only the ten most serious flags", async () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({
      order_no: `ORD-261128-${String(i).padStart(4, "0")}`,
      severity: i < 4 ? "high" : "low",
      status: "open",
      rule_code: i < 4 ? "underpaid" : "late_completion",
      technician_name: "Ali",
      raised_at: "2026-11-27T02:00:00Z",
    }));
    const supabase = {
      rpc: vi.fn(async () => ({ data: rows, error: null })),
    } as unknown as SupabaseClient;
    const call = authorizeToolCall("manager", "flags_summary", '{"date_range":"this_week"}');
    if (!call.ok) throw new Error(call.reason);
    const { data } = await call.run({ supabase, role: "manager", now: new Date() });
    expect(data).toMatchObject({
      total: 30,
      by_severity: { high: 4, low: 26 },
      by_rule: { underpaid: 4, late_completion: 26 },
    });
    expect((data as { most_serious: unknown[] }).most_serious).toHaveLength(10);
    expect(data).not.toHaveProperty("truncated");
  });
});
