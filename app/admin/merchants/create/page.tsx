import { AdminShell } from "@/components/admin-shell";
import { MerchantAdminForm } from "@/components/merchant-admin";
export default function Create() {
  return (
    <AdminShell
      active="/admin/merchants"
      next="/admin/merchants/create"
      title="Add a merchant"
      subtitle="Create an approved merchant account."
    >
      {() => (
        <div className="max-w-xl">
          <MerchantAdminForm />
        </div>
      )}
    </AdminShell>
  );
}
