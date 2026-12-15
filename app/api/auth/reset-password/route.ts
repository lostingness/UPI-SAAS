import { z } from "zod";
import { hashPassword } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { sha256Hex } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { checkDbRateLimit, getClientIp } from "@/lib/rate-limit";
import { parseBody } from "@/lib/validate";
import { handleError, ok, readJson } from "@/lib/http";
export async function POST(req: Request) {
  try {
    if (!(await checkDbRateLimit("reset:" + getClientIp(req), 5)).allowed)
      throw new ApiError(429, "Try later");
    const d = parseBody(
      z
        .object({
          token: z.string().regex(/^[a-f0-9]{64}$/),
          password: z
            .string()
            .min(10)
            .refine((p) => Buffer.byteLength(p) <= 72),
          password_confirmation: z.string(),
        })
        .refine((v) => v.password === v.password_confirmation),
      await readJson(req),
    );
    const sql = getSql();
    const result =
      await sql`WITH used AS(DELETE FROM password_reset_tokens WHERE digest=${sha256Hex(d.token)} AND expires_at>now() RETURNING user_id)
      UPDATE users SET password=${await hashPassword(d.password)},updated_at=now() FROM used WHERE id=used.user_id AND is_active RETURNING id`;
    if (!result.length) throw new ApiError(422, "Invalid or expired link.");
    return ok({ reset: true });
  } catch (e) {
    return handleError(e);
  }
}
