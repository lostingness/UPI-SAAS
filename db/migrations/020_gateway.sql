CREATE UNIQUE INDEX users_unique_lower_email ON users(lower(email));
CREATE UNIQUE INDEX orders_provider_reference ON orders (payment_account_id, provider_txn_id)
 WHERE environment = 'live' AND provider_txn_id IS NOT NULL AND status = 'paid';
ALTER TABLE orders ADD CONSTRAINT no_simulated_payments CHECK
 (status <> 'paid' OR (environment = 'live' AND verified_by = 'provider' AND paid_at IS NOT NULL
 AND (nullif(trim(utr),'') IS NOT NULL OR nullif(trim(provider_txn_id),'') IS NOT NULL)));
CREATE TABLE password_reset_tokens (
 user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 digest text NOT NULL UNIQUE, expires_at timestamptz NOT NULL);
CREATE TABLE provider_callbacks (
 fingerprint text PRIMARY KEY, order_id bigint NOT NULL REFERENCES orders(id),
 received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz);
CREATE TABLE billing_receipts (
 payment_id bigint PRIMARY KEY REFERENCES billing_payments(id) ON DELETE CASCADE,
 content_type text NOT NULL, ciphertext text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE subscription_reminder_deliveries ADD COLUMN claimed_at timestamptz;
CREATE UNIQUE INDEX current_price ON plan_prices(plan_id, interval) WHERE is_current;
CREATE INDEX subscription_deadlines ON subscriptions(ends_at);
CREATE INDEX reset_expiry ON password_reset_tokens(expires_at);

CREATE TABLE merchant_notifications (
 id bigserial PRIMARY KEY, merchant_user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 type varchar(64) NOT NULL, message text NOT NULL, read_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_notices ON merchant_notifications (merchant_user_id,created_at DESC);
CREATE FUNCTION notify_billing_status() RETURNS trigger LANGUAGE plpgsql SET search_path=upi_saas AS $$
BEGIN
 IF NEW.status='paid' AND OLD.status IS DISTINCT FROM NEW.status THEN
   INSERT INTO merchant_notifications(merchant_user_id,type,message) VALUES
    (NEW.merchant_user_id,'billing_payment_approved',concat('Payment verified for invoice ',NEW.number,'. View your subscription for the new access period.'));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notify_invoice AFTER UPDATE OF status ON invoices FOR EACH ROW EXECUTE FUNCTION notify_billing_status();
CREATE FUNCTION notify_billing_rejection() RETURNS trigger LANGUAGE plpgsql SET search_path=upi_saas AS $$
BEGIN
 IF NEW.status='rejected' AND OLD.status IS DISTINCT FROM NEW.status THEN
   INSERT INTO merchant_notifications(merchant_user_id,type,message) SELECT NEW.merchant_user_id,
    'billing_payment_rejected',concat('Payment report for invoice ',number,' was rejected. ',NEW.rejection_reason)
    FROM invoices WHERE id=NEW.invoice_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notify_rejection AFTER UPDATE OF status ON billing_payments FOR EACH ROW EXECUTE FUNCTION notify_billing_rejection();
