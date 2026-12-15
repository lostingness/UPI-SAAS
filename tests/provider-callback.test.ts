import { randomBytes, createHash } from "node:crypto";
import { expect, it } from "vitest";
import { authenticCallback, parseCallback } from "../lib/provider-callback";
import { generatePaytmChecksum } from "../lib/verifiers/paytm-checksum";

it("authenticates signed Paytm notifications and rejects field tampering", () => {
  const merchant_key = randomBytes(8).toString("hex");
  const mid = randomBytes(8).toString("hex");
  const creds = { merchant_key, mid };
  const params = new URLSearchParams({
    MID: mid,
    ORDERID: "CHECK1",
    STATUS: "PENDING",
  });
  params.set(
    "CHECKSUMHASH",
    generatePaytmChecksum([mid, "CHECK1", "PENDING"].join("|"), merchant_key),
  );
  const callback = () => parseCallback("paytm", params.toString());
  expect(authenticCallback(callback(), null, creds)).toBe(true);
  expect(authenticCallback(callback(), null, { ...creds, mid: "other" })).toBe(
    false,
  );
  params.set("ORDERID", "CHECK2");
  expect(authenticCallback(callback(), null, creds)).toBe(false);
  params.append("ORDERID", "CHECK1");
  expect(callback).toThrow();
});
it("checks the PhonePe authorization digest against this account only", () => {
  const webhook_password = randomBytes(20).toString("hex");
  const creds = { webhook_username: "test", webhook_password };
  const auth = createHash("sha256")
    .update("test:" + webhook_password)
    .digest("hex");
  const event = parseCallback(
    "phonepe",
    JSON.stringify({
      event: "checkout.order.failed",
      payload: { merchantOrderId: "CHECK1" },
    }),
  );
  expect(authenticCallback(event, auth, creds)).toBe(true);
  expect(
    authenticCallback(event, auth, { ...creds, webhook_username: "another" }),
  ).toBe(false);
  expect(authenticCallback(event, null, creds)).toBe(false);
  expect(authenticCallback(event, "invalid", creds)).toBe(false);
});
it("rejects malformed, oversized or unknown notifications", () => {
  for (const value of ["", "{", "{}", "a".repeat(65537)])
    expect(() => parseCallback("phonepe", value)).toThrow();
  expect(() => parseCallback("other", "abc")).toThrow();
});
