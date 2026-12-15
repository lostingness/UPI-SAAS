import { readdirSync, readFileSync, existsSync } from "node:fs";
import { database } from "../lib/db";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
async function migrate() {
  if (
    process.argv.includes("--production-only") &&
    process.env.VERCEL_ENV !== "production"
  )
    return;
  const db = database();
  const c = await db.connect();
  let file = "schema";
  try {
    await c.query("BEGIN");
    await c.query("SET LOCAL lock_timeout = '15s'");
    await c.query(
      "SELECT pg_advisory_xact_lock(hashtext('upi_saas:migrations'))",
    );
    await c.query("CREATE SCHEMA IF NOT EXISTS upi_saas");
    await c.query("SET LOCAL search_path TO upi_saas");
    await c.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    for (file of readdirSync("db/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      if (
        (
          await c.query("SELECT 1 FROM schema_migrations WHERE version=$1", [
            file,
          ])
        ).rowCount
      )
        continue;
      await c.query(readFileSync("db/migrations/" + file, "utf8"));
      await c.query("INSERT INTO schema_migrations(version) VALUES($1)", [
        file,
      ]);
      console.log("Applied", file);
    }
    await c.query("SELECT id FROM users LIMIT 0");
    await c.query("COMMIT");
    console.log("PostgreSQL schema upi_saas ready");
  } catch (e) {
    await c.query("ROLLBACK");
    console.error("Migration rolled back", file, (e as { code?: string }).code);
    process.exitCode = 1;
  } finally {
    c.release();
    await db.end();
  }
}
migrate().catch(() => {
  console.error("Database connection failed");
  process.exitCode = 1;
});
