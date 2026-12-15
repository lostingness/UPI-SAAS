import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
const base = process.env.APP_URL;
for (const url of [base, process.env.DATABASE_URL])
  assert.equal(new URL(url).hostname, "127.0.0.1");
assert.equal(process.env.DISPOSABLE_DB, "yes");
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
await db.query("SET search_path TO upi_saas");
assert.equal((await db.query("SELECT 1 FROM users LIMIT 1")).rows.length, 0);
let calls = 0;
async function send(path, body, headers = {}, expected = 200, method) {
  const res = await fetch(base + path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    redirect: "manual",
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  calls++;
  const binary = res.headers.get("content-type")?.match(/pdf|octet-stream/);
  const r = binary
    ? Buffer.from(await res.arrayBuffer())
    : await res.json().catch(() => ({}));
  if (expected && ![expected].flat().includes(res.status))
    throw Error(
      path +
        " expected " +
        expected +
        " received " +
        res.status +
        " " +
        r.message,
    );
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  return {
    data: r.data ?? r,
    code: res.status,
    headers: cookie ? { cookie } : {},
  };
}
const password = randomBytes(16).toString("hex");
const profile = (email) => ({
  email,
  password,
  name: "Integration",
  password_confirmation: password,
});
const admin = profile("operator@example.invalid"),
  merchant = profile("merchant@example.invalid");
const auth = async ({ email }) =>
  (await send("/api/auth/login", { email, password })).headers;
try {
  await send("/api/health");
  await send("/api/setup", admin, {}, 403);
  const setup = () =>
    send(
      "/api/setup",
      { ...admin, setup_token: process.env.SETUP_TOKEN },
      {},
      [201, 409],
    );
  assert.deepEqual(
    (await Promise.all([setup(), setup()])).map((r) => r.code).sort(),
    [201, 409],
  );
  const a = await auth(admin);
  await send("/api/admin/merchants", undefined, a, 401);
  Object.assign(
    a,
    (await send("/api/auth/confirm-password", { password }, a)).headers,
  );
  await send("/api/admin/merchants", undefined, a);
  const { data: created } = await send(
    "/api/admin/merchants",
    merchant,
    a,
    201,
  );
  const m = await auth(merchant);
  await send("/api/admin/merchants", undefined, m, 403);
  await send(
    "/api/admin/merchants/" + created.id + "/access",
    { subscription_ends_at: null, reason: "Testing access" },
    a,
  );
  const sign = await send(
    "/api/auth/register",
    profile("pending@example.invalid"),
    {},
    201,
  );
  await send("/api/orders", { amount: "150.00" }, sign.headers, 403);
  await send(
    "/api/admin/merchants/" + sign.data.user.id + "/approval",
    { decision: "approved" },
    a,
  );
  await send(
    "/api/settings/profile",
    { name: "Blocked" },
    { ...m, Origin: "https://example.invalid" },
    403,
  );
  const acct = {
    provider: "manual",
    label: "Local review",
    upi_id: "fixture@invalid",
    payee_name: "Integration",
  };
  await send("/api/accounts", acct, a, 201);
  const business = { ...acct, provider: "paytm_business", label: "Business QR", mid: "TESTMID" };
  await send("/api/accounts", { ...business, mid: null }, a, 422);
  await send("/api/accounts", { ...business, upi_id: null }, a, 422);
  await send("/api/accounts", { ...business, provider: "paytm_pg", environment: "production" }, a, 422);
  const { data: added } = await send("/api/accounts", business, a, 201);
  assert.equal(added.provider, "paytm_business");
  assert.equal(added.credentials, undefined);
  assert.equal(added.mid, undefined);
  const stored = (await db.query("SELECT credentials FROM payment_accounts WHERE id = $1", [added.id])).rows[0];
  assert(stored.credentials.startsWith("v1:") && !stored.credentials.includes(business.mid));
  const { data: account } = await send("/api/accounts", acct, m, 201);
  await send(
    "/api/accounts/" + account.id,
    undefined,
    sign.headers,
    404,
    "DELETE",
  );
  const { data: creds } = await send("/api/settings/regenerate-keys", {}, m);
  const key = {
    "X-Api-Key": creds.api_key,
    "X-Api-Secret": creds.api_secret,
    "Idempotency-Key": "check-replay",
  };
  await send("/api/v1/accounts", undefined, key);
  const request = { amount: "50.01", client_order_id: "fixture-order" };
  const original = await send("/api/v1/orders", request, key, 201);
  const order = original.data.order_id;
  assert(order && original.data.payment_url?.includes("?k="));
  const replay = await send("/api/v1/orders", request, key, [200, 201]);
  assert.equal(replay.data.order_id, order);
  await send(
    "/api/v1/orders",
    { ...request, amount: "60.00" },
    key,
    [409, 422],
  );
  await send("/api/v1/orders/" + order, undefined, key);
  await send("/api/orders/" + order, undefined, sign.headers, 404);
  await send("/api/orders/" + order + "/mark-paid", {}, m, 422);
  await send(
    "/api/webhooks/inbound/phonepe",
    { event: "checkout.order.completed", payload: { merchantOrderId: order } },
    {},
    401,
  );
  await send("/api/webhooks/inbound/paytm", {}, {}, 400);
  const { data: sb } = await send(
    "/api/settings/sandbox/regenerate-keys",
    {},
    m,
  );
  const sk = {
    "X-Api-Key": sb.sandbox_api_key,
    "X-Api-Secret": sb.sandbox_api_secret,
  };
  const sandbox = await send(
    "/api/v1/orders",
    { ...request, client_order_id: "negative-test" },
    sk,
    201,
  );
  const sim = "/api/sandbox/pay/" + sandbox.data.order_id + "/simulate";
  await send(sim, { outcome: "success" }, m, 422);
  await send(sim, { outcome: "failed" }, m, 200);
  await send(
    "/api/admin/billing/settings",
    {
      legal_name: "Integration test",
      legal_address: "Local",
      payment_instructions: "Test only",
      tax_mode: "none",
    },
    a,
  );
  await send(
    "/api/admin/plans",
    {
      slug: "monthly",
      name: "Test plan",
      monthly_amount_minor: 15000,
      yearly_amount_minor: 120000,
    },
    a,
    201,
  );
  const price = Number(
    (
      await db.query(
        "SELECT id FROM plan_prices WHERE amount_minor=15000 AND is_current",
      )
    ).rows[0].id,
  );
  const { data: bill } = await send(
    "/api/billing/invoices",
    { plan_price_id: price },
    m,
    201,
  );
  const path = "/api/billing/" + bill.invoice.id;
  const pdf = await send(path + "/pdf", undefined, m);
  assert.equal(pdf.data.subarray(0, 5).toString(), "%PDF-");
  await send(path + "/pdf", undefined, sign.headers, 404);
  const receipt = "data:application/pdf;base64," + pdf.data.toString("base64");
  const { data: submission } = await send(
    path + "/payments",
    {
      receipt,
      reference: "LOCAL-REVIEW",
      reported_paid_at: new Date().toISOString(),
    },
    m,
    201,
  );
  const receiptPath =
    "/api/billing/payments/" + submission.payment.id + "/receipt";
  assert((await send(receiptPath, undefined, a)).data.equals(pdf.data));
  await send(receiptPath, undefined, sign.headers, 404);
  await send(
    "/api/billing/payments/" + submission.payment.id + "/cancel",
    {},
    m,
  );
  await send(
    "/api/contact",
    {
      name: "Test",
      subject: "Local",
      message: "Stored locally",
      email: merchant.email,
    },
    {},
    201,
  );
  for (const { path } of JSON.parse(readFileSync("vercel.json", "utf8")).crons)
    await send(path, undefined, {
      Authorization: "Bearer " + process.env.CRON_SECRET,
    });
  for (const path of [
    "dashboard/stats",
    "settings",
    "accounts",
    "orders",
    "billing",
    "subscription",
    "notifications",
    "admin/merchants",
    "admin/plans",
    "admin/subscriptions",
    "admin/billing",
    "admin/orders",
    "admin/accounts",
    "admin/webhooks",
    "admin/system-health",
    "admin/audit-logs",
    "admin/contact-messages",
    "admin/transaction-debugger",
  ])
    await send("/api/" + path, undefined, path.startsWith("admin/") ? a : m);
  console.log("Authenticated and validation scenarios passed", calls);
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int AS c FROM orders WHERE status='paid'",
      )
    ).rows[0].c,
    0,
  );

  let checked = 0;
  const failures = [];
  for (const file of globSync("app/api/**/route.ts")) {
    const path = file
      .slice(3, -9)
      .replaceAll("[orderNo]", order)
      .replaceAll("[provider]", "phonepe")
      .replaceAll("[eventId]", crypto.randomUUID())
      .replace(/\[[^\]]+\]/g, "1");
    for (const [, method] of readFileSync(file, "utf8").matchAll(
      /export (?:async )?function (GET|POST|PUT|PATCH|DELETE)\(/g,
    )) {
      const r = await send(
        path,
        method === "GET" ? undefined : {},
        {},
        null,
        method,
      );
      if (r.code >= 500 || r.code === 405)
        failures.push(method + " " + path + " " + r.code);
      checked++;
    }
  }
  console.log("Anonymous route checks", checked, "total HTTP requests", calls);
  for (const [folder, headers] of [
    ["admin", a],
    ["merchant", m],
  ]) {
    const paths = globSync("app/**/page.tsx")
      .map((f) => f.slice(3, -9) || "/")
      .filter((p) => p.startsWith("/admin") === (folder === "admin"));
    for (let path of paths) {
      path = path
        .replace("[...view]", "dashboard")
        .replace("[merchantId]", created.id)
        .replace(
          "[id]",
          path.includes("merchants/")
            ? created.id
            : path.includes("accounts/")
              ? account.id
              : path.includes("plans/")
                ? "2"
                : bill.invoice.id,
        )
        .replace("[token]", "invalid")
        .replace(
          "[orderNo]",
          path.startsWith("/sandbox") ? sandbox.data.order_id : order,
        );
      if (path.startsWith("/pay/"))
        path +=
          "?k=" + new URL(original.data.payment_url).searchParams.get("k");
      const response = await fetch(base + path, {
        headers,
        redirect: "manual",
      });
      const html = await response.text();
      if (
        response.status >= 400 ||
        html.includes('id="__next_error__"') ||
        (html.includes('data-dgst="') && !html.includes("NEXT_REDIRECT"))
      )
        failures.push("Page " + path.split("?")[0] + " " + response.status);
    }
    console.log(folder, "page checks", paths.length);
  }
  assert.deepEqual(failures, []);
} finally {
  await db.end();
}
