import { Information } from "@/components/information";
export default function Page() {
  return (
    <Information
      title="Terms and conditions"
      sections={[
        [
          "Using the service",
          "Use an account you are authorised to manage. Keep login details, API secrets and payment credentials private. Report suspected misuse promptly.",
        ],
        [
          "Payments and orders",
          "Check the merchant, exact amount and order number before authorising payment in your UPI app. A submitted reference is a request for review. Merchants are responsible for fulfilment, customer support and applicable refunds.",
        ],
        [
          "Plans, billing and renewals",
          "Review the price, taxes, limits and validity on your invoice. A submitted billing reference is checked against the bank record. Renew before access expires to continue creating orders.",
        ],
        [
          "Acceptable use",
          "Use the gateway only for authorised transactions. Do not impersonate a merchant, submit false evidence or attempt to disrupt other accounts.",
        ],
        [
          "Questions",
          "For a purchase dispute, contact the merchant. For account and subscription issues, contact the gateway operator.",
        ],
      ]}
    />
  );
}
