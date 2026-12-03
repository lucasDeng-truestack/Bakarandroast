"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, Expand, Landmark, MessageCircle, QrCode } from "lucide-react";
import { Container } from "@/components/ui/band";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/headline";
import { Banner } from "@/components/ui/banner";
import { cn } from "@/lib/utils";
import { markShopOrderPaid, type ShopOrderPage } from "@/lib/shop-api";
import { imageSrc } from "@/lib/catering-api";
import { formatRm, thanksPath } from "@/lib/shop";
import { Modal } from "@/components/shop/modal";
import { OrderSteps } from "@/components/shop/order-steps";
import { CopyRow, KeepOrder, OrderSummary, useOrderLinks } from "@/components/shop/order-parts";
import { SLOT_GONE_CODES, SlotHold } from "@/components/shop/slot-hold";
import { ApiError } from "@/lib/api";

type Method = "QR" | "BANK";

/**
 * Step 3 of ordering: pay. The customer picks how to pay (QR or bank transfer, whichever the
 * owner has set up) and sees only that one, pays in their banking app, then taps "Payment made".
 * That records the claim (the order stays "awaiting payment" until the owner confirms the money)
 * and moves them to the thank-you page. The page only shows while the order is unpaid and
 * unclaimed; app/order/[token]/page.tsx sends anything else to the thank-you page.
 */
export function OrderStatus({ initialOrder }: { initialOrder: ShopOrderPage }) {
  const router = useRouter();
  const [order, setOrder] = useState(initialOrder);
  const { linkCopied, copyLink, messageUs } = useOrderLinks(order.reference);

  // Where to pay: whatever the owner saved in the admin. Any part of it can be missing.
  const pay = order.payment;
  const qrSrc = imageSrc(pay.qrUrl);
  const hasBank = !!pay.accountNumber;
  const methods: Method[] = [...(qrSrc ? (["QR"] as const) : []), ...(hasBank ? (["BANK"] as const) : [])];
  // With a single way to pay there is nothing to choose: show it straight away.
  const [picked, setPicked] = useState<Method | null>(methods.length === 1 ? methods[0] : null);
  const method = picked && methods.includes(picked) ? picked : null;
  const [qrOpen, setQrOpen] = useState(false);

  const [marking, setMarking] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);
  // Set when the time slot has gone: the page then asks for another date and time.
  const [slotTaken, setSlotTaken] = useState<string | null>(null);
  // "Payment made" was refused because the slot had gone: once a new time is saved, it is sent
  // again by itself, so the claim (and the owner's alert) is never lost.
  const [claimWaiting, setClaimWaiting] = useState(false);
  async function paymentMade() {
    setMarking(true);
    setMarkError(null);
    try {
      await markShopOrderPaid(order.accessToken);
      router.push(thanksPath(order.accessToken));
    } catch (err) {
      if (err instanceof ApiError && err.code && SLOT_GONE_CODES.has(err.code)) {
        setClaimWaiting(true);
        setSlotTaken(err.message);
        requestAnimationFrame(() =>
          document.getElementById("pick-another-time")?.scrollIntoView({ behavior: "smooth", block: "start" }),
        );
      } else {
        setMarkError(err instanceof Error ? err.message : "Could not save that. Please try again.");
      }
      setMarking(false);
    }
  }

  const firstName = order.customerName.split(" ")[0];
  const doneButton = (block: boolean) => (
    <Button onClick={() => void paymentMade()} loading={marking} loadingLabel="One moment" chip={false} block={block}>
      Payment made
    </Button>
  );

  return (
    <Container className="grid max-w-[1200px] gap-6 pb-44 sm:gap-8 lg:pb-24 [&>*]:min-w-0">
      <OrderSteps current={3} />

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10 [&>*]:min-w-0">
        <div className="grid content-start gap-8 [&>*]:min-w-0">
          <div className="grid gap-2">
            <Eyebrow>Order {order.reference}</Eyebrow>
            <h1 className="display-sm m-0 text-cream">Pay to place your order</h1>
            <p className="m-0 text-cream-muted">
              Almost there, {firstName}. Pay {formatRm(order.amountDue)}
              {order.paymentChoice === "FULL" ? " (the full total)" : " (half now, the rest later)"}, then tap
              &ldquo;Payment made&rdquo;.
            </p>
            <p className="m-0 text-[14px] text-cream-muted">
              Switching to your banking app is fine. This page stays saved to its link.
            </p>
            {order.addOnTo ? (
              <p className="m-0 text-cream-muted">
                Extra items for order <b className="text-cream">{order.addOnTo.reference}</b>, on the same date and time.
              </p>
            ) : (
              <SlotHold
                order={order}
                onOrder={setOrder}
                taken={slotTaken}
                onTaken={setSlotTaken}
                onMoved={() => {
                  if (claimWaiting) {
                    setClaimWaiting(false);
                    void paymentMade();
                  }
                }}
              />
            )}
            <div className="flex flex-wrap items-center gap-x-5 text-[15px]">
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-cream underline underline-offset-4 hover:text-ember"
              >
                <Copy aria-hidden size={14} />
                {linkCopied ? "Link copied" : "Copy order link"}
              </button>
              <button
                type="button"
                onClick={messageUs}
                className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-cream underline underline-offset-4 hover:text-ember"
              >
                <MessageCircle aria-hidden size={14} />
                Message us
              </button>
            </div>
          </div>

          {methods.length === 0 ? (
            <Banner tone="error" title="Payment details are not on this page yet">
              <span className="flex flex-wrap items-center gap-x-4">
                <span>Message us and we will send you where to pay.</span>
                <button type="button" onClick={messageUs} className="font-semibold text-cream underline">
                  Message us on WhatsApp
                </button>
              </span>
            </Banner>
          ) : (
            <section className="grid gap-4">
              {methods.length > 1 && (
                <>
                  <h2 className="m-0 text-lg font-semibold text-cream">How would you like to pay?</h2>
                  <div role="radiogroup" aria-label="How to pay" className="grid grid-cols-2 gap-3">
                    {(
                      [
                        { m: "QR", label: "Scan QR", sub: "DuitNow or your bank's app", Icon: QrCode },
                        { m: "BANK", label: "Bank transfer", sub: "To our account", Icon: Landmark },
                      ] as const
                    ).map(({ m, label, sub, Icon }) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={method === m}
                        onClick={() => setPicked(m)}
                        className={cn(
                          "grid gap-2 rounded-card-sm border px-4 py-4 text-left transition-colors sm:px-5",
                          method === m ? "border-ember bg-ember/10" : "border-cream-faint hover:border-cream",
                        )}
                      >
                        <Icon aria-hidden size={24} strokeWidth={1.5} className="text-ember" />
                        <span className="grid gap-0.5">
                          <span className="font-semibold text-cream">{label}</span>
                          <span className="text-[14px] text-cream-muted">{sub}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {method === "QR" && qrSrc && (
                <div className="grid justify-items-center gap-4 rounded-card-sm border border-cream-faint p-5">
                  <button
                    type="button"
                    onClick={() => setQrOpen(true)}
                    aria-label="Show the payment QR full size"
                    className="relative rounded-card-sm transition-transform hover:scale-[1.02]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- an owner upload, from any storage host */}
                    <img
                      src={qrSrc}
                      alt="QR code to pay Bakar & Roast"
                      width={260}
                      height={260}
                      className="h-[min(260px,60vw)] w-[min(260px,60vw)] rounded-card-sm bg-white object-contain p-2"
                    />
                    <span className="absolute bottom-2 right-2 grid h-9 w-9 place-items-center rounded-full bg-ink text-cream shadow">
                      <Expand aria-hidden size={16} />
                    </span>
                  </button>
                  <p className="m-0 max-w-[44ch] text-center text-[15px] text-cream-muted">
                    Scan with your banking app. Paying on this phone? Save the QR, then use &ldquo;scan from
                    gallery&rdquo; in your banking app.
                  </p>
                  <a
                    href={qrSrc}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-cream underline hover:text-ember"
                  >
                    <Download aria-hidden size={15} /> Save the QR
                  </a>
                </div>
              )}

              {method === "BANK" && (
                <div className="grid rounded-card-sm border border-cream-faint p-4 sm:p-5">
                  <CopyRow label="Amount" value={formatRm(order.amountDue)} />
                  {pay.bankName && <CopyRow label="Bank" value={pay.bankName} />}
                  {pay.accountName && <CopyRow label="Account name" value={pay.accountName} />}
                  {pay.accountNumber && <CopyRow label="Account number" value={pay.accountNumber} />}
                  <CopyRow label="Transfer reference" value={order.reference} />
                </div>
              )}

              {method && (
                <p className="m-0 text-[14px] text-cream-muted">
                  Put <b className="text-cream">{order.reference}</b> in your bank&apos;s reference or recipient note, so
                  we can match the payment to your order.
                </p>
              )}
            </section>
          )}
        </div>

        {/* Side panel: what to pay and the one thing to do next, in view on a wide screen. */}
        <aside className="grid content-start gap-4 lg:sticky lg:top-28">
          <section className="grid gap-4 rounded-card-sm border border-ember p-5">
            <div className="grid gap-1">
              <span className="type-eyebrow text-cream-faint">To pay now</span>
              <b className="display-sm text-cream">{formatRm(order.amountDue)}</b>
              <span className="text-[14px] text-cream-muted">Reference {order.reference}</span>
            </div>
            <div className="max-lg:hidden">{doneButton(true)}</div>
            <p className="m-0 text-[14px] text-cream-muted">
              Tap &ldquo;Payment made&rdquo; once you have paid. We check the payment and confirm your order on WhatsApp.
            </p>
            {markError && <Banner tone="error" title={markError} />}
          </section>
          <OrderSummary order={order} />
          <KeepOrder order={order} onOrder={setOrder} />
        </aside>
      </div>

      {/* Phone: the one action stays in reach without scrolling. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-line bg-ink/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-[640px] grid-cols-[1fr_auto] items-center gap-3">
          <div className="grid">
            <span className="text-[13px] uppercase tracking-wide text-cream-faint">Pay now</span>
            <b className="text-lg font-semibold text-cream">{formatRm(order.amountDue)}</b>
          </div>
          {doneButton(false)}
        </div>
      </div>

      {qrSrc && (
        <Modal open={qrOpen} onClose={() => setQrOpen(false)} eyebrow={`Pay ${formatRm(order.amountDue)}`} title="Scan to pay">
          {/* eslint-disable-next-line @next/next/no-img-element -- an owner upload, from any storage host */}
          <img
            src={qrSrc}
            alt="QR code to pay Bakar & Roast, full size"
            className="mx-auto max-h-[60dvh] w-full max-w-[420px] rounded-card-sm bg-white object-contain p-3"
          />
          <p className="m-0 text-[15px] text-cream-muted">
            Put <b className="text-cream">{order.reference}</b> as the reference.
          </p>
        </Modal>
      )}
    </Container>
  );
}
