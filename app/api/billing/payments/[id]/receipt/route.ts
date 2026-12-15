import { requireSession, requireAdminConfirmed } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { decryptText } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { handleError } from "@/lib/http";
import { parseIdParam } from "../../../../_saas-helpers";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireSession();
    if (user.role === "admin") await requireAdminConfirmed();
    const sql = getSql(),
      id = parseIdParam((await params).id);
    const [r] =
      await sql`SELECT r.* FROM billing_receipts r JOIN billing_payments p ON p.id=r.payment_id
      WHERE p.id=${id} AND (p.merchant_user_id=${user.id} OR ${user.role === "admin"})`;
    if (!r) throw new ApiError(404, "Receipt not found");
    const ext =
      r.content_type === "application/pdf"
        ? "pdf"
        : r.content_type === "image/png"
          ? "png"
          : "jpg";
    return new Response(
      new Uint8Array(Buffer.from(decryptText(r.ciphertext)!, "base64")),
      {
        headers: {
          "Content-Type": "application/octet-stream",
          "Cache-Control": "private, no-store",
          "Content-Security-Policy": "sandbox",
          "Content-Disposition": `attachment; filename="receipt-${id}.${ext}"`,
        },
      },
    );
  } catch (e) {
    return handleError(e);
  }
}
