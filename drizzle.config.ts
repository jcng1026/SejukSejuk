import { defineConfig } from "drizzle-kit";

// Always the local Supabase database: drizzle-kit is only used to generate migrations (which
// needs no database) and to inspect the local one. The live database is changed solely by
// scripts/db-apply.mjs --remote.
const LOCAL_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: LOCAL_DATABASE_URL },
  schemaFilter: ["public", "private"],
  // Supabase owns these roles; the model never creates or drops them.
  entities: { roles: { provider: "supabase" } },
  migrations: { schema: "drizzle", table: "__drizzle_migrations" },
  strict: true,
  verbose: true,
});
