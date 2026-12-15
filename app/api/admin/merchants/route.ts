import { requireAdminConfirmed } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { ok, handleError } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    await requireAdminConfirmed();
    const sql = getSql();
    const url = new URL(req.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
    const rows = await sql`
      SELECT u.id, u.name, u.email, u.business_name, u.is_active, u.created_at,
        COUNT(o.id) FILTER (WHERE o.environment = 'live') AS live_order_count,
        COUNT(o.id) FILTER (WHERE o.status = 'paid' AND o.environment = 'live') AS paid_count,
        COALESCE(SUM(o.amount) FILTER (WHERE o.status = 'paid' AND o.environment = 'live'), 0) AS paid_amount
      FROM users u LEFT JOIN orders o ON o.user_id = u.id
      WHERE u.role = 'merchant' GROUP BY u.id ORDER BY u.created_at DESC
      LIMIT 25 OFFSET ${(page - 1) * 25}`;
    return ok(rows);
  } catch (e) {
    return handleError(e);
  }
}

import { transaction } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { registerSchema, parseBody } from "@/lib/validate";
import { readJson } from "@/lib/http";
import { newApiKey, encryptText, newWebhookSecret } from "@/lib/crypto";
import { auditLog } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";
import { setMerchantApproval } from "@/lib/saas";
import { z } from "zod";
export async function POST(req: Request) {
  try {
    const admin = await requireAdminConfirmed();
    const raw = await readJson(req);
    const data = parseBody(registerSchema, raw);
    const { subscription_ends_at } = parseBody(
      z.object({ subscription_ends_at: z.iso.date().nullable().optional() }),
      raw,
    );
    const end = subscription_ends_at
      ? new Date(subscription_ends_at + "T23:59:59+05:30")
      : null;
    if (end && end.getTime() < Date.now())
      return Response.json({ message: "Use a future date" }, { status: 422 });
    const live = newApiKey(false),
      sandbox = newApiKey(true),
      hash = await hashPassword(data.password);
    return await transaction(async (sql) => {
      const [row] =
        await sql`INSERT INTO users (name,business_name,email,phone,password,role,approval_status,api_key,api_secret,sandbox_api_key,sandbox_api_secret,webhook_secret,sandbox_webhook_secret)
        VALUES(${data.name},${data.business_name},${data.email.toLowerCase()},${data.phone},${hash},'merchant','pending',
        ${live.key},${encryptText(live.secret)},${sandbox.key},${encryptText(sandbox.secret)},${encryptText(newWebhookSecret(false))},${encryptText(newWebhookSecret(true))}) RETURNING id`;
      const id = Number(row.id);
      await setMerchantApproval(sql, admin.id, id, "approved");
      if (end) {
        await sql`UPDATE users SET subscription_ends_at=${end} WHERE id=${id}`;
        await sql`UPDATE subscriptions SET ends_at=${end},trial_ends_at=${end} WHERE merchant_user_id=${id}`;
      }
      await auditLog(
        sql,
        admin.id,
        "merchant_created",
        "user",
        id,
        {},
        getClientIp(req),
      );
      return ok({ id }, 201);
    });
  } catch (e) {
    return handleError(e);
  }
}
