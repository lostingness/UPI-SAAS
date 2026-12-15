// Supply ADMIN_PASSWORD in the process environment.
import { getSql } from "../lib/db";
import bcrypt from "bcryptjs";
import { existsSync } from "node:fs";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }
  const [email, name] = process.argv.slice(2);
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    console.error("Usage: create-admin.ts <email> [name]");
    process.exit(1);
  }
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (password.length < 10) {
    console.error("Password must be at least 10 characters.");
    process.exit(1);
  }
  const sql = getSql();
  const hash = await bcrypt.hash(password, 12);
  const rows = await sql`
    INSERT INTO users (name, email, password, role, is_active)
    VALUES (${name ?? "Admin"}, ${email.toLowerCase()}, ${hash}, 'admin', true)
    ON CONFLICT (email) DO UPDATE SET password = EXCLUDED.password, role = 'admin', is_active = true
    RETURNING id, email, role`;
  const user = (rows as { id: number }[])[0];
  await sql`INSERT INTO installation_guards (name, user_id) VALUES ('primary_admin', ${user.id})
    ON CONFLICT (name) DO NOTHING`;
  console.log(`Admin ready: ${email} (id ${user.id})`);
}
main().catch((e) => {
  console.error("Could not create admin");
  process.exit(1);
});
