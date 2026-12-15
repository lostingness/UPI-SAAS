// An admin can request verification, never force a payment.
import { getSql } from "../db";
import { ApiError, isUniqueViolation } from "../errors";
import { recordOutboxEvent } from "../webhooks/outbox";
import { auditLog } from "../audit";
import type { OrderRow } from "./types";
import { payableAmountFor, isWithinLatePaymentGrace } from "./types";
import { gatewayConfig } from "../config/gateway";
import { releaseAllocation } from "./allocations";
import { notifyOrderEvent } from "../notifications";

/** G2 pure gate: which orders may an admin override to paid? */
export function adminOverrideAllowed(order: OrderRow, now = new Date()): string | null {
  if (order.environment !== "live") return "Only live orders can be overridden.";
  if (order.status === "paid") return "Order is already paid.";
  // Narrowed (G2): review, or expired inside the late-payment grace window.
  if (order.status === "review") return null;
  if (order.status === "expired") {
    return isWithinLatePaymentGrace(order, gatewayConfig.latePaymentGraceHours, now)
      ? null
      : "This order is past the late-payment grace window and can no longer be overridden.";
  }
  return "Only orders under review or expired within the late-payment grace window can be overridden.";
}

export async function adminOverridePaid(order: OrderRow, adminId: number, ip: string | null, amount: number, reference: string, reason: string): Promise<OrderRow> {
  const gate = adminOverrideAllowed(order);
  if (gate) throw new ApiError(422, gate);
  if (Number(amount).toFixed(2) !== payableAmountFor(order)) throw new ApiError(422, "Amount must equal the payable amount.");
  const ref = reference.toUpperCase();
  const sql = getSql();
  await auditLog(sql,adminId,"payment_evidence_review","order",Number(order.id),{reason,reference:ref},ip);
  const { checkOrder } = await import("./check");
  const verified = await checkOrder(order,true);
  if (verified.status !== "paid") throw new ApiError(409,"The provider has not confirmed this order.");
  return verified;
}
