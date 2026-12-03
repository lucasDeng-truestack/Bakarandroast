"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BadgeCheck, Copy, MapPin, MessageCircle, Plus, ReceiptText, Truck } from "lucide-react";
import { Container } from "@/components/ui/band";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/headline";
import { Banner } from "@/components/ui/banner";
import { cn } from "@/lib/utils";
import type { ShopOrderPage } from "@/lib/shop-api";
import { forgetLastOrder, formatDateLabel, formatRm, orderPath, slotLabel, thanksPath } from "@/lib/shop";
import { isFestive } from "@/lib/season";
import { waLink } from "@/lib/content";
import { FestiveChip } from "@/components/festive";
import { KeepOrder, OrderSummary, useOrderLinks } from "@/components/shop/order-parts";

/**
 * The page after "Payment made": thanks, where the order stands, what was ordered, and how the
 * customer gets it. A pickup order shows the full pickup address here (it is not shared before
 * the customer has paid). The order link always opens here once the customer has paid.
 */
export function OrderThanks({ initialOrder }: { initialOrder: ShopOrderPage }) {
  const [order, setOrder] = useState(initialOrder);
  const { linkCopied, copyLink, messageUs } = useOrderLinks(order.reference);
  const festive = useMemo(() => isFestive(), []);

  // Paid for: the order page no longer needs to offer "continue your order".
  useEffect(() => forgetLastOrder(order.accessToken), [order.accessToken]);

  const firstName = order.customerName.split(" ")[0];
  const cancelled = order.status === "CANCELLED";
  const confirmed = order.status === "DEPOSIT_PAID" || order.status === "PAID";
  // Still being checked: the last step is sending us the transfer receipt on WhatsApp.
  const awaiting = !cancelled && !confirmed;
  const receiptLink = waLink(
    `Hi Bakar & Roast, here is my payment receipt for order ${order.reference} (${formatRm(order.amountDue)}).`,
  );
  const status = cancelled
    ? { label: "Cancelled", tone: "off" as const }
    : order.status === "PAID"
      ? { label: "Paid in full", tone: "done" as const }
      : order.status === "DEPOSIT_PAID"
        ? { label: "Deposit received", tone: "done" as const }
        : { label: "Confirming payment", tone: "wait" as const };

  const when = `${formatDateLabel(order.fulfilmentDate)} · ${slotLabel(order.timeSlot)}`;
  const pickupAddress = order.pickupAddress;
  const mapsUrl = pickupAddress
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pickupAddress)}`
    : null;

  // Extra items go onto the original order (an add-on's own link adds to its original too).
  const rootToken = order.addOnTo?.accessToken ?? order.accessToken;

  return (
    <Container className="grid max-w-[1200px] gap-6 pb-24 sm:gap-8 [&>*]:min-w-0">
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10 [&>*]:min-w-0">
        <div className="grid content-start gap-8 [&>*]:min-w-0">
          <div className="grid gap-3">
            <Eyebrow>Order {order.reference}</Eyebrow>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="display-md m-0 text-cream">
                {cancelled ? `Order cancelled` : `Thank you, ${firstName}!`}
              </h1>
              <span
                className={cn(
                  "rounded-full px-3 py-1 text-[13px] font-semibold uppercase tracking-wide",
                  status.tone === "wait" && "bg-ember/15 text-ember",
                  status.tone === "done" && "bg-ember text-ink",
                  status.tone === "off" && "bg-ink-line text-cream-muted",
                )}
              >
                {status.label}
              </span>
            </div>
            {cancelled ? (
              <Banner tone="error" title="This order was cancelled">
                Message us if that is not right.
              </Banner>
            ) : (
              <p className="m-0 flex max-w-[60ch] gap-2 text-cream">
                <BadgeCheck aria-hidden size={20} className="mt-0.5 flex-none text-ember" />
                <span>
                  {confirmed
                    ? "Your payment is confirmed and your order is in. We will be in touch on WhatsApp before the day."
                    : "Thanks for your order. We are checking your payment and will confirm by WhatsApp and email."}
                </span>
              </p>
            )}
            {order.addOnTo && (
              <p className="m-0 text-cream-muted">
                Extra items for order{" "}
                <Link href={thanksPath(order.addOnTo.accessToken)} className="font-semibold text-cream underline underline-offset-4 hover:text-ember">
                  {order.addOnTo.reference}
                </Link>
                , on the same date and time.
              </p>
            )}
            {festive && !cancelled && <FestiveChip>Merry Christmas from all of us at Bakar &amp; Roast</FestiveChip>}
            <div className="flex flex-wrap items-center gap-x-5 text-[15px]">
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-cream underline underline-offset-4 hover:text-ember"
              >
                <Copy aria-hidden size={14} />
                {linkCopied ? "Link copied" : "Copy order link"}
              </button>
              {!awaiting && (
                <button
                  type="button"
                  onClick={messageUs}
                  className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-cream underline underline-offset-4 hover:text-ember"
                >
                  <MessageCircle aria-hidden size={14} />
                  Message us
                </button>
              )}
            </div>
          </div>

          {awaiting && (
            <section className="grid gap-4 rounded-card-md border border-ember p-5 sm:p-6">
              <div className="grid gap-1">
                <span className="type-eyebrow text-ember">Last step</span>
                <h2 className="m-0 flex items-center gap-2 text-lg font-semibold text-cream">
                  <ReceiptText aria-hidden size={20} className="flex-none text-ember" />
                  Send us your receipt on WhatsApp
                </h2>
                <p className="m-0 max-w-[60ch] text-cream-muted">
                  Your order is received. Tap below to open WhatsApp with your order reference filled in, then attach
                  the receipt or screenshot of your transfer and send it. We confirm as soon as we see it.
                </p>
              </div>
              <Button href={receiptLink} target="_blank" rel="noreferrer" className="w-fit">
                <span className="inline-flex items-center gap-2">
                  <MessageCircle aria-hidden size={18} />
                  WhatsApp the receipt
                </span>
              </Button>
            </section>
          )}

          {!cancelled && (
            <section className="grid gap-4 rounded-card-md border border-cream-faint p-5 sm:p-6">
              {order.type === "PICKUP" ? (
                <>
                  <h2 className="m-0 flex items-center gap-2 text-lg font-semibold text-cream">
                    <MapPin aria-hidden size={20} className="text-ember" />
                    Pickup
                  </h2>
                  <dl className="m-0 grid gap-3">
                    <div className="grid gap-0.5">
                      <dt className="text-[13px] uppercase tracking-wide text-cream-faint">When</dt>
                      <dd className="m-0 font-semibold text-cream">{when}</dd>
                    </div>
                    <div className="grid gap-0.5">
                      <dt className="text-[13px] uppercase tracking-wide text-cream-faint">Where</dt>
                      <dd className="m-0 whitespace-pre-line font-semibold text-cream">
                        {pickupAddress ?? order.pickupArea}
                      </dd>
                    </div>
                  </dl>
                  {mapsUrl ? (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-cream-faint px-5 font-semibold text-cream no-underline hover:border-ember hover:text-ember"
                    >
                      <MapPin aria-hidden size={16} />
                      Open in Google Maps
                    </a>
                  ) : (
                    <p className="m-0 text-[15px] text-cream-muted">We will WhatsApp you the exact address.</p>
                  )}
                </>
              ) : (
                <>
                  <h2 className="m-0 flex items-center gap-2 text-lg font-semibold text-cream">
                    <Truck aria-hidden size={20} className="text-ember" />
                    Delivery
                  </h2>
                  <dl className="m-0 grid gap-3">
                    <div className="grid gap-0.5">
                      <dt className="text-[13px] uppercase tracking-wide text-cream-faint">When</dt>
                      <dd className="m-0 font-semibold text-cream">{when}</dd>
                    </div>
                    {order.address && (
                      <div className="grid gap-0.5">
                        <dt className="text-[13px] uppercase tracking-wide text-cream-faint">To</dt>
                        <dd className="m-0 font-semibold text-cream">
                          {[order.address.line1, order.address.line2, `${order.address.postcode} ${order.address.city}`, order.address.state]
                            .filter(Boolean)
                            .join(", ")}
                        </dd>
                        {order.address.notes && <dd className="m-0 text-[15px] text-cream-muted">{order.address.notes}</dd>}
                      </div>
                    )}
                  </dl>
                  <p className="m-0 text-[15px] text-cream-muted">We will WhatsApp you the delivery fee before the day.</p>
                </>
              )}
            </section>
          )}

          {!cancelled && (order.canAddMore || order.addOns.length > 0) && (
            <section className="grid gap-4 rounded-card-md border border-cream-faint p-5 sm:p-6">
              <div className="grid gap-1">
                <h2 className="m-0 text-lg font-semibold text-cream">Want to add more?</h2>
                <p className="m-0 max-w-[60ch] text-cream-muted">
                  {order.canAddMore
                    ? "Add extra items to this order. They come on the same date and time, and you pay only for the extras."
                    : "It is too close to the day to add more online. Message us on WhatsApp and we will help."}
                </p>
              </div>
              {order.addOns.length > 0 && (
                <ul className="m-0 grid list-none gap-2 p-0">
                  {order.addOns.map((a) => {
                    const unpaid = a.status === "AWAITING_PAYMENT" && !a.customerPaid;
                    const label =
                      a.status === "CANCELLED"
                        ? "Cancelled"
                        : a.status === "PAID"
                          ? "Paid in full"
                          : a.status === "DEPOSIT_PAID"
                            ? "Deposit received"
                            : unpaid
                              ? "Not paid yet"
                              : "Confirming payment";
                    return (
                      <li key={a.reference}>
                        <Link
                          href={unpaid ? orderPath(a.accessToken) : thanksPath(a.accessToken)}
                          className="flex items-center justify-between gap-3 rounded-card-sm border border-cream-faint px-4 py-3 text-cream no-underline hover:border-ember"
                        >
                          <span className="grid">
                            <span className="font-semibold">Add-on {a.reference}</span>
                            <span className="text-[14px] text-cream-muted">
                              {formatRm(a.total)} · {label}
                            </span>
                          </span>
                          <span className="text-[14px] font-semibold text-ember">{unpaid ? "Pay now" : "View"}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              {order.canAddMore && (
                <Button href={`${orderPath(rootToken)}/add`} variant="cream" className="w-fit">
                  <span className="inline-flex items-center gap-2">
                    <Plus aria-hidden size={18} />
                    Add more to this order
                  </span>
                </Button>
              )}
            </section>
          )}

          <section className="grid gap-3 rounded-card-md border border-cream-faint p-5 sm:p-6">
            <h2 className="m-0 text-lg font-semibold text-cream">Your details</h2>
            <dl className="m-0 grid gap-2 text-[16px] sm:grid-cols-3">
              <div className="grid gap-0.5">
                <dt className="text-[13px] uppercase tracking-wide text-cream-faint">Name</dt>
                <dd className="m-0 text-cream">{order.customerName}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-[13px] uppercase tracking-wide text-cream-faint">Phone</dt>
                <dd className="m-0 text-cream">{order.customerPhone}</dd>
              </div>
              {order.customerEmail && (
                <div className="grid gap-0.5">
                  <dt className="text-[13px] uppercase tracking-wide text-cream-faint">Email</dt>
                  <dd className="m-0 text-cream [overflow-wrap:anywhere]">{order.customerEmail}</dd>
                </div>
              )}
            </dl>
          </section>

          {/* With "Add more to this order" on the page, a second order button would read the same. */}
          <div className="flex flex-wrap gap-3">
            {!order.canAddMore && (
              <Button href="/order" variant="cream">
                Start a new order
              </Button>
            )}
            <Button href="/" variant="ghost">
              Back to home
            </Button>
          </div>
        </div>

        <aside className="grid content-start gap-4 lg:sticky lg:top-28">
          <div className="grid gap-1 rounded-card-sm border border-ember p-5">
            <span className="type-eyebrow text-cream-faint">{confirmed ? "Paid" : "Payment sent"}</span>
            <b className="display-sm text-cream">{formatRm(order.amountDue)}</b>
            <span className="text-[14px] text-cream-muted">Reference {order.reference}</span>
          </div>
          <OrderSummary order={order} title="What you ordered" />
          <KeepOrder order={order} onOrder={setOrder} />
        </aside>
      </div>
    </Container>
  );
}
