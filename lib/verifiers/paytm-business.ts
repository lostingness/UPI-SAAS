import { gatewayConfig } from "../config/gateway";
import { generatePaytmChecksum, verifyPaytmChecksum } from "./paytm-checksum";
import { VerificationResult, amountMatches, extractRawTimestamp, expectedAmount, scrubProviderResponse, type OrderLike, type VerificationResult as VR } from "./verification-result";

export interface AccountLike { id: number; credentials: Record<string, string>; environment: string | null; }
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export async function checkPaytmBusiness(order: OrderLike, account: AccountLike | null, fetchFn: FetchFn = fetch): Promise<VR> {
  if (!account) return VerificationResult.pending({ error: "A matching payment account is required.", code: "missing_account" });
  if (!gatewayConfig.enablePaytmBusiness) {
    return VerificationResult.pending({ error: "Paytm Business verification is disabled by platform policy", code: "disabled" });
  }
  const mid = account.credentials.mid;
  if (!mid) return VerificationResult.pending({ error: "Paytm MID not configured", code: "missing_mid" });
  // Preferred path (2026-12-14): when the merchant key is configured, use
  if (!account.credentials.merchant_key) return VerificationResult.pending({code:"missing_key",error:"Signed status required"});
  return checkPaytmBusinessSigned(order,account,fetchFn);
}
async function checkPaytmBusinessSigned(order: OrderLike, account: AccountLike, fetchFn: FetchFn): Promise<VR> {
  const mid = account.credentials.mid;
  const key = account.credentials.merchant_key;
  const base = gatewayConfig.paytmPgProductionUrl.replace(/\/+$/, "");
  const bodyJson = JSON.stringify({ mid, orderId: order.order_no });
  const payload = `{"body":${bodyJson},"head":{"signature":${JSON.stringify(generatePaytmChecksum(bodyJson, key))}}}`;
  let resp: Record<string, unknown>;
  let rawText: string;
  try {
    const res = await fetchFn(`${base}/v3/order/status`, {
      method: "POST", redirect: "error",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: payload,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw Error("Status unavailable");
    rawText = await res.text();
    resp = JSON.parse(rawText) as Record<string, unknown>;
  } catch (e) {
    const msg = String((e as Error)?.message ?? "").toLowerCase();
    const code = msg.includes("timed out") || msg.includes("timeout") ? "timeout" : "verification_error";
    return VerificationResult.pending({ error: "Paytm status check failed.", code });
  }
  const body = (resp.body ?? {}) as Record<string, unknown>;
  const head = (resp.head ?? {}) as Record<string, unknown>;
  const respSignature = typeof head.signature === "string" ? head.signature : null;
  let signatureVerified = false;
  if (!respSignature || (body.mid != null && body.mid !== account.credentials.mid))
    return VerificationResult.pending({error:"Missing signature or incorrect MID",code:"bad_signature"});
  if (respSignature) {
    // Signature covers the exact body JSON Paytm transmitted; fall back to
    // the re-serialized body (same approach as the PG verifier).
    const rawBody = extractBodyJson(rawText);
    const candidates = [rawBody, JSON.stringify(body)].filter((s): s is string => { try { return !!s && JSON.stringify(JSON.parse(s))===JSON.stringify(body); } catch { return false; } });
    if (!candidates.some((p) => verifyPaytmChecksum(p, key, respSignature))) {
      return VerificationResult.pending({ error: "Paytm response signature verification failed", code: "bad_signature" });
    }
    signatureVerified = true;
  }
  if ((body.resultInfo as Record<string, unknown> | undefined)?.resultStatus !== "TXN_SUCCESS") {
    return VerificationResult.pending(sanitize(body));
  }
  if (body.orderId !== order.order_no) return VerificationResult.pending({ error: "Order ID mismatch", code: "order_id_mismatch" });
  const amt = body.txnAmount;
  if ((typeof amt !== "string" && typeof amt !== "number") || !/^\d+(?:\.\d{1,2})?$/.test(String(amt)) || !amountMatches(amt, expectedAmount(order))) {
    return VerificationResult.pending({ error: "Amount mismatch", code: "amount_mismatch" });
  }
  if ((body.currency ?? "INR") !== "INR") return VerificationResult.pending({ error: "Currency mismatch", code: "currency_mismatch" });
  if (!String(body.bankTxnId ?? "").trim() && !String(body.txnId ?? "").trim()) {
    return VerificationResult.pending({ error: "Missing transaction reference", code: "missing_reference" });
  }
  const occurredAt = extractRawTimestamp("paytm_business", body);
  if (!occurredAt && gatewayConfig.evidenceRequireTimestamp) {
    return VerificationResult.pending({ error: "Missing or invalid provider transaction timestamp", code: "invalid_timestamp" });
  }
  return VerificationResult.fromPaytmBusiness(order, amt as string, (body.bankTxnId as string) ?? null, (body.txnId as string) ?? null,
    sanitize({ ...body, _signatureVerified: signatureVerified }), (body.currency as string) ?? "INR", occurredAt, account.id, account.environment);
}

/** Exact raw JSON substring of the top-level "body" value (see paytm-pg.ts). */
function extractBodyJson(text: string): string | null {
  const keyMatch = /"body"\s*:/.exec(text);
  if (!keyMatch) return null;
  let i = keyMatch.index + keyMatch[0].length;
  while (i < text.length && /\s/.test(text[i])) i++;
  if (text[i] !== "{") return null;
  const start = i;
  let depth = 0, inString = false, escaped = false;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

function sanitize(data: Record<string, unknown>): Record<string, unknown> {
  // G12: full scrub (MID, keys, secrets, tokens, checksums) — the old code
  // only stripped MID. Central scrubbing in VerificationResult also applies.
  return scrubProviderResponse(data);
}
