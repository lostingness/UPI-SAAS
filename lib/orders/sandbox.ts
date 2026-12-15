import { getSql } from "../db";
import { ApiError } from "../errors";
import { recordOutboxEvent } from "../webhooks/outbox";
import type { OrderRow } from "./types";
export async function simulateSandbox(order: OrderRow, outcome: string): Promise<{ order: OrderRow; httpStatus: number }> {
  if (order.environment !== "sandbox") throw new ApiError(422, "Only sandbox orders can be simulated.");
  if (order.sandbox_simulated_at) throw new ApiError(422, "This sandbox order has already been simulated.");
  if (outcome === "invalid_reference") throw new ApiError(422, "The simulated transaction reference is invalid.");
  const sql = getSql();
  const providerResponse = { simulated: true, environment: "sandbox", outcome };
  let updated: OrderRow[];
  if (outcome === "success") throw new ApiError(422,"Simulated payment confirmations are disabled.");
  if (outcome === "failed") {
    updated = (await sql`UPDATE orders SET status = 'failed', provider_response = ${JSON.stringify(providerResponse)}::jsonb,
      sandbox_simulated_at = NOW(), updated_at = NOW() WHERE id = ${order.id} AND sandbox_simulated_at IS NULL RETURNING *`) as OrderRow[];
  } else if (outcome === "expired") {
    updated = (await sql`UPDATE orders SET status = 'expired', provider_response = ${JSON.stringify(providerResponse)}::jsonb,
      sandbox_simulated_at = NOW(), updated_at = NOW() WHERE id = ${order.id} AND sandbox_simulated_at IS NULL RETURNING *`) as OrderRow[];
  } else {
    // timeout / pending: no state change except the simulation marker + provider response.
    updated = (await sql`UPDATE orders SET provider_response = ${JSON.stringify(providerResponse)}::jsonb,
      sandbox_simulated_at = NOW(), updated_at = NOW() WHERE id = ${order.id} AND sandbox_simulated_at IS NULL RETURNING *`) as OrderRow[];
  }
  const row = updated[0];
  if (!row) throw new ApiError(422, "This sandbox order has already been simulated.");
  const event = outcome === "failed" ? "order.failed" : outcome === "expired" ? "order.expired" : outcome === "timeout" ? "order.timeout" : "order.pending";
  await recordOutboxEvent(sql, row, event);
  return { order: row, httpStatus: outcome === "timeout" ? 504 : 200 };
}
