import { ApiError } from "./errors";
import { gatewayConfig } from "./config/gateway";
export function mailReady() {
  return !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
}
export async function sendMail(
  to: string,
  subject: string,
  text: string,
  id: string,
) {
  if (!mailReady())
    throw new ApiError(503, "Outgoing email is not configured.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
      "Idempotency-Key": id,
    },
    body: JSON.stringify({
      from: process.env.MAIL_FROM,
      to: [to],
      subject: gatewayConfig.appName + " · " + subject,
      text,
    }),
  });
  if (!res.ok) throw new ApiError(503, "Email delivery unavailable.");
}
