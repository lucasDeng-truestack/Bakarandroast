"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, Copy, ReceiptText, UserRound } from "lucide-react";
import { useCustomer } from "@/components/account/use-customer";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { claimShopOrder, type ShopOrderPage } from "@/lib/shop-api";
import { formatDateLabel, formatRm, lineTotal, slotLabel } from "@/lib/shop";
import { waLink } from "@/lib/content";

/** A label, a value, and a Copy button. */
export function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 border-b border-ink-line py-2.5 last:border-b-0">
      <div className="grid min-w-0">
        <span className="text-[13px] uppercase tracking-wide text-cream-faint">{label}</span>
        <span className="font-semibold text-cream [overflow-wrap:anywhere]">{value}</span>
      </div>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            /* clipboard blocked: the value is visible to copy by hand */
          }
        }}
        className="flex shrink-0 items-center gap-1.5 rounded-full border border-cream-faint px-3 py-1.5 text-[14px] text-cream hover:border-ember"
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

/** Copy this page's link, and open a WhatsApp chat about the order. Built on click (window). */
export function useOrderLinks(reference: string) {
  const [linkCopied, setLinkCopied] = useState(false);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch {
      /* clipboard blocked: the URL is in the address bar to copy by hand */
    }
  }
  function messageUs() {
    const href = waLink(`Hi Bakar & Roast, about my order ${reference}: ${window.location.href}`);
    window.open(href, "_blank", "noopener,noreferrer");
  }
  return { linkCopied, copyLink, messageUs };
}

/** What was ordered, the money, when, and where. Used on the pay page and the thank-you page. */
export function OrderSummary({ order, title = "Your order" }: { order: ShopOrderPage; title?: string }) {
  const showCaterer = new Set(order.items.map((i) => i.caterer ?? "")).size > 1;
  const deposit = order.paymentChoice === "DEPOSIT";
  const balance = (Math.round((parseFloat(order.total) - parseFloat(order.amountDue)) * 100) / 100).toFixed(2);
  return (
    <section className="grid gap-4 rounded-card-sm border border-cream-faint p-5">
      <h2 className="type-eyebrow m-0 text-cream-faint">{title}</h2>
      <ul className="m-0 grid list-none gap-2.5 p-0">
        {order.items.map((it) => (
          <li key={it.packageKey} className="flex items-start justify-between gap-3">
            <span className="grid">
              <span className="text-cream">
                {it.quantity} × {it.packageName}
              </span>
              {showCaterer && it.caterer && <span className="text-[14px] text-cream-faint">{it.caterer}</span>}
            </span>
            <span className="shrink-0 text-cream-muted">{formatRm(lineTotal(it.unitPrice, it.quantity))}</span>
          </li>
        ))}
      </ul>
      <div className="grid gap-1.5 border-t border-ink-line pt-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-cream">Total</span>
          <span className="font-semibold text-cream">{formatRm(order.total)}</span>
        </div>
        {deposit && (
          <>
            <div className="flex items-center justify-between text-[15px] text-cream-muted">
              <span>Half paid now</span>
              <span>{formatRm(order.amountDue)}</span>
            </div>
            <div className="flex items-center justify-between text-[15px] text-cream-muted">
              <span>Balance later</span>
              <span>{formatRm(balance)}</span>
            </div>
          </>
        )}
      </div>
      <dl className="m-0 grid gap-1.5 text-[15px]">
        <div className="flex justify-between gap-3">
          <dt className="text-cream-faint">When</dt>
          <dd className="m-0 text-right text-cream">
            {formatDateLabel(order.fulfilmentDate)} · {slotLabel(order.timeSlot)}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-cream-faint">{order.type === "DELIVERY" ? "Deliver to" : "Pickup"}</dt>
          <dd className="m-0 max-w-[65%] text-right text-cream">
            {order.type === "DELIVERY" && order.address
              ? [order.address.line1, order.address.line2, `${order.address.postcode} ${order.address.city}`, order.address.state]
                  .filter(Boolean)
                  .join(", ")
              : (order.pickupAddress ?? order.pickupArea ?? "")}
          </dd>
        </div>
      </dl>
      {order.type === "DELIVERY" && (
        <p className="m-0 text-[14px] text-cream-muted">The delivery fee is arranged on WhatsApp and is not in this total.</p>
      )}
    </section>
  );
}

/**
 * Keep this order: sign in (or save, when signed in) so it shows in My orders on any device.
 * Coming back from sign-in with ?save=1 saves it at once.
 */
export function KeepOrder({ order, onOrder }: { order: ShopOrderPage; onOrder: (o: ShopOrderPage) => void }) {
  const customer = useCustomer();
  const pathname = usePathname() ?? `/order/${order.accessToken}`;
  const [saving, setSaving] = useState(false);
  const [saveNote, setSaveNote] = useState<string | null>(null);

  async function saveToAccount() {
    if (customer.status !== "signed-in") return;
    setSaving(true);
    setSaveNote(null);
    try {
      onOrder(await claimShopOrder(order.accessToken, customer.token));
    } catch (err) {
      setSaveNote(err instanceof Error ? err.message : "Could not save it just now. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const autoSave = useRef(false);
  useEffect(() => {
    if (customer.status !== "signed-in" || order.inAccount || autoSave.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("save") !== "1") return;
    autoSave.current = true;
    url.searchParams.delete("save");
    window.history.replaceState(null, "", url.pathname + url.search);
    void saveToAccount();
    // saveToAccount reads the latest customer and order; run once per sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer.status, order.inAccount]);

  if (customer.status === "loading") return null;
  return (
    <section className="grid gap-3 rounded-card-sm border border-cream-faint p-5">
      {order.inAccount ? (
        <p className="m-0 flex items-start gap-2 text-[15px] text-cream">
          <ReceiptText aria-hidden size={18} className="mt-0.5 flex-none text-ember" />
          <span>
            Saved to your account.{" "}
            {customer.status === "signed-in" && (
              <Link href="/account" className="font-semibold text-cream underline hover:text-ember">
                My orders
              </Link>
            )}
          </span>
        </p>
      ) : customer.status === "signed-in" ? (
        <>
          <div className="grid gap-1">
            <b className="text-cream">Keep this order</b>
            <span className="text-[14px] text-cream-muted">Save it to {customer.email} to find it in My orders.</span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void saveToAccount()} loading={saving} loadingLabel="Saving" block>
            Save to my account
          </Button>
        </>
      ) : (
        <>
          <div className="grid gap-1">
            <b className="text-cream">Keep this order</b>
            <span className="text-[14px] text-cream-muted">
              Sign in to save it to My orders and see it on any device. No password: we email you a code.
            </span>
          </div>
          <Button variant="ghost" size="sm" href={`/account?next=${encodeURIComponent(`${pathname}?save=1`)}`} block>
            <span className="inline-flex items-center gap-2">
              <UserRound aria-hidden size={16} />
              Sign in to save it
            </span>
          </Button>
        </>
      )}
      {saveNote && <Banner tone="error" title={saveNote} />}
    </section>
  );
}
