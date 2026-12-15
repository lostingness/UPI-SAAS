// HostedCheckout interface — port of HostedCheckout.php.
export interface HostedCheckoutResult { type: "redirect" | "form"; url: string; fields?: Record<string, string>; provider_order_id?: string; expires_at: number; }
export interface HostedCheckout {
  startCheckout(order: import("./verification-result").OrderLike, returnUrl: string): Promise<HostedCheckoutResult>;
}
