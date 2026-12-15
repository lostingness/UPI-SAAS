import https from "node:https";
import http from "node:http";
import { isIP } from "node:net";
import { getSql } from "../db";
import { decryptText } from "../crypto";
import { signWebhook } from "./signature";
import { checkSafeUrl } from "./safe-url";
import { hasSuccessfulLog } from "./history";
import { gatewayConfig } from "../config/gateway";

export interface OutboxEventRow {
  id: number;
  event_id: string;
  order_id: number;
  event: string;
  environment: string;
  payload: Record<string, unknown> | null;
  status: string;
  dispatch_attempts: number;
  delivery_attempts: number;
}

export async function sendOutboxEvent(
  eventId: string,
): Promise<{ delivered: boolean; reason: string }> {
  const sql = getSql();
  const rows =
    await sql`SELECT * FROM webhook_outbox WHERE event_id = ${eventId}`;
  const outbox = (rows as OutboxEventRow[])[0];
  if (!outbox) return { delivered: false, reason: "not_found" };
  if (outbox.status === "delivered")
    return { delivered: true, reason: "already_delivered" };
  if (outbox.status === "blocked")
    return { delivered: false, reason: "blocked" };
  if (!outbox.payload) return { delivered: false, reason: "payload_offloaded" };

  const orderRows =
    await sql`SELECT * FROM orders WHERE id = ${outbox.order_id}`;
  const order = (orderRows as Record<string, unknown>[])[0];
  if (!order) return { delivered: false, reason: "order_not_found" };

  // (1) Reconciliation.
  if (await hasSuccessfulLog(outbox.order_id, outbox.event_id, outbox.event)) {
    await markDelivered(outbox.id);
    return { delivered: true, reason: "reconciled" };
  }

  const userRows =
    await sql`SELECT * FROM users WHERE id = ${Number(order.user_id)}`;
  const user = (userRows as Record<string, unknown>[])[0];
  if (!user) return { delivered: false, reason: "merchant_not_found" };

  const sandbox = outbox.environment === "sandbox";
  const url = (sandbox ? user.sandbox_webhook_url : user.webhook_url) as
    string | null;
  const secretEnc = (
    sandbox ? user.sandbox_webhook_secret : user.webhook_secret
  ) as string | null;
  const fallbackEnc = (sandbox ? user.sandbox_api_secret : user.api_secret) as
    string | null;
  const secret = (() => {
    try {
      return decryptText(secretEnc) ?? decryptText(fallbackEnc);
    } catch {
      return null;
    }
  })();

  const block = async (label: string, errorLabel?: string) => {
    await sql`UPDATE webhook_outbox SET status = 'blocked',claim_token=NULL,claimed_at=NULL, last_error = ${label}, available_at = NULL, updated_at = NOW() WHERE id = ${outbox.id}`;
    if (errorLabel) await logAttempt(outbox, url, null, false, 1, errorLabel);
    return { delivered: false, reason: label };
  };
  if (!url || !secret) return block("configuration_missing");
  if (sandbox && url === (user.webhook_url as string | null))
    return block("environment_url_collision");

  // (4) SSRF re-validation at send time.
  let address: string;
  try {
    address = (await checkSafeUrl(url)).ips[0];
  } catch {
    await logAttempt(outbox, url, null, false, 1, "blocked_url");
    return block("blocked_url");
  }

  const body = JSON.stringify(outbox.payload);
  const { header, timestamp } = signWebhook(body, secret);
  const attempt = outbox.delivery_attempts + 1;
  let statusCode: number | null = null;
  let errorLabel: string | null = null;
  try {
    const res = await new Promise<{ status: number }>((resolve, reject) => {
      const client = url.startsWith("https:") ? https : http;
      // Pin the validated address without changing the Host header, TLS SNI
      // or certificate checks. Never follow a merchant's redirect.
      const request = client.request(
        url,
        {
          agent: false,
          family: isIP(address),
          lookup(_hostname, _opts, cb) {
            cb(null, address, isIP(address));
          },
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Signature": header,
            "X-Signature-Timestamp": String(timestamp),
            "X-Webhook-Timestamp": String(timestamp),
            "X-Event": outbox.event,
            "X-Event-Id": outbox.event_id,
          },

          signal: AbortSignal.timeout(15000),
        },
        (response) => {
          resolve({ status: response.statusCode ?? 502 });
          response.destroy();
        },
      );
      request.once("error", reject);
      request.end(body);
    });
    statusCode = res.status;
    if (res.status >= 200 && res.status < 300) {
      await logAttempt(outbox, url, statusCode, true, attempt, null);
      await markDelivered(outbox.id);
      return { delivered: true, reason: "ok" };
    }
    errorLabel =
      res.status >= 500 ? `http_${res.status}` : `http_${res.status}`;
  } catch (e) {
    const msg = String((e as Error)?.name ?? "");
    errorLabel =
      msg.includes("Timeout") || msg.includes("Abort")
        ? "timeout"
        : "network_error";
  }
  await logAttempt(outbox, url, statusCode, false, attempt, errorLabel);
  // Retry accounting: generation fencing via dispatch_attempts.
  const generations = outbox.dispatch_attempts;
  if (generations >= gatewayConfig.maxDispatchGenerations) {
    await sql`UPDATE webhook_outbox SET status = 'blocked',claim_token=NULL,claimed_at=NULL, last_error = 'exhausted_generations', available_at = NULL, updated_at = NOW() WHERE id = ${outbox.id}`;
    return { delivered: false, reason: "exhausted_generations" };
  }
  const backoff = [30, 120, 600, 1800, 3600][Math.min(attempt - 1, 4)];
  await sql`UPDATE webhook_outbox SET status = 'failed', claim_token=NULL, claimed_at=NULL, dispatch_attempts = ${generations},
    delivery_attempts = ${attempt}, last_error = ${errorLabel},
    available_at = NOW() + (${backoff} * INTERVAL '1 second'), updated_at = NOW() WHERE id = ${outbox.id}`;
  return { delivered: false, reason: errorLabel ?? "failed" };
}

async function markDelivered(outboxId: number): Promise<void> {
  const sql = getSql();
  await sql`UPDATE webhook_outbox SET status = 'delivered', delivered_at = NOW(), claim_token = NULL, claimed_at = NULL, last_error = NULL, updated_at = NOW() WHERE id = ${outboxId}`;
}

async function logAttempt(
  outbox: OutboxEventRow,
  url: string | null,
  code: number | null,
  success: boolean,
  attempt: number,
  errorLabel: string | null,
): Promise<void> {
  const sql = getSql();
  await sql`INSERT INTO webhook_logs (order_id, event, event_id, url, payload, response_code, response_body, success, attempt, error_label)
    VALUES (${outbox.order_id}, ${outbox.event}, ${outbox.event_id}, ${url ?? ""}, ${JSON.stringify(outbox.payload)}::jsonb, ${code}, NULL, ${success}, ${attempt}, ${errorLabel})`;
}
