"use client";
import { useRouter } from "next/navigation";
import { useApiForm, FormMessage } from "./forms";
export function MerchantAdminForm({ id }: { id?: number }) {
  const form = useApiForm<{ id: number }>(),
    router = useRouter();
  const fields = id
    ? ["subscription_ends_at", "reason"]
    : [
        "name",
        "business_name",
        "email",
        "phone",
        "password",
        "password_confirmation",
        "subscription_ends_at",
      ];
  return (
    <form
      className="card space-y-4 p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.currentTarget));
        const result = await form.submit(
          id
            ? "/api/admin/merchants/" + id + "/access"
            : "/api/admin/merchants",
          { ...d, subscription_ends_at: d.subscription_ends_at || null },
        );
        if (result.ok) {
          if (!id) router.push("/admin/merchants");
          router.refresh();
        }
      }}
    >
      <h2 className="card-title">
        {id ? "Change access date" : "Merchant details"}
      </h2>
      <FormMessage message={form.message} ok={form.ok} />
      {fields.map((k) => (
        <label className="label block capitalize" key={k}>
          {k.replaceAll("_", " ")}
          <input
            className="input mt-1"
            name={k}
            type={
              k.includes("password")
                ? "password"
                : k === "email"
                  ? "email"
                  : k.endsWith("_at")
                    ? "date"
                    : "text"
            }
            required={!["phone", "subscription_ends_at"].includes(k)}
            minLength={k.includes("password") ? 10 : k === "reason" ? 5 : 1}
            autoComplete={k.includes("password") ? "new-password" : "off"}
          />
          <span className="text-red-600">{form.errors?.[k]?.join(" ")}</span>
        </label>
      ))}
      <p className="help">
        {id
          ? "Leaving the date blank grants ongoing legacy access."
          : "Leave the date blank to use the default trial. Passwords require at least 10 characters."}
      </p>
      <button className="btn btn-primary" disabled={form.pending}>
        {id ? "Save access" : "Create merchant"}
      </button>
      {form.ok && <p role="status">Saved</p>}
    </form>
  );
}
