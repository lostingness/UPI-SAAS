import { getSql } from "@/lib/db";
import { isCronAuthorized } from "@/lib/cron-handlers";
import { sendMail, mailReady } from "@/lib/mail";
import { sha256Hex } from "@/lib/crypto";
import { ok, handleError } from "@/lib/http";
import { gatewayConfig } from "@/lib/config/gateway";
export const maxDuration = 60;
export async function GET(req: Request) {
  if (!isCronAuthorized(req))
    return new Response("Unauthorized", { status: 401 });
  try {
    const sql = getSql();
    const overdue =
      await sql`UPDATE invoices SET status='overdue',updated_at=now() WHERE status='unpaid' AND due_at<now() RETURNING id`;
    await sql`DELETE FROM password_reset_tokens WHERE expires_at<now()`;
    await sql`DELETE FROM upi_rate_limits WHERE window_start<now()-interval '1 day'`;
    await sql`DELETE FROM provider_callbacks WHERE processed_at<now()-interval '30 days'`;
    if (!mailReady())
      return ok({ overdue: overdue.length, mail: "unconfigured" });
    const batch = await sql`WITH candidates AS (
      SELECT u.id AS merchant_user_id,CASE WHEN s.status='trialing' THEN s.trial_ends_at
      WHEN s.status='past_due' THEN s.grace_ends_at WHEN s.status IN ('active','legacy_grandfathered') THEN s.ends_at
      WHEN s.id IS NULL THEN u.subscription_ends_at END AS deadline
      FROM users u LEFT JOIN LATERAL (SELECT * FROM subscriptions WHERE merchant_user_id=u.id ORDER BY id DESC LIMIT 1) s ON true
      WHERE role='merchant' AND is_active AND approval_status='approved'),
      upcoming AS (SELECT *,CASE WHEN deadline<=now()+interval '1 day' THEN 1 ELSE 7 END AS days_before FROM candidates
        WHERE deadline>now() AND deadline<=now()+interval '7 days'),
      claims AS (INSERT INTO subscription_reminder_deliveries(merchant_user_id,deadline,days_before,claimed_at)
        SELECT x.*,now() FROM upcoming x LEFT JOIN subscription_reminder_deliveries d USING(merchant_user_id,deadline,days_before)
        WHERE d.sent_at IS NULL AND (d.claimed_at IS NULL OR d.claimed_at<now()-interval '10 minutes') ORDER BY x.deadline LIMIT 10
        ON CONFLICT(merchant_user_id,deadline,days_before) DO UPDATE SET claimed_at=now()
        WHERE subscription_reminder_deliveries.sent_at IS NULL AND subscription_reminder_deliveries.claimed_at<now()-interval '10 minutes'
        RETURNING id,merchant_user_id,deadline)
      SELECT c.id,c.deadline,u.email FROM claims c JOIN users u ON u.id=c.merchant_user_id`;
    let sent = 0;
    for (const row of batch) {
      try {
        await sendMail(
          String(row.email),
          "Renewal reminder",
          "Your current access ends on " +
            new Date(row.deadline).toUTCString() +
            ". Review your plan at " +
            gatewayConfig.appUrl +
            "/subscription",
          sha256Hex("renew:" + row.id),
        );
        await sql`UPDATE subscription_reminder_deliveries SET sent_at=now() WHERE id=${row.id}`;
        sent++;
      } catch {
        console.error("Renewal mail failed");
      }
    }
    return ok({ overdue: overdue.length, sent, failed: batch.length - sent });
  } catch (e) {
    return handleError(e);
  }
}
