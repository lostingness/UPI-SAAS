import { Reset } from "@/components/reset";
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <Reset token={(await params).token} />;
}
