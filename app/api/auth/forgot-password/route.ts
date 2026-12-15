import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { sha256Hex } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { mailReady, sendMail } from "@/lib/mail";
import { getSql } from "@/lib/db";
import { checkDbRateLimit, getClientIp } from "@/lib/rate-limit";
import { handleError, ok, readJson } from "@/lib/http";
import { parseBody } from "@/lib/validate";
import { gatewayConfig } from "@/lib/config/gateway";
export async function POST(req: Request) {
  try {
    if (!(await checkDbRateLimit("forgot:" + getClientIp(req), 5)).allowed)
      throw new ApiError(429, "Try later");
    const { email } = parseBody(
      z.object({ email: z.string().email().max(254) }),
      await readJson(req),
    );
    if (!mailReady())
      throw new ApiError(
        503,
        "Password reset email is not configured. Contact your administrator.",
      );
    const sql = getSql();
    const token = randomBytes(32).toString("hex");
    const digest = sha256Hex(token);
    const [row] =
      await sql`INSERT INTO password_reset_tokens(user_id,digest,expires_at)
      SELECT id,${digest},now()+interval '30 minutes' FROM users WHERE lower(email)=${email.toLowerCase()} AND is_active
      ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at
      WHERE password_reset_tokens.expires_at < now()+interval '28 minutes' RETURNING user_id`;
    if (row)
      after(async () => {
        try {
          await sendMail(
            email,
            "Reset your password",
            "Open this single-use link within 30 minutes. If you did not request this, ignore it.\n" +
              gatewayConfig.appUrl +
              "/reset-password/" +
              token,
            digest,
          );
        } catch {
          await sql`DELETE FROM password_reset_tokens WHERE digest=${digest}`;
          console.error("Reset email delivery failed");
        }
      });
    return ok({ requested: true });
  } catch (e) {
    return handleError(e);
  }
}
