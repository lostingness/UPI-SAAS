import { json, handleError } from "@/lib/http";
import { requireMerchant } from "@/lib/auth";
export async function POST() {
  try {
    await requireMerchant();
    return json({ message: "Manual payment confirmation disabled" }, 422);
  } catch (e) {
    return handleError(e);
  }
}
