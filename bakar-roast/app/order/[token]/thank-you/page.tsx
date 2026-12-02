import { redirect } from "next/navigation";
import { thanksPath } from "@/lib/shop";

/** The thank-you page moved to /thank-you/<token>; this keeps the older link working. */
export default async function OldThanksPath({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  redirect(thanksPath(token));
}
