# PostgreSQL operations

Run `npm run migrate` with `DATABASE_URL` in the environment or `.env.local`. Production deployments run the same script after the Next.js build. A transaction-scoped advisory lock serializes migrations. The runner uses the `upi_saas` schema and logs applied filenames to `upi_saas.schema_migrations`. It rolls back the batch on error. Repeated runs skip completed files.

The application uses a small `pg` pool per Node process. A transaction sets `search_path` locally for compatibility with transaction poolers. A dedicated database with a pooled URL is recommended. No existing public tables are imported. No customer records, API keys, previous merchant settings or administrator passwords are seeded. Migration 019 provides the initial access plan. Configure prices and platform billing in the dashboard.

Before upgrades, back up the schema and retain the matching encryption key separately. Apply new numbered migrations to a staging database and verify `/api/health`. Use forward migrations for schema changes and keep new columns compatible with the previous deployment while rolling out. Rolling back application code does not undo database changes. Restore backups in isolation before switching connections.

Useful read-only checks

```sql
SELECT version, applied_at FROM upi_saas.schema_migrations ORDER BY version;
SELECT status, count(*) FROM upi_saas.webhook_outbox GROUP BY status;
SELECT environment, status, count(*) FROM upi_saas.orders GROUP BY environment, status;
```
