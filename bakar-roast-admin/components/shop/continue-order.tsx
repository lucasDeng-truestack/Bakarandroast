"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BadgeCheck } from "lucide-react";
import { forgetLastOrder, lastOrderToken, orderPath, thanksPath } from "@/lib/shop";
import { getShopOrder, type ShopOrderPage } from "@/lib/shop-api";
import { cn } from "@/lib/utils";

/**
 * If this browser placed an order before, a one-tap link back to it that says where it stands:
 * still to pay, or placed (payment made or confirmed). A cancelled or missing order is forgotten.
 */
export function ContinueOrder() {
  const [order, setOrder] = useState<ShopOrderPage | null>(null);

  useEffect(() => {
    const token = lastOrderToken();
    if (!token) return;
    let live = true;
    getShopOrder(token).then(
      (o) => {
        if (!live) return;
        if (o.status === "CANCELLED") forgetLastOrder(token);
        else setOrder(o);
      },
      () => {
        /* Not found or offline: show nothing rather than a link that may not work. */
      },
    );
    return () => {
      live = false;
    };
  }, []);

  if (!order) return null;
  const placed = !!order.customerPaidAt || order.status !== "AWAITING_PAYMENT";

  return (
    <Link
      href={placed ? thanksPath(order.accessToken) : orderPath(order.accessToken)}
      className={cn(
        "flex items-center justify-between gap-3 rounded-card-sm border px-[18px] py-3.5 text-cream no-underline",
        placed ? "border-pine/40 bg-pine/10" : "border-ember bg-ember/10",
      )}
    >
      <span className="flex items-start gap-2.5">
        {placed && <BadgeCheck aria-hidden size={20} className="mt-0.5 flex-none text-pine" />}
        <span>
          {placed ? (
            <>
              <b className="font-semibold">Your order {order.reference} is placed.</b>{" "}
              <span className="text-cream-muted">
                {order.status === "AWAITING_PAYMENT"
                  ? "Payment made, we are confirming it. View your order details."
                  : "Payment confirmed. View your order details."}
              </span>
            </>
          ) : (
            <>
              <b className="font-semibold">Your order {order.reference} is waiting for payment.</b>{" "}
              <span className="text-cream-muted">Open it to finish paying.</span>
            </>
          )}
        </span>
      </span>
      <ArrowRight size={18} className={cn("flex-none", placed ? "text-pine" : "text-ember")} />
    </Link>
  );
}
