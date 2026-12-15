// MOCKED (injected fetch, no DB, no real network).
// Paytm Business + Paytm PG + PhonePe PG: paid only on all bindings; every
// failure mode is pending, never a throw. UPI intent: manual accounts omit `tr`.
import { describe, it, expect } from "vitest";
import { checkPaytmBusiness } from "../lib/verifiers/paytm-business";
import { checkPaytmPg, extractRawBodyJson } from "../lib/verifiers/paytm-pg";
import { generatePaytmChecksum } from "../lib/verifiers/paytm-checksum";
import { parseProviderTimestamp } from "../lib/verifiers/verification-result";
import { paymentEnvironmentFor } from "../lib/orders/create";
import { checkPhonePePg } from "../lib/verifiers/phonepe-pg";
import { upiIntentUrl } from "../lib/orders/intent";
import type { OrderLike } from "../lib/verifiers/verification-result";

const order: OrderLike = {
  id: 1, order_no: "ORDABCDEFGHIJKLMN", amount: "100.00", payment_account_id: 3,
  original_expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  created_at: new Date(Date.now() - 60 * 1000).toISOString(),
};
const account = { id: 3, credentials: { mid: "MID123", merchant_key: "1234567890123456", environment: "sandbox", client_id: "CID", client_secret: "CSEC", client_version: "1" }, environment: "live" };
const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("Paytm Business verifier", () => {
  const unsignedAccount = { ...account, credentials: { mid: "MID123" } };
  it("rejects a Business QR response that omits the merchant ID", async () => {
    const r = await checkPaytmBusiness(order, unsignedAccount, async () => jsonRes({
      STATUS: "TXN_SUCCESS", ORDERID: order.order_no, TXNAMOUNT: "100.00", CURRENCY: "INR",
      BANKTXNID: "123456789012", TXNID: "T1", TXNDATE: "2026-11-11 12:00:00",
    }));
    expect(r.paid).toBe(false); expect(r.code).toBe("mid_mismatch");
  });
  it("pending on amount mismatch", async () => {
    const r = await checkPaytmBusiness(order, unsignedAccount, async () => jsonRes({
      STATUS: "TXN_SUCCESS", MID: unsignedAccount.credentials.mid, ORDERID: order.order_no, TXNAMOUNT: "99.00", CURRENCY: "INR", BANKTXNID: "1", TXNDATE: "2026-11-11 12:00:00",
    }));
    expect(r.paid).toBe(false); expect(r.code).toBe("amount_mismatch");
  });
  it("checks QR orders by MID and payment reference without a PG key", async () => {
    let requested = "";
    let init: RequestInit | undefined;
    const result = await checkPaytmBusiness(order, unsignedAccount, async (url, options) => {
      requested = url;
      init = options;
      return jsonRes({ STATUS: "PENDING", MID: unsignedAccount.credentials.mid });
    });
    const url = new URL(requested);
    expect(url.origin + url.pathname).toBe("https://securegw.paytm.in/merchant-status/getTxnStatus");
    expect(JSON.parse(url.searchParams.get("JsonData")!)).toEqual({ MID: unsignedAccount.credentials.mid, ORDERID: order.order_no });
    expect(init).toMatchObject({ method: "GET", redirect: "error", cache: "no-store" });
    expect(result.paid).toBe(false);
    expect(JSON.stringify(result.raw)).not.toContain(unsignedAccount.credentials.mid);
  });
  it.each([
    [{ MID: "OTHER" }, "mid_mismatch"],
    [{ ORDERID: "OTHER" }, "order_id_mismatch"],
    [{ CURRENCY: "USD" }, "currency_mismatch"],
    [{ TXNAMOUNT: "100.00" }, "amount_mismatch"],
    [{ TXNID: "" }, "missing_reference"],
    [{ TXNDATE: "bad" }, "invalid_timestamp"],
  ] as const)("rejects invalid Business QR evidence %j", async (bad, code) => {
    const result = await checkPaytmBusiness({ ...order, payable_amount: "100.01" }, unsignedAccount,
      async () => jsonRes({ STATUS: "TXN_SUCCESS", MID: unsignedAccount.credentials.mid, ORDERID: order.order_no,
        CURRENCY: "INR", TXNAMOUNT: "100.01", TXNID: "TEST", TXNDATE: new Date().toISOString(), ...bad }));
    expect(result.paid).toBe(false);
    expect(result.code).toBe(code);
  });
  it("does not downgrade an existing signed account on API errors", async () => {
    const methods: string[] = [];
    const result = await checkPaytmBusiness(order, account, async (_, options) => {
      methods.push(options!.method!);
      return jsonRes({}, 503);
    });
    expect(result.paid).toBe(false);
    expect(methods).toEqual(["POST"]);
  });
  it("pending (not throw) on transport error", async () => {
    const r = await checkPaytmBusiness(order, unsignedAccount, async () => { throw new Error("fetch failed"); });
    expect(r.paid).toBe(false);
  });
  it("signed status API: paid on TXN_SUCCESS with valid response signature", async () => {
    const body = {
      resultInfo: { resultStatus: "TXN_SUCCESS" }, orderId: order.order_no,
      txnAmount: "100.00", currency: "INR", bankTxnId: "123456789012", txnId: "T9",
      txnDate: "2026-11-11 12:00:00",
    };
    const sig = generatePaytmChecksum(JSON.stringify(body), account.credentials.merchant_key);
    const r = await checkPaytmBusiness(order, account, async (url, init) => {
      expect(String(url)).toContain("/v3/order/status");
      expect((init as RequestInit).method).toBe("POST");
      return jsonRes({ body, head: { signature: sig } });
    });
    expect(r.paid).toBe(true); expect(r.provider).toBe("paytm_business"); expect(r.utr).toBe("123456789012");
  });
  it("signed status API: bad response signature stays pending", async () => {
    const body = {
      resultInfo: { resultStatus: "TXN_SUCCESS" }, orderId: order.order_no,
      txnAmount: "100.00", currency: "INR", bankTxnId: "123456789012", txnDate: "2026-11-11 12:00:00",
    };
    const r = await checkPaytmBusiness(order, account, async () => jsonRes({ body, head: { signature: "bogus" } }));
    expect(r.paid).toBe(false); expect(r.code).toBe("bad_signature");
  });
  it("pending when MID missing", async () => {
    const r = await checkPaytmBusiness(order, { ...account, credentials: {} }, async () => jsonRes({}));
    expect(r.paid).toBe(false); expect(r.code).toBe("missing_mid");
  });
});

describe("Paytm PG verifier", () => {
  it("pending on non-TXN_SUCCESS", async () => {
    const r = await checkPaytmPg(order, account, async () => jsonRes({ body: { resultInfo: { resultStatus: "TXN_FAILURE" } } }));
    expect(r.paid).toBe(false);
  });
});

describe("PhonePe PG verifier", () => {
  it("pending on non-COMPLETED state", async () => {
    const r = await checkPhonePePg(order, account, async (url) => {
      if (String(url).includes("oauth/token")) return jsonRes({ access_token: "tok", expires_at: Math.floor(Date.now() / 1000) + 3600 });
      return jsonRes({ state: "PENDING", merchantOrderId: order.order_no, amount: 10000 });
    });
    expect(r.paid).toBe(false);
  });
  it("paid on COMPLETED + exact paise + UTR", async () => {
    const r = await checkPhonePePg(order, account, async (url) => {
      if (String(url).includes("oauth/token")) return jsonRes({ access_token: "tok", expires_at: Math.floor(Date.now() / 1000) + 3600 });
      return jsonRes({
        state: "COMPLETED", merchantOrderId: order.order_no, amount: 10000, currency: "INR",
        paymentDetails: [{ state: "COMPLETED", rail: { utr: "123456789012" }, transactionId: "PP1", completedAt: new Date().toISOString() }],
      });
    });
    expect(r.paid).toBe(true); expect(r.utr).toBe("123456789012");
  });
});

describe("UPI intent", () => {
  it("manual accounts omit tr; non-manual include tr", () => {
    const manual = upiIntentUrl({ order_no: "ORD1", amount: "50.00", note: null }, { provider: "manual", upi_id: "shop@invalid", payee_name: "Shop" });
    expect(manual).not.toContain("tr=");
    expect(manual).toContain("pa=shop%40invalid");
    const pb = upiIntentUrl({ order_no: "ORD1", amount: "50.00", note: null }, { provider: "paytm_business", upi_id: "shop@invalid", payee_name: "Shop" });
    expect(pb).toContain("tr=ORD1");
  });
});

describe("Paytm PG paid path + environment mapping (2026-12-14 fix)", () => {
  const istNow = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
  it("paid on TXN_SUCCESS signed over the exact raw body JSON (spacing preserved)", async () => {
    // Paytm signs the body string it transmitted — with its own spacing.
    // Re-serializing the parsed body changes the bytes, so verification
    // must run over the raw substring or genuine successes stay pending.
    const rawBody = `{ "resultInfo": { "resultStatus": "TXN_SUCCESS" }, "orderId": "${order.order_no}", "txnAmount": "100.00", "currency": "INR", "bankTxnId": "123456789012", "txnId": "T1", "txnDate": "${istNow()}" }`;
    const signature = generatePaytmChecksum(rawBody, account.credentials.merchant_key);
    const text = `{"head":{"signature":${JSON.stringify(signature)}},"body":${rawBody}}`;
    const prodAccount = { ...account, credentials: { ...account.credentials, environment: "production" }, environment: "live" };
    const r = await checkPaytmPg(order, prodAccount, async () => new Response(text, { status: 200, headers: { "Content-Type": "application/json" } }));
    expect(r.paid).toBe(true);
    expect(r.utr).toBe("123456789012");
    expect((r.raw as Record<string, unknown>)._signatureVerified).toBe(true);
  });
  it("pending bad_signature when signature matches neither raw nor re-serialized body", async () => {
    const rawBody = `{"resultInfo":{"resultStatus":"TXN_SUCCESS"},"orderId":"${order.order_no}","txnAmount":"100.00","currency":"INR","bankTxnId":"1","txnDate":"${istNow()}"}`;
    const signature = generatePaytmChecksum("tampered", account.credentials.merchant_key);
    const text = `{"head":{"signature":${JSON.stringify(signature)}},"body":${rawBody}}`;
    const r = await checkPaytmPg(order, account, async () => new Response(text, { status: 200, headers: { "Content-Type": "application/json" } }));
    expect(r.paid).toBe(false);
    expect(r.code).toBe("bad_signature");
  });
  it("extractRawBodyJson returns the exact body substring", () => {
    expect(extractRawBodyJson('{"head":{},"body":{ "a": "x}y" }}')).toBe('{ "a": "x}y" }');
    expect(extractRawBodyJson('{"head":{}}')).toBeNull();
  });
  it("paymentEnvironmentFor maps production→live (Laravel paymentEnvironment parity)", () => {
    expect(paymentEnvironmentFor("paytm_pg", "production")).toBe("live");
    expect(paymentEnvironmentFor("paytm_pg", "sandbox")).toBe("sandbox");
    expect(paymentEnvironmentFor("phonepe_pg", "production")).toBe("live");
    expect(paymentEnvironmentFor("paytm_pg", undefined)).toBeNull();
    expect(paymentEnvironmentFor("paytm_pg", "live")).toBeNull();
    expect(paymentEnvironmentFor("paytm_business", undefined)).toBe("live");
    expect(paymentEnvironmentFor("manual", undefined)).toBe("live");
  });
  it("parseProviderTimestamp accepts d-m-Y TXNDATE (Carbon fallback parity)", () => {
    const d = parseProviderTimestamp("14-12-2026 20:50:00");
    expect(d?.toISOString()).toBe("2026-12-14T15:20:00.000Z");
  });
});
