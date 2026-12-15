# UPI Gateway SaaS

A self-hosted merchant dashboard, checkout and API for UPI payments, built with Next.js App Router, TypeScript and PostgreSQL. The UI, server routes and cron handlers run on Vercel with Node.js 24. The repository contains the application and its tests. No PHP host, persistent filesystem or separate queue worker is required.

- [Migration inventory](docs/migration.md) lists the source features, database equivalents, operational differences and route surface.
- [PostgreSQL operations](db/README.md) covers schema isolation, the initial plan and upgrades.
- [License](LICENSE) and [attribution](NOTICE.md) apply to this independent port.

## Install locally

Use Node 24, npm and a dedicated PostgreSQL database. A pooled Neon connection is supported. The database role needs permission to create a schema on first install and to own its objects. Use separate databases for development, preview and production.

```sh
git clone https://github.com/lostingness/UPI-SAAS.git
cd UPI-SAAS
npm ci
cp .env.example .env.local
openssl rand -hex 32
```

Run the last command separately for each of the four secrets below. Set the values in the ignored `.env.local`. Never put credentials in a public environment variable or source file.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL URI. External servers must present a trusted TLS certificate. |
| `APP_URL` | Canonical origin, e.g. `http://127.0.0.1:3000` for local use. On Vercel production the project production URL takes priority. |
| `SESSION_SECRET` | Random session-signing key. Rotating it revokes existing logins. |
| `ENCRYPTION_KEY` | Separate 32-byte key in hex or base64. Back this up securely. Changing it without re-encrypting stored fields makes credentials and receipts unreadable. |
| `CRON_SECRET` | Bearer token for scheduled maintenance, sent by Vercel Cron. |
| `SETUP_TOKEN` | Private initial enrollment token. Required once for the first administrator. |
| `ALLOW_REGISTRATION` | `false` for invite-only. When enabled, new merchants require approval. |
| `RESEND_API_KEY` and `MAIL_FROM` | Optional Resend key and verified sender for reset links and subscription reminders. |

Other limits, QR defaults, timeouts and retention settings are documented in [the environment template](.env.example). Keep provider evidence timestamp checks enabled.

```sh
npm run migrate
npm run dev
```

Open `/setup` on the configured origin and enter the private installation token, your own email and a strong password. Setup is locked once the admin exists. Remove `SETUP_TOKEN` and restart or redeploy. There is no default login. The operator recovery command `npm run create-admin -- <email> "<name>"` reads `ADMIN_PASSWORD` from the process environment and should only be run against a trusted database with the intended admin email.

## Vercel

Import this repository with Next.js at the root, Node 24, `npm ci` and the standard `npm run build` command. Set the production variables above in the project dashboard before deploying. Use sensitive storage for production keys. Keep the initial enrollment token in a password manager until setup is complete.

A production build compiles the site and then applies outstanding SQL migrations in a locked transaction. Database errors fail the build. A preview deployment requires its own pre-migrated database. Local production mode uses `npm run migrate && npm run build && npm start`. Check `GET /api/health` for HTTP 200 and `database=ready`. Health probes the database and required keys independently of merchant and mail configuration.

## Enable payment collection

1. Sign in as admin, confirm the password and create or approve a merchant. Assign access under subscriptions, and configure plans, prices and platform billing details as needed.
2. Sign in as that merchant and add a payment account under `/accounts/new`. Use credentials issued to that merchant. Account secrets are encrypted on the server. No global merchant or payout identity is bundled.
3. Configure the inbound notification URL in the provider dashboard and set the merchant's own outbound HTTPS endpoint and approved redirect domains in Settings. Generate API credentials and keep them on the merchant server.
4. Before offering live checkout, test the specific account with the provider, verify the returned order and amount in the provider dashboard, and confirm the delivery log at the receiving application.

| Account | Inputs and behavior |
| --- | --- |
| Paytm PG | MID, merchant key, website name and production environment. Configure `/api/webhooks/inbound/paytm` on the public HTTPS origin. Signed status is required. |
| PhonePe PG v2 | Production client ID, client version and secret. Configure matching callback username and password for `/api/webhooks/inbound/phonepe`. |
| Paytm for Business | Account label, business name, UPI ID from the Business QR and matching MID. No merchant key or inbound callback setup required. The server checks the merchant and order via Paytm's unofficial QR status lookup. |
| Manual UPI | Merchant UPI ID and payee name. QR and UTR review only. A manual-only account cannot produce a provider-confirmed paid order. |

The Business QR lookup uses HTTPS and has no signed response guarantee. It may be unavailable or omit information for some accounts. The server requires matching MID, order ID, exact payable amount, INR, a transaction reference and a valid transaction time. Missing evidence leaves the order unconfirmed. For signed Paytm status checks, use Paytm PG. Previously configured accounts with a key stay on signed verification and never fall back to this lookup.

The sandbox API exercises pending, timeout, rejection, failure and expiry paths. It cannot issue a paid confirmation. A return URL, uploaded receipt, UTR, administrator request or inbound notification alone cannot settle an order. Authenticated callbacks cause an independent provider query. A separate subscription invoice can be reconciled by an administrator after independent bank evidence checks.

## Merchant API

See `/docs` for the request fields. For a real order, set the following shell variables on your server. Reuse the same client order ID, body and idempotency key when retrying. A conflicting request returns an error.

```sh
curl -fsS "$APP_URL/api/v1/orders" \
  -H "X-Api-Key: $API_KEY" -H "X-Api-Secret: $API_SECRET" \
  -H "Idempotency-Key: $CLIENT_ORDER_ID" -H 'Content-Type: application/json' \
  --data "{\"client_order_id\":\"$CLIENT_ORDER_ID\",\"amount\":\"100.00\"}"
```

Use the returned payment link. Read `GET /api/v1/orders/{orderNo}` and `GET /api/v1/accounts` with the same authentication headers. When unique QR amounts are active, display and reconcile the exact payable amount including the paise adjustment. Fulfill only once after confirming the expected live order and status server-side.

Outbound events carry `X-Event-Id`, `X-Event` and `X-Signature` (`t=<unix seconds>,v1=<hex>`). Compute HMAC-SHA256 over the timestamp, a dot and the exact raw request body using the matching merchant webhook secret. Check the timestamp within 300 seconds, compare signatures in constant time, and store the event ID atomically with any fulfillment. Return a 2xx after durable receipt. Delivery is at least once. Use different URLs and secrets for sandbox and live events.

## Operations and checks

`vercel.json` schedules daily recovery checks, delivery retries, payload archival, retention pruning and billing maintenance. Customer status requests, authenticated callbacks and initial outbox dispatch run independently. For faster unattended recovery use a scheduler that supports minute intervals for `/api/cron/orders-check-pending` and `/api/cron/webhooks-dispatch` and hourly calls for `/api/cron/billing`. Send `Authorization: Bearer <CRON_SECRET>` by HTTPS. Monitor failed events, pending orders, database capacity and reminder backlog.

```sh
npm run typecheck
npm test
npm run build
```

For HTTP integration testing, use an **empty disposable local database** and `127.0.0.1` for both database and application hosts. Enable registration, supply all four local secrets, run migrations, start the built server on the configured port, then run `DISPOSABLE_DB=yes npm run test:integration` in a second terminal. This creates local fixtures. Never point integration tests at production. The suite exercises role boundaries, callback rejection, replay handling, billing, QR orders, pages and route methods. It does not establish that real merchant credentials or external email delivery work.
