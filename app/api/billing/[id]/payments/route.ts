import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { parseBody } from "@/lib/validate";
import { receiptFile } from "@/lib/receipts";
import { transaction, getSql } from "@/lib/db";
import { submitBillingPayment } from "@/lib/saas";
import { ok, handleError, readJson } from "@/lib/http";
import { parseIdParam } from "../../../_saas-helpers";
export const dynamic = "force-dynamic";

const schema = z
  .object({
    reference: z
      .string()
      .trim()
      .min(6)
      .max(80)
      .regex(
        /^[A-Za-z0-9-]+$/,
        "Reference must be letters, numbers and hyphens",
      ),
    reported_paid_at: z.string().trim().min(1).max(64).optional(),
    reportedPaidAt: z.string().trim().min(1).max(64).optional(),
  })
  .refine((d) => d.reported_paid_at != null || d.reportedPaidAt != null, {
    message: "reported_paid_at is required",
    path: ["reported_paid_at"],
  })
  .transform((d) => ({
    reference: d.reference,
    reported_paid_at: (d.reported_paid_at ?? d.reportedPaidAt) as string,
  }));

// POST /api/billing/[id]/payments {reference, reported_paid_at} — the
// merchant reports a manual payment. This only creates a
// pending_verification submission; the invoice is NOT paid and the
// subscription does NOT activate until an admin approves it against bank
// evidence (or a provider-verified gateway settlement lands).
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireMerchant();
    const { id } = await params;
    const raw = await readJson(req);
    const data = parseBody(schema, raw);
    const receipt = receiptFile((raw as { receipt?: unknown }).receipt);
    return await transaction(async () => {
      const sql = getSql();
      const payment = await submitBillingPayment(
        sql,
        user.id,
        parseIdParam(id),
        data.reference,
        data.reported_paid_at,
      );
      if (receipt) {
        await sql`INSERT INTO billing_receipts(payment_id,content_type,ciphertext) VALUES(${payment.id},${receipt.type},${receipt.encrypted})`;
        await sql`UPDATE billing_payments SET receipt_path='encrypted' WHERE id=${payment.id}`;
      }
      return ok({ payment }, 201);
    });
  } catch (e) {
    return handleError(e);
  }
}
