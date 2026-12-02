import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api";
import { getShopOrder, type ShopOrderPage } from "@/lib/shop-api";
import { orderPath } from "@/lib/shop";
import { Band, Container } from "@/components/ui/band";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/headline";
import { EmptyState } from "@/components/ui/banner";
import { OrderThanks } from "@/components/shop/order-thanks";

export const metadata: Metadata = {
  title: "Thank you | Bakar & Roast",
  robots: { index: false },
};

/**
 * Thank-you page for an order the customer has paid for (tapped "Payment made"), keyed by the
 * same unguessable accessToken as the order page. An order still waiting for payment goes back
 * to the pay page.
 */
export default async function OrderThanksPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  let order: ShopOrderPage | null = null;
  let notFound = false;
  try {
    order = await getShopOrder(token);
  } catch (err) {
    notFound = err instanceof ApiError && err.status === 404;
  }

  if (!order) {
    return (
      <Band className="!pt-[clamp(120px,15vw,200px)]">
        <Container className="max-w-[640px]">
          <Eyebrow>Order</Eyebrow>
          <EmptyState
            title={notFound ? "We could not find that order" : "We could not load your order just now"}
            action={
              <Button href={notFound ? "/order" : `/thank-you/${encodeURIComponent(token)}`} variant="cream">
                {notFound ? "Start a new order" : "Try again"}
              </Button>
            }
          >
            {notFound
              ? "The link may be old or mistyped. Message us if you need a hand."
              : "Your order is safe. This is a temporary hiccup. Try again in a moment."}
          </EmptyState>
        </Container>
      </Band>
    );
  }

  if (!order.customerPaidAt && order.status === "AWAITING_PAYMENT") redirect(orderPath(token));

  return (
    <Band className="!pt-[clamp(120px,15vw,200px)]">
      <OrderThanks initialOrder={order} />
    </Band>
  );
}
