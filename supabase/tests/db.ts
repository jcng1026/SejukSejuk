import { sql, TransactionRollbackError } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

import * as schema from "@/db/schema";

/** Always the local Supabase database (helpers.ts refuses any other for the API clients). */
const LOCAL_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const pool = new pg.Pool({ connectionString: LOCAL_DATABASE_URL, max: 4, allowExitOnIdle: true });

/**
 * The model file's typed client (src/db/schema.ts), connected as the database owner, so it
 * sees every row regardless of RLS. Use it to set up and check state; use asUser, or a
 * signInAs client, to act as an app user.
 */
export const db = drizzle(pool, { schema });

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Runs `work` as a signed-in app user, the way the Supabase API does: role `authenticated`
 * and the user's id in the JWT claims, so RLS and every role check in the database apply.
 * The transaction is always rolled back, so nothing written inside outlives the call.
 */
export async function asUser<T>(userId: string, work: (tx: Transaction) => Promise<T>): Promise<T> {
  const claims = JSON.stringify({ sub: userId, role: "authenticated" });
  let result: T | undefined;
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      result = await work(tx);
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }
  return result as T;
}
