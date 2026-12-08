import { eq, is, sql } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import * as schema from "@/db/schema";
import { orders } from "@/db/schema";

import { asUser, db } from "./db";
import { newOrder, userId } from "./helpers";

const exported: unknown[] = Object.values(schema);
const tables = exported.filter((value): value is PgTable => is(value, PgTable));
const enums = exported.filter(
  (value): value is { enumName: string; enumValues: readonly string[] } =>
    typeof value === "function" && "enumName" in value && "enumValues" in value,
);

interface ColumnRow extends Record<string, unknown> {
  name: string;
  type: string;
  not_null: boolean;
}

/** The live columns of one table, as Postgres itself describes them. */
async function databaseColumns(schemaName: string, table: string): Promise<ColumnRow[]> {
  const { rows } = await db.execute<ColumnRow>(sql`
    select a.attname as name, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as not_null
    from pg_attribute a
    where a.attrelid = to_regclass(${`${schemaName}.${table}`}) and a.attnum > 0 and not a.attisdropped
    order by a.attname`);
  return rows;
}

describe("the model file (src/db/schema.ts) matches the database", () => {
  it("finds the model's tables and enums (so the checks below cannot pass vacuously)", () => {
    expect(tables.length).toBeGreaterThanOrEqual(14);
    expect(enums.length).toBeGreaterThanOrEqual(8);
  });

  it("defines every table, column, type and NOT NULL exactly as the database has them", async () => {
    for (const table of tables) {
      const config = getTableConfig(table);
      const schemaName = config.schema ?? "public";
      const model = config.columns
        .map((column) => ({
          name: column.name,
          type: column.getSQLType().replace(/^"?public"?\./, ""),
          not_null: column.notNull,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      expect(await databaseColumns(schemaName, config.name), `${schemaName}.${config.name}`).toEqual(
        model,
      );
    }
  });

  it("has a model for every table the app owns, and nothing more", async () => {
    const { rows } = await db.execute<{ name: string }>(sql`
      select table_schema || '.' || table_name as name from information_schema.tables
      where table_schema in ('public', 'private') and table_type = 'BASE TABLE' order by 1`);
    const modelled = tables
      .map((table) => {
        const config = getTableConfig(table);
        return `${config.schema ?? "public"}.${config.name}`;
      })
      .sort();
    expect(rows.map((row) => row.name)).toEqual(modelled);
  });

  it("has a model for every enum in the database, and nothing more", async () => {
    const { rows } = await db.execute<{ name: string }>(sql`
      select t.typname as name from pg_type t join pg_namespace n on n.oid = t.typnamespace
      where t.typtype = 'e' and n.nspname = 'public' order by 1`);
    expect(rows.map((row) => row.name)).toEqual(enums.map((e) => e.enumName).sort());
  });

  it("defines every enum with the database's values, in order", async () => {
    for (const modelEnum of enums) {
      const { rows } = await db.execute<{ label: string }>(sql`
        select e.enumlabel as label from pg_enum e
        where e.enumtypid = to_regtype(${`public.${modelEnum.enumName}`})
        order by e.enumsortorder`);
      expect(rows.map((row) => row.label), modelEnum.enumName).toEqual(modelEnum.enumValues);
    }
  });
});

describe("asUser: model queries run under the database's access rules", () => {
  it("shows a technician only their own jobs", async () => {
    const seen = await asUser(userId("ali"), (tx) =>
      tx.select({ technicianId: orders.technicianId }).from(orders),
    );
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen.map((row) => row.technicianId))).toEqual(new Set([userId("ali")]));
  });

  it("shows a deactivated technician nothing, though their old jobs exist", async () => {
    const theirs = await db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.technicianId, userId("hafiz")));
    expect(theirs.length).toBeGreaterThan(0);
    expect(await asUser(userId("hafiz"), (tx) => tx.select().from(orders))).toEqual([]);
  });

  it("shows a manager every order", async () => {
    const [all] = await db.select({ count: sql<number>`count(*)::int` }).from(orders);
    const [managerSees] = await asUser(userId("rahman"), (tx) =>
      tx.select({ count: sql<number>`count(*)::int` }).from(orders),
    );
    expect(managerSees.count).toBe(all.count);
  });

  it("applies the database's role checks to writes, and rolls every write back", async () => {
    const input = newOrder();
    const createOrder = sql`select id from public.create_order(
      ${input.p_customer_name}, ${input.p_customer_phone}, ${input.p_customer_address},
      ${input.p_problem_description}, ${input.p_service_type_id}::smallint, ${input.p_quoted_sen},
      ${input.p_scheduled_at}::timestamptz, ${input.p_technician_id}::uuid, null)`;

    // Drizzle reports "Failed query: …" and keeps Postgres's own error as the cause.
    await expect(asUser(userId("ali"), (tx) => tx.execute(createOrder))).rejects.toMatchObject({
      cause: { message: expect.stringMatching(/^FORBIDDEN:/) },
    });
    const created = await asUser(userId("aisyah"), (tx) => tx.execute<{ id: string }>(createOrder));
    const [{ id }] = created.rows;
    expect(id).toBeTruthy();
    expect(await db.select().from(orders).where(eq(orders.id, id))).toEqual([]);
  });
});
