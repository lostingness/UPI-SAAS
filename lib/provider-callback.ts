import { sha256Hex, timingSafeEqual } from "./crypto";
import { verifyPaytmChecksum } from "./verifiers/paytm-checksum";
import { ApiError } from "./errors";

export function parseCallback(provider: string, text: string) {
  if (!text || Buffer.byteLength(text) > 65536)
    throw new ApiError(400, "Invalid callback");
  if (provider === "phonepe") {
    let event;
    try {
      event = JSON.parse(text);
    } catch {
      throw new ApiError(400, "Invalid JSON");
    }
    if (
      !["checkout.order.completed", "checkout.order.failed"].includes(
        event?.event,
      )
    )
      throw new ApiError(400, "Unsupported event");
    return { order: event?.payload?.merchantOrderId as string, params: null };
  }
  if (provider !== "paytm") throw new ApiError(404, "Unsupported provider");
  const params = new URLSearchParams(text);
  if (new Set(params.keys()).size !== params.size)
    throw new ApiError(400, "Duplicate parameter");
  return { order: params.get("ORDERID") || "", params };
}
export function authenticCallback(
  callback: ReturnType<typeof parseCallback>,
  auth: string | null,
  creds: Record<string, string>,
) {
  const p = callback.params;
  if (!p)
    return !!(
      creds.webhook_username &&
      creds.webhook_password &&
      auth &&
      timingSafeEqual(
        sha256Hex(creds.webhook_username + ":" + creds.webhook_password),
        auth,
      )
    );
  const signature = p.get("CHECKSUMHASH");
  if (
    !signature ||
    !creds.mid ||
    !creds.merchant_key ||
    p.get("MID") !== creds.mid
  )
    return false;
  const values = [...p.keys()]
    .filter((k) => k !== "CHECKSUMHASH")
    .sort()
    .map((k) => (p.get(k) === "null" ? "" : p.get(k)));
  return verifyPaytmChecksum(values.join("|"), creds.merchant_key, signature);
}
