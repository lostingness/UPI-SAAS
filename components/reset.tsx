"use client";
import { useApiForm, FormMessage } from "./forms";
import Link from "next/link";
export function Reset({ token }: { token?: string }) {
  const form = useApiForm();
  return (
    <main className="min-h-screen flex items-center justify-center p-5">
      <form
        className="card w-full max-w-md space-y-5 p-7"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          await form.submit(
            "/api/auth/" + (token ? "reset-password" : "forgot-password"),
            { ...data, token },
          );
        }}
      >
        <h1 className="text-2xl font-semibold">
          {token ? "Choose a new password" : "Reset your password"}
        </h1>
        {form.ok ? (
          <p role="status">
            {token
              ? "Password changed. Sign in again."
              : "If your account is eligible, a reset link will arrive by email."}
          </p>
        ) : (
          <>
            <FormMessage message={form.message} ok={false} />
            {token ? (
              <>
                {["password", "password_confirmation"].map((name, i) => (
                  <label key={name} className="label">
                    {i
                      ? "Confirm password"
                      : "Password (10 characters minimum)"}
                    <input
                      type="password"
                      name={name}
                      className="input"
                      minLength={10}
                      autoComplete="new-password"
                      required
                    />
                  </label>
                ))}
              </>
            ) : (
              <label className="label">
                Account email
                <input
                  type="email"
                  className="input"
                  name="email"
                  autoComplete="email"
                  required
                />
              </label>
            )}
            <button disabled={form.pending} className="btn btn-primary w-full">
              {token ? "Change password" : "Email reset link"}
            </button>
          </>
        )}
        <Link className="block text-center underline" href="/login">
          Back to sign in
        </Link>
      </form>
    </main>
  );
}
