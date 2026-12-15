import { Information } from "@/components/information";
export default function Page() {
  return (
    <Information
      title="Privacy policy"
      sections={[
        [
          "Who handles your information",
          "Your merchant handles the purchase and fulfilment. The gateway operator manages account access, order tracking and subscription billing. The bank and payment provider process the transfer.",
        ],
        [
          "What we collect",
          "Account details, order amounts, contact details supplied with an order, payment references and verification events help us process requests and resolve payment issues. Billing receipts are optional. Never submit a PIN or OTP.",
        ],
        [
          "Cookies and service providers",
          "A session cookie keeps you signed in. We use local storage for display and sound preferences. Hosting, database, email and payment services receive information needed to perform their tasks. Configured merchant webhooks receive order events.",
        ],
        [
          "Retention and requests",
          "Order and audit records can remain after an account is disabled. Contact the operator to ask about retention, corrections or removal. Include the relevant order number and omit bank credentials.",
        ],
      ]}
    />
  );
}
