import { AppShell } from "@/components/layout";
import { CreateAccountForm } from "@/components/account-forms";
import { gatewayConfig } from "@/lib/config/gateway";
import { DbNotConfigured } from "@/components/ui";
import { dbConfigured, getSessionSafe, requireUser } from "@/components/server-data";

export const dynamic = "force-dynamic";

export default async function NewAccountPage() {
  const session = await getSessionSafe();
  const user = requireUser(session, "/accounts/new");
  if (!dbConfigured()) {
    return (
      <AppShell user={user} active="/accounts" title="Add payment account" subtitle="Connect a UPI ID or a payment gateway.">
        <DbNotConfigured context="Adding an account needs the database." />
      </AppShell>
    );
  }
  return (
    <AppShell user={user} active="/accounts" title="Add payment account" subtitle="Connect a UPI ID or a payment gateway.">
      <div className="card max-w-2xl p-6">
        <CreateAccountForm businessEnabled={gatewayConfig.enablePaytmBusiness} />
      </div>
      <p className="mt-4 max-w-2xl text-xs leading-relaxed text-[var(--muted)]">
        Credentials are stored encrypted in the database and are never shown again. The first account you add becomes your default.
        Paytm for Business uses your QR details. Paytm PG and PhonePe PG open a hosted checkout. Manual UPI supports reference review only.
      </p>
    </AppShell>
  );
}
