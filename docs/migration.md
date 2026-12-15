# Migration inventory

Source revision `65a9c9b1214d9ad1a93c4eedbf5b8e5051536426`. This port extends the Next.js code already present in the independent destination repository. The PHP framework, vendor tree, filesystem installer and credentials are excluded from the runtime. See [NOTICE](../NOTICE.md) for authorship.

| Source area | Next.js implementation and operating differences |
| --- | --- |
| Public pages, legal and contact | App Router pages, shared components, contact submissions and administrator inbox. Responsive Next.js theme. Blade CSS and templates are not reproduced pixel for pixel. |
| Installer and hosting checks | Production build runs the migration script. Health probes PostgreSQL. Private token and single-administrator index protect /setup. No browser database editor or filesystem marker. |
| Authentication and middleware | Session JWT in an HTTP-only cookie, active user and role checks, password confirmation, account recovery via Resend, proxy origin checks, DB-backed limits and merchant-scoped API credentials. |
| Merchant dashboard | Payment accounts, default selection, rotation and limits, orders and UTR review, status timeline, webhook and redirect settings, QR amounts, sandbox, profile, password, subscription and billing. |
| Orders and checkout | v1 endpoints, idempotency, unique payable amounts, payer token, QR/intent or hosted checkout, return, provider status check and late recovery. Manual override requests trigger verification. Simulated success is disabled. |
| Webhooks | Paytm checksums, PhonePe callback authentication, provider status confirmation, callback deduplication, signed outbound events, dispatch leases, delivery history and retention. |
| Administration | Password reconfirmation, merchant creation, read-only preview, approvals, access changes, contact messages, transaction debugger, audit and health views, billing and commercial controls. |
| Billing | Plan prices, entitlements, usage, invoices and PDFs, encrypted receipt uploads up to 3 MiB, independent bank reconciliation, checkout, credits, refund verification and renewal reminders. |
| Background work | Token-based leases replace host PID checks. Next.js after-response dispatch and durable PostgreSQL outbox replace the PHP queue. Five daily scheduled routes handle the six scheduled tasks. Faster retry and billing cycles require the additional schedule described in the README. |
| Data | Schema-only migration. No previous application users, orders or tenant credentials are copied. |

## Laravel surface

The source tree contains 6712 tracked files, including 429 outside vendor. The following lists inventory first-party entry points and templates.

### Controllers and actions

| Controller | Public methods |
| --- | --- |
| Admin/AdminController.php | manualPaymentOverride, merchants, createMerchant, storeMerchant, updateMerchantAccess, approveMerchant, rejectMerchant, toggleMerchant, orders, showMerchantOrder, showOrder |
| Admin/BillingAdminController.php | index, show, pdf, settings, saveSettings, approve, reject, receipt, reconcile, credit, verifyRefund, cancelInvoice |
| Admin/SaasController.php | plans, savePlan, togglePlan, subscriptions, subscription, changeSubscription |
| Admin/SystemHealthController.php | __invoke |
| Admin/TransactionDebuggerController.php | index, show |
| Api/AccountApiController.php | index |
| Api/OrderApiController.php | __construct, store, show |
| AuthController.php | showLogin, login, showRegister, register, logout |
| BillingController.php | index, requestInvoice, checkout, show, pdf, submit, cancel, receipt |
| ChangePasswordController.php | show, update |
| CheckoutController.php | __construct, show, status, submitUtr, start, return, qr |
| ConfirmPasswordController.php | show, confirm |
| ContactMessageController.php | store, index |
| Controller.php | Base class |
| DashboardController.php | subscription, __invoke |
| InstallController.php | __construct, index, recheck, database, databaseSave, migrate, migrateRun, admin, adminSave, done |
| OrderController.php | __construct, index, create, store, show, recheck, markPaid, approveUtr, rejectUtr |
| PasswordResetController.php | requestForm, sendLink, resetForm, reset |
| PaymentAccountController.php | index, create, store, updateLimit, toggle, makeDefault, destroy |
| PublicStorageController.php | __invoke |
| SandboxCheckoutController.php | __construct, show, simulate |
| SettingsController.php | index, updateProfile, updateWebhook, updateSandboxWebhook, regenerateSandboxKeys, revokeSandboxKeys, updateRotation, updateRedirectDomains, regenerateKeys, regenerateWebhookSecret, regenerateSandboxWebhookSecret |

### Middleware

`app/Http/Middleware/AuthenticateApiKey`, `app/Http/Middleware/EnsureActive`, `app/Http/Middleware/EnsureAdmin`, `app/Http/Middleware/RedirectIfInstalled`, `app/Http/Middleware/RedirectToInstall`, `app/Http/Middleware/SecurityHeaders`, `app/Http/Middleware/SetDeploymentBasePath`, `app/Http/Middleware/TrustConfiguredProxies`

### Models

`app/Models/AdminAuditLog`, `app/Models/BillingPayment`, `app/Models/BillingPaymentAttempt`, `app/Models/BillingPaymentVerification`, `app/Models/BillingSetting`, `app/Models/ContactMessage`, `app/Models/CreditNote`, `app/Models/Invoice`, `app/Models/InvoiceItem`, `app/Models/Order`, `app/Models/PaymentAccount`, `app/Models/Plan`, `app/Models/PlanEntitlement`, `app/Models/PlanPrice`, `app/Models/Subscription`, `app/Models/SubscriptionEvent`, `app/Models/User`, `app/Models/VerificationLeaseRecoveryAudit`, `app/Models/VerificationNode`, `app/Models/WebhookLog`, `app/Models/WebhookOutbox`

### Services

`app/Services/Billing/BillingMoney`, `app/Services/Billing/BillingPaymentService`, `app/Services/Billing/BillingReconciliationService`, `app/Services/Billing/BillingService`, `app/Services/Billing/CreditNoteService`, `app/Services/Billing/InvoicePdf`, `app/Services/Billing/InvoiceService`, `app/Services/Billing/InvoiceSettlement`, `app/Services/Billing/ManualBillingProvider`, `app/Services/Billing/PaymentVerificationService`, `app/Services/Billing/RenewalReminder`, `app/Services/Billing/SubscriptionCheckout`, `app/Services/MerchantEntitlements`, `app/Services/OrderService`, `app/Services/SubscriptionManager`, `app/Services/VerificationLease`, `app/Services/VerificationNodeIdentity`, `app/Services/VerificationNodeRegistry`, `app/Services/VerificationProcessInspector`, `app/Services/Verifiers/HostedCheckout`, `app/Services/Verifiers/ManualVerifier`, `app/Services/Verifiers/PaytmBusinessVerifier`, `app/Services/Verifiers/PaytmPgVerifier`, `app/Services/Verifiers/PhonePePgVerifier`, `app/Services/Verifiers/VerificationResult`, `app/Services/Verifiers/Verifier`, `app/Services/WebhookHistoryService`, `app/Services/WebhookOutboxDispatcher`, `app/Services/WebhookOutboxService`, `app/Services/WebhookRetentionService`

### Console commands

`app/Console/Commands/BackfillLegacySubscriptions`, `app/Console/Commands/OffloadWebhookPayloadsCommand`, `app/Console/Commands/PruneWebhookLogsCommand`, `app/Console/Commands/RestoreWebhookPayloadCommand`, `app/Console/Commands/RollbackWebhookPayloadsCommand`, `app/Console/Commands/SendSubscriptionReminders`

### Jobs

`app/Jobs/SendWebhook`

### Configuration

`config/app`, `config/auth`, `config/cache`, `config/database`, `config/filesystems`, `config/gateway`, `config/installer`, `config/logging`, `config/mail`, `config/proxy`, `config/queue`, `config/saas`, `config/services`, `config/session`, `config/webhooks`

### Blade views and components

`accounts/create`, `accounts/index`, `admin/billing/index`, `admin/billing/settings`, `admin/billing/show`, `admin/contact-messages`, `admin/merchants-create`, `admin/merchants`, `admin/orders`, `admin/plan-form`, `admin/saas-plans`, `admin/saas-subscription`, `admin/saas-subscriptions`, `admin/system-health`, `admin/transactions/index`, `admin/transactions/show`, `auth/change-password`, `auth/confirm-password`, `auth/forgot-password`, `auth/login`, `auth/register`, `auth/reset-password`, `billing/index`, `billing/manual-upi`, `billing/show`, `components/admin-state`, `components/avatar`, `components/billing-state`, `components/copy`, `components/empty`, `components/icon`, `components/input`, `components/logo`, `components/status`, `dashboard`, `docs/_code`, `docs`, `info/contact`, `info/privacy`, `info/terms`, `install/admin`, `install/database`, `install/done`, `install/hosting-check`, `install/index`, `install/layout`, `install/migrate`, `install/requirements-overview`, `install/token-help`, `layouts/app`, `layouts/base`, `layouts/guest`, `layouts/info-links`, `layouts/info`, `layouts/public-nav`, `mail/subscription-renewal`, `orders/_table`, `orders/create`, `orders/index`, `orders/show`, `pay/_utr-form`, `pay-redirect`, `pay`, `sandbox-pay`, `settings`, `subscription`, `welcome`

### Route definitions

Paths are listed as declared, relative to Laravel route groups.

- api.php — `GET accounts`, `GET orders/{orderNo}`, `POST orders`
- web.php — `GET /__upi_deployment_check`, `POST /__upi_deployment_check`, `ANY /install.php`, `GET /`, `POST /recheck`, `GET /database`, `POST /database`, `GET /migrate`, `POST /migrate`, `GET /admin`, `POST /admin`, `GET /done`, `GET /`, `VIEW /docs`, `VIEW /privacy-policy`, `VIEW /terms-and-conditions`, `VIEW /contact`, `POST /contact`, `GET /storage/{path}`, `GET /pay/{order}`, `GET /pay/{order}/status`, `POST /pay/{order}/start`, `POST /pay/{order}/utr`, `GET /pay/{order}/qr.svg`, `GET /sandbox/pay/{order}`, `POST /sandbox/pay/{order}/simulate`, `GET /login`, `POST /login`, `GET /register`, `POST /register`, `GET /forgot-password`, `POST /forgot-password`, `GET /reset-password/{token}`, `POST /reset-password`, `GET /confirm-password`, `POST /confirm-password`, `POST /logout`, `GET /dashboard`, `GET /billing`, `POST /billing/invoices`, `GET /billing/invoices/{invoice}`, `POST /billing/invoices/{invoice}/checkout`, `GET /billing/invoices/{invoice}/pdf`, `POST /billing/invoices/{invoice}/payments`, `POST /billing/payments/{payment}/cancel`, `GET /billing/payments/{payment}/receipt`, `GET /subscription`, `GET /accounts`, `GET /accounts/create`, `POST /accounts`, `POST /accounts/{account}/limit`, `POST /accounts/{account}/toggle`, `POST /accounts/{account}/default`, `DELETE /accounts/{account}`, `GET /orders`, `GET /orders/create`, `POST /orders`, `GET /orders/{order}`, `POST /orders/{order}/recheck`, `POST /orders/{order}/approve-utr`, `POST /orders/{order}/reject-utr`, `POST /orders/{order}/mark-paid`, `GET /settings`, `POST /settings/profile`, `POST /settings/webhook`, `POST /settings/sandbox/webhook`, `POST /settings/sandbox/regenerate-keys`, `POST /settings/sandbox/revoke-keys`, `POST /settings/rotation`, `POST /settings/redirect-domains`, `POST /settings/regenerate-keys`, `POST /settings/regenerate-webhook-secret`, `POST /settings/sandbox/regenerate-webhook-secret`, `GET /settings/password`, `PUT /settings/password`, `GET /contact-messages`, `GET /system-health`, `GET /billing`, `GET /billing/settings`, `POST /billing/settings`, `GET /billing/invoices/{invoice}`, `GET /billing/invoices/{invoice}/pdf`, `POST /billing/invoices/{invoice}/reconcile`, `POST /billing/invoices/{invoice}/credit`, `POST /billing/credit-notes/{creditNote}/verify-refund`, `POST /billing/invoices/{invoice}/cancel`, `POST /billing/payments/{payment}/approve`, `POST /billing/payments/{payment}/reject`, `GET /billing/payments/{payment}/receipt`, `GET /plans`, `POST /plans`, `POST /plans/{plan}`, `POST /plans/{plan}/toggle`, `GET /subscriptions`, `GET /subscriptions/{merchant}`, `POST /subscriptions/{merchant}`, `GET /merchants`, `GET /merchants/create`, `GET /dashboard`, `GET /subscription`, `GET /orders`, `GET /orders/{order}`, `POST /merchants`, `POST /merchants/{user}/toggle`, `POST /merchants/{user}/access`, `POST /merchants/{user}/approve`, `POST /merchants/{user}/reject`, `GET /orders`, `GET /orders/{order}`, `POST /orders/{order}/manual-payment-override`, `GET /transaction-debugger`, `GET /transaction-debugger/{order}`

## Storage

The 31 source migrations map to 20 PostgreSQL scripts. Schema and indexes are in [db/migrations](../db/migrations).

| Source table | PostgreSQL location or replacement |
| --- | --- |
| admin_audit_logs | 006_create_admin_audit_logs.sql |
| archived_webhook_logs | 010_create_archived_webhook_records.sql |
| archived_webhook_payloads | 010_create_archived_webhook_records.sql |
| billing_payment_attempts | 019_create_saas.sql |
| billing_payment_verifications | 019_create_saas.sql |
| billing_payments | 019_create_saas.sql |
| billing_reconciliation_records | 019_create_saas.sql |
| billing_settings | 019_create_saas.sql |
| cache | upi_cache and rate-limit tables |
| cache_locks | PostgreSQL locks and leased claims |
| contact_messages | 019_create_saas.sql |
| credit_notes | 019_create_saas.sql |
| failed_jobs | Scheduled routes, delivery logs and durable webhook_outbox |
| installation_guards | 009_create_installation_guards.sql |
| invoice_items | 019_create_saas.sql |
| invoices | 019_create_saas.sql |
| job_batches | Scheduled routes, delivery logs and durable webhook_outbox |
| jobs | Scheduled routes, delivery logs and durable webhook_outbox |
| merchant_notifications | 020_gateway.sql |
| orders | 003_create_orders.sql |
| password_reset_tokens | 020_gateway.sql |
| payment_accounts | 002_create_payment_accounts.sql |
| plan_entitlements | 019_create_saas.sql |
| plan_prices | 019_create_saas.sql |
| plans | 019_create_saas.sql |
| sessions | Signed sessions with database account checks |
| subscription_events | 019_create_saas.sql |
| subscription_reminder_deliveries | 019_create_saas.sql |
| subscriptions | 019_create_saas.sql |
| usage_counters | 019_create_saas.sql |
| usage_events | 019_create_saas.sql |
| users | 001_create_users.sql |
| verification_lease_recovery_audits | 008_create_verification_lease_recovery_audits.sql |
| verification_nodes | 007_create_verification_nodes.sql |
| webhook_logs | 004_create_webhook_logs.sql |
| webhook_outbox | 005_create_webhook_outbox.sql |

### Additional PostgreSQL tables

`billing_receipts`, `provider_callbacks`, `schema_migrations`, `upi_amount_allocations`, `upi_cache`, `upi_idempotency_keys`, `upi_login_attempts`, `upi_notifications`, `upi_pay_tokens`, `upi_push_subscriptions`, `upi_rate_limits`

### Next.js pages

`/accounts/[id]`, `/accounts/new`, `/accounts`, `/admin/accounts`, `/admin/audit-logs`, `/admin/billing/[id]`, `/admin/billing`, `/admin/billing/settings`, `/admin/contact-messages`, `/admin/merchants/[id]/[...view]`, `/admin/merchants/create`, `/admin/merchants`, `/admin/orders/[orderNo]`, `/admin/orders`, `/admin`, `/admin/plans/[id]`, `/admin/plans/new`, `/admin/plans`, `/admin/subscriptions/[merchantId]`, `/admin/subscriptions`, `/admin/system-health`, `/admin/transaction-debugger/[orderNo]`, `/admin/transaction-debugger`, `/admin/webhooks`, `/billing/[id]`, `/billing`, `/confirm-password`, `/contact`, `/dashboard`, `/docs`, `/forgot-password`, `/login`, `/logout`, `/orders/[orderNo]`, `/orders/new`, `/orders`, `/`, `/pay/[orderNo]`, `/pay/[orderNo]/redirect`, `/pay/[orderNo]/return`, `/privacy-policy`, `/register`, `/reset-password/[token]`, `/sandbox`, `/sandbox/pay/[orderNo]`, `/settings`, `/settings/password`, `/setup`, `/subscription`, `/terms-and-conditions`

### Next.js route handlers

| Route | Methods |
| --- | --- |
| `/api/accounts/[id]/default` | POST |
| `/api/accounts/[id]/limit` | POST |
| `/api/accounts/[id]` | DELETE |
| `/api/accounts/[id]/toggle` | POST |
| `/api/accounts` | GET, POST |
| `/api/admin/accounts` | GET |
| `/api/admin/audit-logs` | GET |
| `/api/admin/billing/[id]/cancel` | POST |
| `/api/admin/billing/[id]/credit` | POST |
| `/api/admin/billing/[id]/reconcile` | POST |
| `/api/admin/billing/[id]` | GET |
| `/api/admin/billing/credit-notes/[id]/verify-refund` | POST |
| `/api/admin/billing/payments/[id]/approve` | POST |
| `/api/admin/billing/payments/[id]/reject` | POST |
| `/api/admin/billing` | GET |
| `/api/admin/billing/settings` | GET, POST |
| `/api/admin/contact-messages` | GET |
| `/api/admin/merchants/[id]/access` | POST |
| `/api/admin/merchants/[id]/approval` | POST |
| `/api/admin/merchants/[id]/toggle` | POST |
| `/api/admin/merchants` | GET, POST |
| `/api/admin/orders/[orderNo]/manual-payment-override` | POST |
| `/api/admin/orders/[orderNo]` | GET |
| `/api/admin/orders` | GET |
| `/api/admin/plans/[id]` | POST |
| `/api/admin/plans/[id]/toggle` | POST |
| `/api/admin/plans` | GET, POST |
| `/api/admin/subscriptions/[merchantId]` | GET, POST |
| `/api/admin/subscriptions` | GET |
| `/api/admin/system-health` | GET |
| `/api/admin/transaction-debugger/[orderNo]` | GET |
| `/api/admin/transaction-debugger` | GET |
| `/api/admin/verification-lease/recover` | POST |
| `/api/admin/webhooks/[eventId]/restore-payload` | POST |
| `/api/admin/webhooks/[eventId]/retry` | POST |
| `/api/admin/webhooks` | GET |
| `/api/auth/confirm-password` | POST |
| `/api/auth/forgot-password` | POST |
| `/api/auth/login` | POST |
| `/api/auth/logout` | POST |
| `/api/auth/register` | POST |
| `/api/auth/reset-password` | POST |
| `/api/billing/[id]/checkout` | POST |
| `/api/billing/[id]/payments` | POST |
| `/api/billing/[id]/pdf` | GET |
| `/api/billing/[id]` | GET |
| `/api/billing/invoices` | POST |
| `/api/billing/payments/[id]/cancel` | POST |
| `/api/billing/payments/[id]/receipt` | GET |
| `/api/billing` | GET |
| `/api/contact` | POST |
| `/api/cron/billing` | GET |
| `/api/cron/orders-check-pending` | GET |
| `/api/cron/webhooks-dispatch` | GET |
| `/api/cron/webhooks-offload` | GET |
| `/api/cron/webhooks-prune` | GET |
| `/api/dashboard/stats` | GET |
| `/api/health` | GET |
| `/api/notifications` | GET, POST, DELETE |
| `/api/orders/[orderNo]/approve-utr` | POST |
| `/api/orders/[orderNo]/mark-paid` | POST |
| `/api/orders/[orderNo]/recheck` | POST |
| `/api/orders/[orderNo]/reject-utr` | POST |
| `/api/orders/[orderNo]` | GET |
| `/api/orders/[orderNo]/status` | GET |
| `/api/orders/[orderNo]/verify` | POST |
| `/api/orders` | GET, POST |
| `/api/pay/[orderNo]/qr` | GET |
| `/api/pay/[orderNo]/return` | GET, POST |
| `/api/pay/[orderNo]/start` | POST |
| `/api/pay/[orderNo]/status` | GET |
| `/api/pay/[orderNo]/utr` | POST |
| `/api/payment-accounts` | GET, POST |
| `/api/sandbox/pay/[orderNo]/simulate` | POST |
| `/api/settings/password` | PUT |
| `/api/settings/profile` | POST |
| `/api/settings/qr/allocations` | GET |
| `/api/settings/qr` | GET, POST |
| `/api/settings/redirect-domains` | POST |
| `/api/settings/regenerate-keys` | POST |
| `/api/settings/regenerate-webhook-secret` | POST |
| `/api/settings/rotation` | POST |
| `/api/settings` | GET |
| `/api/settings/sandbox/regenerate-keys` | POST |
| `/api/settings/sandbox/regenerate-webhook-secret` | POST |
| `/api/settings/sandbox/revoke-keys` | POST |
| `/api/settings/sandbox/webhook` | POST |
| `/api/settings/webhook` | POST |
| `/api/setup` | GET, POST |
| `/api/subscription` | GET |
| `/api/v1/accounts` | GET |
| `/api/v1/orders/[orderNo]` | GET |
| `/api/v1/orders` | POST |
| `/api/webhooks/inbound/[provider]` | POST |
| `/api/webhooks/outbox/dispatch` | POST |
