import { requireAdminConfirmed } from "@/lib/auth";
import { auditLog } from "@/lib/audit";
import { transaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { ok, handleError, readJson } from "@/lib/http";
import { parseBody } from "@/lib/validate";
import { parseIdParam } from "../../../../_saas-helpers";
import { getClientIp } from "@/lib/rate-limit";
import { z } from "zod";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdminConfirmed();
    const id = parseIdParam((await params).id);
    const data = parseBody(
      z.object({
        subscription_ends_at: z.iso.date().nullable(),
        reason: z.string().trim().min(5).max(500),
      }),
      await readJson(req),
    );
    const end = data.subscription_ends_at
      ? new Date(data.subscription_ends_at + "T23:59:59+05:30")
      : null;
    if (end && end.getTime() < Date.now())
      throw new ApiError(422, "Select today or a later date.");
    return await transaction(async (sql) => {
      const [merchant] =
        await sql`UPDATE users SET subscription_ends_at=${end},updated_at=now() WHERE id=${id} AND role='merchant' RETURNING id`;
      if (!merchant) throw new ApiError(404, "Merchant not found");
      const [sub] =
        await sql`SELECT id,status FROM subscriptions WHERE merchant_user_id=${id} ORDER BY id DESC LIMIT 1 FOR UPDATE`;
      if (sub) {
        const status = end ? sub.status : "legacy_grandfathered";
        await sql`UPDATE subscriptions SET ends_at=${end},status=${status},trial_ends_at=CASE WHEN status='trialing' THEN ${end} ELSE trial_ends_at END,version=version+1,updated_at=now() WHERE id=${sub.id}`;
        await sql`INSERT INTO subscription_events(subscription_id,merchant_user_id,actor_user_id,event_type,from_status,to_status,reason)
          VALUES(${sub.id},${id},${admin.id},'expiry_changed',${sub.status},${status},${data.reason})`;
      }
      await auditLog(
        sql,
        admin.id,
        "merchant_access_updated",
        "user",
        id,
        data,
        getClientIp(req),
      );
      return ok({ id, ends_at: end });
    });
  } catch (e) {
    return handleError(e);
  }
}
