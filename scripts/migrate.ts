/** Applies SQL migrations from ./drizzle. Used by `vercel-build` so the hosted DB is always up to date. */
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

// Neon via Vercel may expose DATABASE_URL* or POSTGRES_URL* depending on the integration version.
const url =
  process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.warn("DATABASE_URL is not set: skipping migrations. Add a Postgres database (e.g. Neon) and redeploy.");
  process.exit(0);
}
const pool = new pg.Pool({ connectionString: url, max: 1 });
await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
await pool.end();
console.log("Migrations applied.");
