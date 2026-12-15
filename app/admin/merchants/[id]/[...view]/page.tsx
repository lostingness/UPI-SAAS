import { AdminShell } from "@/components/admin-shell";
import { getSql } from "@/lib/db";
import { getMerchantEntitlement } from "@/lib/saas";
import { notFound } from "next/navigation";
import Link from "next/link";
import { inr, fmtDate } from "@/components/ui";
export default async function Preview({
  params,
}: {
  params: Promise<{ id: string; view: string[] }>;
}) {
  const { id, view } = await params;
  if (
    !/^[1-9]\d*$/.test(id) ||
    !["dashboard", "subscription", "orders"].includes(view[0]) ||
    view.length > (view[0] === "orders" ? 2 : 1)
  )
    notFound();
  return (
    <AdminShell
      title="Merchant preview"
      subtitle="Read-only view"
      active="/admin/merchants"
      next={"/admin/merchants/" + id + "/" + view.join("/")}
    >
      {() => <Body id={Number(id)} view={view} />}
    </AdminShell>
  );
}
async function Body({ id, view }: { id: number; view: string[] }) {
  const sql = getSql(),
    base = "/admin/merchants/" + id + "/";
  const [m] =
    await sql`SELECT name,business_name,email FROM users WHERE id=${id} AND role='merchant'`;
  if (!m) notFound();
  const ent = await getMerchantEntitlement(sql, { id });
  const [summary] =
    await sql`SELECT count(*) AS orders, count(*) FILTER(WHERE status='paid') AS paid,
    coalesce(sum(coalesce(payable_amount,amount)) FILTER(WHERE status='paid'),0) AS volume FROM orders WHERE user_id=${id} AND environment='live'`;
  const orders =
    await sql`SELECT order_no,status,environment,created_at,amount,payable_amount,client_order_id,verified_by FROM orders
    WHERE user_id=${id} AND (${view[1] ?? null}::text IS NULL OR order_no=${view[1] ?? null}) ORDER BY id DESC LIMIT 100`;
  if (view[1] && !orders.length) notFound();
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-semibold">
        {m.business_name || m.name} · {m.email}
      </h2>
      <nav className="flex flex-wrap gap-4">
        {["dashboard", "subscription", "orders"].map((k) => (
          <Link className="underline capitalize" href={base + k} key={k}>
            {k}
          </Link>
        ))}
      </nav>
      {view[0] !== "orders" && (
        <div className="card p-5 space-y-2">
          <h3 className="card-title">
            {ent.planName} · {ent.status}
          </h3>
          <p>
            {ent.usage.monthlyOrders} orders this month ·{" "}
            {ent.usage.activeAccounts} active accounts
          </p>
          <p>
            {summary.paid} paid of {summary.orders} live orders ·{" "}
            {inr(Number(summary.volume))}
          </p>
          {ent.subscription?.ends_at && (
            <p>Access ends {fmtDate(ent.subscription.ends_at)}</p>
          )}
          {Object.entries(ent.limits).map(([key, v]) => (
            <p key={key}>
              {key.replaceAll("_", " ")} · {String(v ?? "Unlimited")}
            </p>
          ))}
        </div>
      )}
      {view[0] !== "subscription" && (
        <div className="card p-5 divide-y divide-[var(--border)]">
          {orders.length === 0 && "No orders yet"}
          {orders.map((o) => (
            <Link
              key={o.order_no}
              href={base + "orders/" + o.order_no}
              className="flex flex-wrap justify-between gap-3 py-3"
            >
              <span>
                {o.order_no} · {o.client_order_id}
              </span>
              <span>
                {fmtDate(o.created_at)} · {o.environment}
              </span>
              <strong>
                {inr(Number(o.payable_amount ?? o.amount))} · {o.status}{" "}
                {o.verified_by}
              </strong>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
