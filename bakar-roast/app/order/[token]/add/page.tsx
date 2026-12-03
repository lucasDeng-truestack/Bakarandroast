import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api";
import { getShopConfig, getShopOrder, type ShopAvailability, type ShopOrderPage } from "@/lib/shop-api";
import { waLink } from "@/lib/content";
import { safe } from "@/lib/safe";
import { Band, Container } from "@/components/ui/band";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/headline";
import { EmptyState } from "@/components/ui/banner";
import { OrderFlow } from "@/components/shop/order-flow";
import { orderPath, thanksPath } from "@/lib/shop";

export const metadata: Metadata = {
  title: "Add to your order | Bakar & Roast",
  robots: { index: false },
};

// The order and the menu are live.
export const dynamic = "force-dynamic";

/**
 * "Add more to this order": the menu again, with the order's date, time, delivery or pickup and
 * contact kept as they are. It makes a separate add-on order, linked to this one, that the
 * customer pays for on its own. No sign-in: the order link is the proof, as on the pay page.
 */
export default async function AddToOrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  let order: ShopOrderPage | null = null;
  let notFound = false;
  try {
    order = await getShopOrder(token);
  } catch (err) {
    notFound = err instanceof ApiError && err.status === 404;
  }

  // An add-on's link adds to the order it belongs to.
  if (order?.addOnTo) redirect(`${orderPath(order.addOnTo.accessToken)}/add`);
  // Not paid for yet: finish paying first (the pay page).
  if (order && order.status === "AWAITING_PAYMENT" && !order.customerPaidAt) redirect(orderPath(token));

  const config = order?.canAddMore ? await safe(getShopConfig(), null) : null;

  if (!order || !order.canAddMore || !config) {
    const help = waLink(
      order
        ? `Hi Bakar & Roast, I'd like to add to my order ${order.reference}.`
        : "Hi Bakar & Roast, I need help finding my order.",
    );
    const [title, body] = !order
      ? notFound
        ? ["We could not find that order", "The link may be old or mistyped. Message us if you need a hand."]
        : ["We could not load your order just now", "Your order is safe. Try again in a moment, or message us."]
      : order.status === "CANCELLED"
        ? ["This order was cancelled", "Nothing can be added to it. Start a new order, or message us."]
        : !order.canAddMore
          ? [
              "It is too close to the day to add more online",
              "Message us on WhatsApp with what you would like to add, and we will help.",
            ]
          : ["We could not load the menu just now", "Please try again in a moment, or message us."];
    return (
      <Band className="!pt-[clamp(120px,15vw,200px)]">
        <Container className="max-w-[640px]">
          <Eyebrow>{order ? `Order ${order.reference}` : "Order"}</Eyebrow>
          <EmptyState
            title={title}
            action={
              <Button href={help} variant="cream">
                Message us on WhatsApp
              </Button>
            }
          >
            {body}
          </EmptyState>
          {order && (
            <div className="mt-4">
              <Button href={thanksPath(order.accessToken)} variant="ghost">
                Back to my order
              </Button>
            </div>
          )}
        </Container>
      </Band>
    );
  }

  // The date and time are the order's own: no picker, so its day is the only one offered.
  const availability: ShopAvailability = {
    minDate: order.fulfilmentDate,
    maxDate: order.fulfilmentDate,
    ordersOpen: true,
    ordersOpenDate: null,
    days: [{ date: order.fulfilmentDate, slots: [order.timeSlot] }],
  };

  return (
    <Band className="relative !pt-[clamp(120px,15vw,200px)]">
      <Container className="relative mb-10 grid max-w-[640px] gap-3">
        <Eyebrow>Order {order.reference}</Eyebrow>
        <h1 className="display-lg m-0 text-cream">Add more to your order</h1>
      </Container>
      <OrderFlow config={config} availability={availability} addTo={order} />
    </Band>
  );
}
