import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { requireSession, requireAdminConfirmed } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { handleError } from "@/lib/http";
import { parseIdParam } from "../../../_saas-helpers";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireSession();
    if (user.role === "admin") await requireAdminConfirmed();
    const sql = getSql(),
      id = parseIdParam((await params).id);
    const [inv] =
      await sql`SELECT i.*,p.name AS plan FROM invoices i JOIN plans p ON p.id=i.plan_id
      WHERE i.id=${id} AND (i.merchant_user_id=${user.id} OR ${user.role === "admin"})`;
    if (!inv) throw new ApiError(404, "Invoice not found");
    const doc = await PDFDocument.create();
    const normal = await doc.embedFont(StandardFonts.Helvetica),
      bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([595, 842]);
    const text = (v: unknown, y: number, size = 12, strong = false, x = 52) => {
      const font = strong ? bold : normal;
      let value = String(v ?? "")
        .replace(/[^ -~]/g, " ")
        .trim();
      while (value && font.widthOfTextAtSize(value, size) > 545 - x)
        value = value.slice(0, -1);
      page.drawText(value, { x, y, size, font, color: rgb(0.06, 0.13, 0.23) });
    };
    const money = (v: unknown) => "INR " + (Number(v) / 100).toFixed(2);
    text("UPI Gateway", 773, 15, true);
    text("SUBSCRIPTION INVOICE", 774, 11, true, 389);
    text(inv.number || "#" + id, 719, 25, true);
    text(inv.status.toUpperCase(), 722, 11, true, 430);
    const date = (v: string) => (v ? new Date(v).toUTCString() : "-");
    text("Issued   " + date(inv.issued_at), 686);
    text("Due       " + date(inv.due_at), 664);
    const seller = inv.seller_snapshot,
      buyer = inv.buyer_snapshot;
    text("FROM", 618, 10, true);
    text(seller.legal_name, 596, 14, true);
    text(seller.legal_address, 575);
    text(
      [seller.gstin, seller.contact_email, seller.contact_phone]
        .filter(Boolean)
        .join("  /  "),
      554,
      10,
    );
    text("BILL TO", 509, 10, true);
    text(buyer.business_name || buyer.name, 487, 14, true);
    text(buyer.email, 466);
    text(inv.plan + " / " + inv.billing_interval, 402, 16, true);
    const values = [
      ["Subtotal", inv.subtotal_minor],
      ...Object.entries(inv.tax_breakdown ?? {})
        .filter(([, v]) => Number(v) > 0)
        .slice(0, 3),
    ];
    values.forEach(([key, v], i) => {
      text(key, 365 - i * 26);
      text(money(v), 365 - i * 26, 12, false, 416);
    });
    page.drawRectangle({
      x: 40,
      y: 216,
      width: 515,
      height: 44,
      color: rgb(0.9, 0.95, 0.99),
    });
    text("Total including tax", 232, 14, true);
    text(money(inv.total_minor), 232, 14, true, 416);
    if (inv.manual_upi_payee)
      text("UPI   " + (inv.manual_upi_payee.upi_id ?? ""), 170);
    text("Payment status as of " + new Date().toUTCString(), 80, 10);
    return new Response(new Uint8Array(await doc.save()), {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="invoice-${id}.pdf"`,
      },
    });
  } catch (e) {
    return handleError(e);
  }
}
