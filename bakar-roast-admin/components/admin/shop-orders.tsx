"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  shopAdminCancel,
  shopAdminListOrders,
  shopAdminMarkPayment,
  SHOP_CATERER_DEFAULT,
  type ShopOrderAdmin,
  type ShopOrderStatus,
} from "@/lib/shop-api";
import { formatDateLabel, formatRm, slotLabel } from "@/lib/shop";
import { EmptyState, Skeleton } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { AdminPage, LoadError } from "@/components/admin/admin-page";
import { useAdmin } from "@/components/admin/admin-context";
import { useAdminQuery } from "@/components/admin/use-admin-query";
import { useHouseKitchen } from "@/components/admin/shop-packages";

type Tab = "AWAITING_PAYMENT" | "CONFIRMED";
const TABS: { key: Tab; label: string }[] = [
  { key: "AWAITING_PAYMENT", label: "Awaiting payment" },
  { key: "CONFIRMED", label: "Confirmed" },
];

/** Today in Malaysia, YYYY-MM-DD, to match fulfilment dates. */
export const klToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());

/** Confirmed orders by cooking day, each with a count of every item to prepare that day. */
export function byDay(orders: ShopOrderAdmin[]) {
  const days = new Map<string, ShopOrderAdmin[]>();
  for (const o of orders) days.set(o.fulfilmentDate, [...(days.get(o.fulfilmentDate) ?? []), o]);
  return [...days].map(([date, list]) => {
    const prep = new Map<string, { name: string; caterer: string | null; qty: number }>();
    for (const o of list)
      for (const i of o.items) {
        const key = `${i.caterer ?? ""}|${i.packageName}`;
        const cur = prep.get(key) ?? { name: i.packageName, caterer: i.caterer, qty: 0 };
        cur.qty += i.quantity;
        prep.set(key, cur);
      }
    return { date, orders: list, prep: [...prep.values()] };
  });
}

const STATUS_LABEL: Record<ShopOrderStatus, string> = {
  AWAITING_PAYMENT: "Awaiting payment",
  DEPOSIT_PAID: "Deposit received",
  PAID: "Paid in full",
  CANCELLED: "Cancelled",
};

/**
 * Whether an order line is from our own kitchen (no "cooked by" tag). Orders keep the kitchen
 * name they were placed with, so the name from before any rename counts too.
 */
const isOurs = (caterer: string, house: string) => caterer === house || caterer === SHOP_CATERER_DEFAULT;

function OrderCard({ order, house, onChanged }: { order: ShopOrderAdmin; house: string; onChanged: () => void }) {
  const { run } = useAdmin();
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (label: string, call: (token: string) => Promise<unknown>) => {
    setBusy(label);
    try {
      await run(call);
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const address =
    order.type === "DELIVERY" && order.address
      ? [order.address.line1, order.address.line2, `${order.address.postcode} ${order.address.city}`, order.address.state]
          .filter(Boolean)
          .join(", ")
      : order.pickupArea ?? "Pickup";

  return (
    <div
      className={cn(
        "grid gap-3 rounded-card-sm border p-5",
        order.status === "AWAITING_PAYMENT" && order.customerPaidAt ? "border-ember" : "border-cream-faint",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <b className="font-semibold text-cream">{order.reference}</b>
          {order.status === "AWAITING_PAYMENT" && order.customerPaidAt ? (
            <span className="rounded-full bg-ember px-2.5 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-ink">
              Payment made · confirm
            </span>
          ) : (
            <span className="text-[13px] uppercase tracking-wide text-cream-faint">{STATUS_LABEL[order.status]}</span>
          )}
        </div>
        <span className="text-cream">{formatRm(order.total)}</span>
      </div>

      <div className="grid gap-1 text-[15px] text-cream-muted">
        <span className="text-cream">
          {order.customerName} · {order.customerPhone}
        </span>
        <span>
          {order.type === "DELIVERY" ? "Deliver" : "Pickup"} · {formatDateLabel(order.fulfilmentDate)} ·{" "}
          {slotLabel(order.timeSlot)}
        </span>
        <span>{address}</span>
        <ul className="m-0 grid list-none gap-0.5 p-0">
          {order.items.map((i) => (
            <li key={i.packageKey}>
              {i.quantity}× {i.packageName}
              {i.caterer && !isOurs(i.caterer, house) && <span className="text-cream-faint"> · {i.caterer}</span>}
            </li>
          ))}
        </ul>
        {order.status === "DEPOSIT_PAID" ? (
          <span className="font-semibold text-cream">
            Deposit {formatRm(order.amountDue)} received · balance to collect{" "}
            {formatRm((Math.round((parseFloat(order.total) - parseFloat(order.amountDue)) * 100) / 100).toFixed(2))}
          </span>
        ) : order.status === "PAID" ? (
          <span className="font-semibold text-cream">Paid in full</span>
        ) : (
          <span>
            Pay now: {formatRm(order.amountDue)} ({order.paymentChoice === "FULL" ? "full" : "half"})
          </span>
        )}
      </div>

      {order.status === "AWAITING_PAYMENT" && order.customerPaidAt && (
        <p className="m-0 text-[14px] font-semibold text-ember">
          Customer says they have paid ({new Date(order.customerPaidAt).toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}). Check your bank, then confirm below.
        </p>
      )}

      {order.receipts.length > 0 && (
        <div className="flex flex-wrap gap-2 text-[14px]">
          <span className="text-cream-faint">Receipts:</span>
          {order.receipts.map((r, i) => (
            <a key={r.id} href={r.fileUrl} target="_blank" rel="noreferrer" className="text-cream hover:text-ember">
              #{i + 1}
            </a>
          ))}
        </div>
      )}

      {order.status !== "CANCELLED" && order.status !== "PAID" && (
        <div className="flex flex-wrap gap-2 pt-1">
          {order.status === "AWAITING_PAYMENT" && (
            <Button
              size="sm"
              variant="cream"
              loading={busy === "deposit"}
              loadingLabel="Saving"
              disabled={!!busy}
              onClick={() => act("deposit", (t) => shopAdminMarkPayment(t, order.id, "DEPOSIT"))}
            >
              Deposit received
            </Button>
          )}
          <Button
            size="sm"
            loading={busy === "full"}
            loadingLabel="Saving"
            disabled={!!busy}
            onClick={() => act("full", (t) => shopAdminMarkPayment(t, order.id, "FULL"))}
          >
            {order.status === "DEPOSIT_PAID" ? "Balance received" : "Paid in full"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!!busy}
            onClick={() => {
              if (confirm(`Cancel order ${order.reference}?`)) {
                void act("cancel", (t) => shopAdminCancel(t, order.id));
              }
            }}
          >
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}

export function ShopOrdersScreen() {
  // Home links here with ?tab=confirmed. The admin renders on the client only, so reading the
  // address in the first render is safe.
  const [tab, setTab] = useState<Tab>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "confirmed"
      ? "CONFIRMED"
      : "AWAITING_PAYMENT",
  );
  const { refreshShopToConfirm } = useAdmin();
  const { house } = useHouseKitchen();
  // Both lists load up front, so switching tabs shows orders straight away. A switch then
  // refreshes that tab quietly in the background (the list stays on screen meanwhile).
  const awaiting = useAdminQuery((token) => shopAdminListOrders(token, "AWAITING_PAYMENT"), []);
  const confirmed = useAdminQuery((token) => shopAdminListOrders(token, "CONFIRMED"), []);
  const { data, loading, error, reload } = tab === "CONFIRMED" ? confirmed : awaiting;
  // Confirming a payment moves the order across, so refresh both lists.
  const reloadBoth = () => {
    refreshShopToConfirm();
    void awaiting.reload();
    void confirmed.reload();
  };
  const switchTo = (next: Tab) => {
    if (next === tab) return;
    setTab(next);
    void (next === "CONFIRMED" ? confirmed : awaiting).reload();
  };
  const counts: Record<Tab, number | undefined> = {
    AWAITING_PAYMENT: awaiting.data?.length,
    CONFIRMED: confirmed.data?.length,
  };
  const today = klToday();

  return (
    <AdminPage
      title="Orders"
      eyebrow="Bakar & Roast"
      lead={
        tab === "CONFIRMED"
          ? "Paid orders from today on, by day, with what to prepare. Deposit orders show the balance still to collect."
          : "When a customer taps Payment made, their order shows here first. Check your bank, then confirm the payment."
      }
    >
      <div role="tablist" aria-label="Orders" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => switchTo(t.key)}
            className={cn(
              "inline-flex min-h-11 items-center rounded-full border px-5 font-semibold transition-colors",
              tab === t.key ? "border-cream bg-cream text-ink" : "border-cream-faint text-cream hover:border-ember",
            )}
          >
            {t.label}
            {counts[t.key] !== undefined && (
              <span className={cn("ml-2 tabular-nums", tab === t.key ? "text-ink/60" : "text-cream-faint")}>{counts[t.key]}</span>
            )}
          </button>
        ))}
      </div>

      {error ? (
        <LoadError onRetry={reload} />
      ) : loading && data === undefined ? (
        <div className="grid gap-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : !data || data.length === 0 ? (
        tab === "CONFIRMED" ? (
          <EmptyState title="Nothing confirmed yet">Orders show here, by day, once you confirm their payment.</EmptyState>
        ) : (
          <EmptyState title="No orders waiting">New orders land here as customers place them.</EmptyState>
        )
      ) : tab === "CONFIRMED" ? (
        <div className="grid gap-8">
          {byDay(data).map((day) => (
            <section key={day.date} aria-label={formatDateLabel(day.date)} className="grid gap-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink-line pb-2">
                <h2 className="m-0 text-xl font-semibold text-cream">
                  {day.date === today ? "Today · " : ""}
                  {formatDateLabel(day.date)}
                </h2>
                <span className="text-cream-muted">
                  {day.orders.length} {day.orders.length === 1 ? "order" : "orders"}
                </span>
              </div>
              <div className="grid gap-2 rounded-card-sm bg-ink-raised p-4">
                <span className="type-eyebrow text-cream-faint">To prepare</span>
                <ul className="m-0 grid list-none gap-1 p-0 sm:grid-cols-2">
                  {day.prep.map((it) => (
                    <li key={`${it.caterer}|${it.name}`} className="flex gap-2 text-cream">
                      <b className="min-w-[2.5ch] tabular-nums">{it.qty}×</b>
                      <span>
                        {it.name}
                        {it.caterer && !isOurs(it.caterer, house) && (
                          <span className="text-cream-faint"> · {it.caterer}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              {day.orders.map((o) => (
                <OrderCard key={o.id} order={o} house={house} onChanged={reloadBoth} />
              ))}
            </section>
          ))}
        </div>
      ) : (
        <div className="grid gap-3">
          {/* Orders the customer says are paid come first: they are the ones to check. */}
          {[...data]
            .sort((a, b) => Number(!!b.customerPaidAt && b.status === "AWAITING_PAYMENT") - Number(!!a.customerPaidAt && a.status === "AWAITING_PAYMENT"))
            .map((o) => (
              <OrderCard key={o.id} order={o} house={house} onChanged={reloadBoth} />
            ))}
        </div>
      )}
    </AdminPage>
  );
}
