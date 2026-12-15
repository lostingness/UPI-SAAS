import { getSql } from "@/lib/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const sql = getSql();
    const [row] =
      await sql`SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '020_gateway.sql') AS ready, (SELECT 1 FROM users LIMIT 1) AS probe`;
    if (
      !row?.ready ||
      !process.env.SESSION_SECRET ||
      !process.env.ENCRYPTION_KEY ||
      !process.env.CRON_SECRET
    )
      throw Error();
    return Response.json(
      { status: "ok", database: "ready", application: "upi-saas" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
