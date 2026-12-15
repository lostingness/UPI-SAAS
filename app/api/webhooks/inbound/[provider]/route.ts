import { getSql } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { checkOrder, loadAccount, loadOrderByNo } from "@/lib/orders/check";
import { decryptAccountCredentials } from "@/lib/orders/create";
import { ok, handleError } from "@/lib/http";
import { checkDbRateLimit, getClientIp } from "@/lib/rate-limit";
import { sha256Hex } from "@/lib/crypto";
import { parseCallback, authenticCallback } from "@/lib/provider-callback";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider } = await params;
    if (!(await checkDbRateLimit("callback:" + getClientIp(req), 180)).allowed)
      throw new ApiError(429, "Try later");
    const raw = await req.text();
    const event = parseCallback(provider, raw);
    if (
      typeof event.order !== "string" ||
      !/^[A-Za-z0-9_-]{1,32}$/.test(event.order)
    )
      throw new ApiError(400, "Invalid order");
    const order = await loadOrderByNo(event.order);
    const account = order && (await loadAccount(order.payment_account_id));
    if (
      !order ||
      order.environment !== "live" ||
      !account ||
      !(provider === "phonepe"
        ? account.provider === "phonepe_pg"
        : ["paytm_business", "paytm_pg"].includes(account.provider)) ||
      !authenticCallback(
        event,
        req.headers.get("authorization"),
        decryptAccountCredentials(account),
      )
    )
      throw new ApiError(401, "Invalid callback");
    const sql = getSql();
    const digest = sha256Hex(provider + ":" + raw);
    const claims =
      await sql`INSERT INTO provider_callbacks(fingerprint,order_id) VALUES(${digest},${order.id})
      ON CONFLICT(fingerprint) DO UPDATE SET received_at=now()
      WHERE provider_callbacks.processed_at IS NULL AND provider_callbacks.received_at < now()-interval '60 seconds'
      RETURNING order_id`;
    if (!claims.length) {
      const [receipt] =
        await sql`SELECT processed_at FROM provider_callbacks WHERE fingerprint=${digest}`;
      if (!receipt?.processed_at) throw new ApiError(503, "Processing");
      return ok({ received: true });
    }
    // An authenticated notification only schedules a fresh server-to-server check.
    // Never use the posted amount, state or transaction reference as evidence.
    try {
      const after = await checkOrder(order, true);
      if (
        after.status !== "paid" &&
        (event.params?.get("STATUS") === "TXN_SUCCESS" ||
          (provider === "phonepe" &&
            JSON.parse(raw).event === "checkout.order.completed"))
      )
        throw new ApiError(503, "Confirmation pending");
      await sql`UPDATE provider_callbacks SET processed_at=now() WHERE fingerprint=${digest}`;
    } catch (error) {
      await sql`DELETE FROM provider_callbacks WHERE fingerprint=${digest} AND processed_at IS NULL`;
      throw error;
    }
    return ok({ received: true });
  } catch (e) {
    return handleError(e);
  }
}
