"use client";

import { useState, type ReactNode } from "react";
import { CalendarClock, CircleCheck, MapPin, MessageCircle, Phone, Plus, Search, ShoppingBag, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  shopAdminCancel,
  shopAdminListOrders,
  shopAdminMarkPayment,
  shopAdminMarkRefunded,
  shopAdminSetCompleted,
  SHOP_CATERER_DEFAULT,
  type ShopOrderAdmin,
} from "@/lib/shop-api";
import { formatDateLabel, formatRm, slotLabel } from "@/lib/shop";
import { firstName, waNumber } from "@/lib/admin";
import { isSessionGone } from "@/lib/admin-session";
import { Banner, EmptyState, Skeleton } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { AdminPage, describeError, LoadError } from "@/components/admin/admin-page";
import { useAdmin } from "@/components/admin/admin-context";
import type { Notice } from "@/components/admin/bun-theory/order-parts";
import { useAdminQuery } from "@/components/admin/use-admin-query";
import { useHouseKitchen } from "@/components/admin/shop-packages";
import { OrderEditor } from "@/components/admin/shop-order-edit";

type Tab = "AWAITING_PAYMENT" | "CONFIRMED" | "COMPLETED";
const TABS: { key: Tab; label: string }[] = [
  { key: "AWAITING_PAYMENT", label: "Pending confirmation" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "COMPLETED", label: "Completed" },
];

/** Today in Malaysia, YYYY-MM-DD, to match fulfilment dates. */
export const klToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());

/** Each add-on right after the order it adds to (or where that order would be). */
export function withAddOnsAfter(orders: ShopOrderAdmin[]): ShopOrderAdmin[] {
  const rootOf = (o: ShopOrderAdmin) => o.addOnTo?.reference ?? o.reference;
  const firstAt = new Map<string, number>();
  orders.forEach((o, i) => {
    if (!firstAt.has(rootOf(o))) firstAt.set(rootOf(o), i);
  });
  return orders
    .map((o, i) => ({ o, i }))
    .sort(
      (a, b) =>
        firstAt.get(rootOf(a.o))! - firstAt.get(rootOf(b.o))! ||
        Number(!!a.o.addOnTo) - Number(!!b.o.addOnTo) ||
        a.i - b.i,
    )
    .map(({ o }) => o);
}

/**
 * What one of an item is made of, for the kitchen: its "what's included" lines, then the lines of
 * its description (the same line is shown once). Empty when the order kept neither.
 */
function contentsOf(i: { includes?: string[]; description?: string }): string[] {
  const clean = (lines: string[]) => lines.map((l) => l.trim()).filter(Boolean);
  const included = clean(i.includes ?? []);
  const seen = new Set(included.map((l) => l.toLowerCase()));
  return [...included, ...clean((i.description ?? "").split("\n")).filter((l) => !seen.has(l.toLowerCase()))];
}

export type PrepLine = { name: string; caterer: string | null; qty: number; contents: string[] };

/** The contents under a "To prepare" line. Each line is for one of the item, as the menu lists it. */
export function PrepContents({ item }: { item: PrepLine }) {
  if (!item.contents.length) return null;
  return (
    <ul className="m-0 mt-1 grid list-none gap-0.5 p-0 text-[14px] font-normal text-cream-muted" aria-label={`In each ${item.name}`}>
      {item.contents.map((line, n) => (
        <li key={n} className="[overflow-wrap:anywhere]">
          {line}
        </li>
      ))}
    </ul>
  );
}

/**
 * Confirmed orders by cooking day, each with a count of every item to prepare that day and what
 * goes into one of it. Add-ons are orders of their own on the same day, so their items count too.
 */
export function byDay(orders: ShopOrderAdmin[]) {
  const days = new Map<string, ShopOrderAdmin[]>();
  for (const o of withAddOnsAfter(orders)) days.set(o.fulfilmentDate, [...(days.get(o.fulfilmentDate) ?? []), o]);
  return [...days].map(([date, list]) => {
    const prep = new Map<string, PrepLine>();
    for (const o of list)
      for (const i of o.items) {
        const key = `${i.caterer ?? ""}|${i.packageName}`;
        const cur = prep.get(key) ?? { name: i.packageName, caterer: i.caterer, qty: 0, contents: [] };
        cur.qty += i.quantity;
        // Orders copy the contents when placed; after a menu edit, the earliest order's copy shows.
        if (!cur.contents.length) cur.contents = contentsOf(i);
        prep.set(key, cur);
      }
    return { date, orders: list, prep: [...prep.values()] };
  });
}

/**
 * Whether an order line is from our own kitchen (no "cooked by" tag). Orders keep the kitchen
 * name they were placed with, so the name from before any rename counts too.
 */
const isOurs = (caterer: string, house: string) => caterer === house || caterer === SHOP_CATERER_DEFAULT;

/** What an edit left to give back: money received above the order's new total. */
const refundDue = (o: ShopOrderAdmin) =>
  o.status === "PAID" ? Math.max(0, Math.round((parseFloat(o.amountReceived) - parseFloat(o.total)) * 100) / 100) : 0;

/** The first payment is exactly half the total (not an amount an edit left behind). */
const isHalf = (o: ShopOrderAdmin) => Math.abs(parseFloat(o.total) / 2 - parseFloat(o.amountDue)) < 0.006;

/** What a deposit order still owes, as a 2dp decimal string. */
const balanceOf = (o: ShopOrderAdmin) => (Math.round((parseFloat(o.total) - parseFloat(o.amountDue)) * 100) / 100).toFixed(2);

const claimed = (o: ShopOrderAdmin) => o.status === "AWAITING_PAYMENT" && !!o.customerPaidAt;

/** Name, phone (digits only, so 012-345 matches 012345) or reference. */
function matches(o: ShopOrderAdmin, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, "");
  return (
    o.customerName.toLowerCase().includes(q) ||
    o.reference.toLowerCase().includes(q) ||
    !!o.addOnTo?.reference.toLowerCase().includes(q) ||
    (digits.length >= 3 && o.customerPhone.replace(/\D/g, "").includes(digits))
  );
}

function Row({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span aria-hidden className="mt-[3px] flex-none text-cream-faint">
        {icon}
      </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}

const CONTACT =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-cream-faint px-4 font-semibold text-cream no-underline transition-colors hover:border-ember";

function OrderCard({
  order,
  house,
  onChanged,
  onNotice,
}: {
  order: ShopOrderAdmin;
  house: string;
  onChanged: () => void;
  onNotice: (n: Notice) => void;
}) {
  const { run } = useAdmin();
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [editing, setEditing] = useState(false);

  const act = async (label: string, done: string, call: (token: string) => Promise<unknown>) => {
    setBusy(label);
    onNotice(null);
    try {
      await run(call);
      onNotice({ tone: "ok", title: done });
      onChanged();
      return true;
    } catch (err) {
      if (!isSessionGone(err)) onNotice({ tone: "error", ...describeError(err) });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const hot = claimed(order);
  const paid = order.status === "DEPOSIT_PAID" || order.status === "PAID";
  const owing = order.status === "DEPOSIT_PAID" ? parseFloat(balanceOf(order)) : 0;
  // A first payment that is not the total: the customer's own choice (half), or what they had
  // sent before an edit changed the total (it can then be more than the new total).
  const half = Math.abs(parseFloat(order.amountDue) - parseFloat(order.total)) > 0.004;
  const toRefund = refundDue(order);
  // What cancelling means in money: what was confirmed as received for this order. An original's
  // add-ons are cancelled with it and each holds its own payment.
  const liveAddOns = order.addOns.filter((a) => a.status !== "CANCELLED");
  const paidAddOns = liveAddOns.some((a) => a.status === "PAID" || a.status === "DEPOSIT_PAID");
  const refund = order.status === "PAID" || order.status === "DEPOSIT_PAID" ? parseFloat(order.amountReceived) : 0;
  const address =
    order.type === "DELIVERY" && order.address
      ? [order.address.line1, order.address.line2, `${order.address.postcode} ${order.address.city}`, order.address.state]
          .filter(Boolean)
          .join(", ")
      : order.pickupArea ?? "Pickup";
  const wa = `https://wa.me/${waNumber(order.customerPhone)}?text=${encodeURIComponent(
    `Hi ${firstName(order.customerName)}, this is Bakar & Roast about your order ${order.reference}.`,
  )}`;

  return (
    <article
      aria-label={`Order ${order.reference}, ${order.customerName}`}
      className={cn(
        "grid content-start gap-4 rounded-card-md border bg-ink-raised p-5 transition-colors",
        hot ? "border-ember" : "border-transparent",
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="grid min-w-0 gap-1.5">
          <h3 className="m-0 text-xl font-bold text-cream [overflow-wrap:anywhere]">{order.customerName}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-cream-faint px-2.5 py-0.5 text-[13px] font-semibold tracking-wide text-cream-muted">
              {order.reference}
            </span>
            {order.addOnTo && (
              <span className="rounded-full border border-ember/50 px-2.5 py-0.5 text-[13px] font-semibold tracking-wide text-ember">
                Add-on to {order.addOnTo.reference}
              </span>
            )}
            {order.completedAt ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[rgb(40_110_70/0.14)] px-2.5 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-[rgb(30_95_58)]">
                <CircleCheck aria-hidden size={14} strokeWidth={2} />
                Completed
              </span>
            ) : (
              paid &&
              order.fulfilmentDate < klToday() && (
                <span className="rounded-full bg-ink px-2.5 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-cream-muted">
                  Day passed
                </span>
              )
            )}
            {hot ? (
              <span className="rounded-full bg-ember px-2.5 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-ink">
                Says paid · check bank
              </span>
            ) : order.status === "AWAITING_PAYMENT" ? (
              <span className="rounded-full bg-ink px-2.5 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-cream-muted">Not paid yet</span>
            ) : order.status === "DEPOSIT_PAID" ? (
              <span className="rounded-full bg-ember/15 px-2.5 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-ember">
                {parseFloat(balanceOf(order)) > 0 ? `${isHalf(order) ? "Deposit in" : "Part paid"} · collect ${formatRm(balanceOf(order))}` : "Paid · nothing to collect"}
              </span>
            ) : toRefund > 0 ? (
              <span className="rounded-full bg-ember/15 px-2.5 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-ember">
                Paid · refund {formatRm(toRefund.toFixed(2))}
              </span>
            ) : (
              <span className="rounded-full bg-[rgb(40_110_70/0.14)] px-2.5 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-[rgb(30_95_58)]">
                Paid in full
              </span>
            )}
          </div>
        </div>
        <div className="grid justify-items-end">
          <b className="font-display text-[30px] font-extrabold leading-none tabular-nums [font-stretch:80%]">{formatRm(order.total)}</b>
          {order.status === "AWAITING_PAYMENT" && (
            <span className="text-[14px] text-cream-muted">
              {half ? `Pays ${formatRm(order.amountDue)} now${isHalf(order) ? " (half)" : ""}` : "Pays in full now"}
            </span>
          )}
        </div>
      </header>

      <div className="grid gap-2 text-cream">
        <Row icon={<CalendarClock size={17} strokeWidth={1.75} />}>
          <b>{order.type === "DELIVERY" ? "Delivery" : "Pickup"}</b> · {formatDateLabel(order.fulfilmentDate)} · {slotLabel(order.timeSlot)}
        </Row>
        <Row icon={<MapPin size={17} strokeWidth={1.75} />}>{address}</Row>
        <Row icon={<ShoppingBag size={17} strokeWidth={1.75} />}>
          <ul className="m-0 grid list-none gap-0.5 p-0">
            {order.items.map((i) => (
              <li key={i.packageKey}>
                <b className="tabular-nums">{i.quantity}×</b> {i.packageName}
                {i.caterer && !isOurs(i.caterer, house) && <span className="text-cream-faint"> · {i.caterer}</span>}
              </li>
            ))}
          </ul>
        </Row>
        {order.addOns.length > 0 && (
          <Row icon={<Plus size={17} strokeWidth={1.75} />}>
            <span className="grid gap-0.5">
              <span className="text-cream-muted">Add-ons, same day and time (their own cards):</span>
              {order.addOns.map((a) => (
                <span key={a.reference}>
                  <b>{a.reference}</b> · {formatRm(a.total)} ·{" "}
                  <span className="text-cream-muted">
                    {a.status === "CANCELLED"
                      ? "cancelled"
                      : a.status === "PAID"
                        ? "paid in full"
                        : a.status === "DEPOSIT_PAID"
                          ? "deposit in"
                          : a.customerPaid
                            ? "says paid, check bank"
                            : "not paid yet"}
                  </span>
                </span>
              ))}
            </span>
          </Row>
        )}
      </div>

      {hot && order.customerPaidAt && (
        <p className="m-0 rounded-card-sm bg-ember/10 px-3.5 py-2.5 text-[15px] font-semibold text-ember">
          Tapped Payment made on{" "}
          {new Date(order.customerPaidAt).toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
          . Look for {formatRm(order.amountDue)} in your bank, then confirm.
        </p>
      )}

      {order.receipts.length > 0 && (
        <div className="flex flex-wrap gap-2 text-[14px]">
          <span className="text-cream-faint">Receipts:</span>
          {order.receipts.map((r, i) => (
            <a key={r.id} href={r.fileUrl} target="_blank" rel="noreferrer" className="font-semibold text-cream underline underline-offset-4 hover:text-ember">
              Receipt {i + 1}
            </a>
          ))}
        </div>
      )}

      <footer className="grid gap-3 border-t border-ink-line pt-4">
        {order.status !== "PAID" && order.status !== "CANCELLED" && (
          <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">
            {/* The button the customer's own choice calls for comes first and filled. */}
            {order.status === "AWAITING_PAYMENT" && half && (
              <Button
                size="sm"
                loading={busy === "deposit"}
                loadingLabel="Saving"
                disabled={!!busy}
                onClick={() =>
                  void act("deposit", `${order.reference}: deposit confirmed. It is under Confirmed now.`, (t) => shopAdminMarkPayment(t, order.id, "DEPOSIT"))
                }
              >
                {isHalf(order) ? "Received half" : "Received"} · {formatRm(order.amountDue)}
              </Button>
            )}
            <Button
              size="sm"
              variant={order.status === "AWAITING_PAYMENT" && half ? "cream" : "ember"}
              loading={busy === "full"}
              loadingLabel="Saving"
              disabled={!!busy}
              onClick={() =>
                void act(
                  "full",
                  order.status === "DEPOSIT_PAID"
                    ? `${order.reference}: balance received. Paid in full.`
                    : `${order.reference}: paid in full. It is under Confirmed now.`,
                  (t) => shopAdminMarkPayment(t, order.id, "FULL"),
                )
              }
            >
              {order.status === "DEPOSIT_PAID"
                ? parseFloat(balanceOf(order)) > 0
                  ? `Balance received · ${formatRm(balanceOf(order))}`
                  : "Mark as paid in full"
                : `Payment received · ${formatRm(order.total)}`}
            </Button>
          </div>
        )}
        {paid && !order.completedAt && (
          <div className="flex">
            <Button
              size="sm"
              variant={order.status === "PAID" ? "ember" : "cream"}
              chip={false}
              loading={busy === "complete"}
              loadingLabel="Saving"
              disabled={!!busy}
              onClick={() =>
                void act(
                  "complete",
                  owing > 0
                    ? `${order.reference} is under Completed. ${formatRm(balanceOf(order))} is still to collect.`
                    : `${order.reference} is under Completed now.`,
                  (t) => shopAdminSetCompleted(t, order.id, true),
                )
              }
              className="max-sm:w-full"
            >
              {order.type === "DELIVERY" ? "Delivered · mark completed" : "Picked up · mark completed"}
            </Button>
          </div>
        )}
        {toRefund > 0 && (
          <div className="grid gap-2 rounded-card-sm bg-ember/10 px-3.5 py-3">
            <p className="m-0 text-[15px] font-semibold text-ember">
              You received {formatRm(order.amountReceived)} and the order is now {formatRm(order.total)}. Refund {formatRm(toRefund.toFixed(2))} to {firstName(order.customerName)} yourself.
            </p>
            <div className="flex">
              <Button
                size="sm"
                variant="cream"
                chip={false}
                loading={busy === "refunded"}
                loadingLabel="Saving"
                disabled={!!busy}
                onClick={() => void act("refunded", `${order.reference}: refund of ${formatRm(toRefund.toFixed(2))} marked as done.`, (t) => shopAdminMarkRefunded(t, order.id))}
              >
                Refund done · {formatRm(toRefund.toFixed(2))}
              </Button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <a href={wa} target="_blank" rel="noreferrer" className={CONTACT} aria-label={`WhatsApp ${order.customerName} (opens in a new tab)`}>
            <MessageCircle aria-hidden size={17} strokeWidth={1.75} className="text-ember" />
            WhatsApp
          </a>
          <a href={`tel:${order.customerPhone}`} className={CONTACT} aria-label={`Call ${order.customerName}, ${order.customerPhone}`}>
            <Phone aria-hidden size={16} strokeWidth={1.75} className="text-ember" />
            {order.customerPhone}
          </a>
          {order.completedAt ? (
            <button
              type="button"
              disabled={!!busy}
              onClick={() =>
                void act(
                  "uncomplete",
                  order.fulfilmentDate < klToday()
                    ? `${order.reference} is no longer marked completed. Its day has passed, so it stays under Completed.`
                    : `${order.reference} is back under Confirmed.`,
                  (t) => shopAdminSetCompleted(t, order.id, false),
                )
              }
              className="ml-auto inline-flex min-h-11 items-center px-2 font-semibold text-cream-muted underline underline-offset-4 hover:text-cream disabled:opacity-50"
            >
              {busy === "uncomplete" ? "Saving…" : "Not completed? Undo"}
            </button>
          ) : order.status !== "CANCELLED" && (
            <span className="ml-auto flex flex-wrap items-center">
              <button
                type="button"
                disabled={!!busy || editing}
                onClick={() => {
                  onNotice(null);
                  setEditing(true);
                }}
                className="inline-flex min-h-11 items-center px-2 font-semibold text-cream underline underline-offset-4 hover:text-ember disabled:opacity-50"
              >
                {order.addOnTo ? "Edit add-on" : "Edit order"}
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => setCancelling(true)}
                className="inline-flex min-h-11 items-center px-2 font-semibold text-cream-muted underline underline-offset-4 hover:text-cream disabled:opacity-50"
              >
                {order.addOnTo ? "Cancel add-on" : "Cancel order"}
              </button>
            </span>
          )}
        </div>
        {editing && (
          <OrderEditor
            order={order}
            onCancel={() => setEditing(false)}
            onSaved={(n) => {
              setEditing(false);
              onNotice(n);
              onChanged();
            }}
          />
        )}
      </footer>

      <Dialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        title={order.addOnTo ? `Cancel add-on ${order.reference}?` : `Cancel order ${order.reference}?`}
        description={[
          order.addOnTo
            ? `Only this add-on is cancelled. ${order.customerName}'s order ${order.addOnTo.reference} for ${formatDateLabel(order.fulfilmentDate)} stays as it is.`
            : `${order.customerName}'s order for ${formatDateLabel(order.fulfilmentDate)} leaves your lists${
                liveAddOns.length ? ", and so do its add-ons" : ""
              }.`,
          refund > 0
            ? `You have received ${formatRm(refund.toFixed(2))} for it. Cancelling does not send money back: refund the customer yourself.`
            : "",
          paidAddOns ? "Its paid add-ons are cancelled too, so refund those as well." : "",
          "The customer is emailed. This cannot be undone here, so message them first.",
        ]
          .filter(Boolean)
          .join(" ")}
        confirmLabel={order.addOnTo ? "Cancel the add-on" : "Cancel the order"}
        cancelLabel="Keep it"
        confirmLoading={busy === "cancel"}
        confirmLoadingLabel="Cancelling"
        onConfirm={async () => {
          await act(
            "cancel",
            refund > 0
              ? `${order.reference} was cancelled. Refund ${formatRm(refund.toFixed(2))} to ${order.customerName}${paidAddOns ? ", plus what was paid for its add-ons" : ""}.`
              : `${order.reference} was cancelled.`,
            (t) => shopAdminCancel(t, order.id),
          );
          setCancelling(false);
        }}
      />
    </article>
  );
}

function SectionTitle({ children, count, hot }: { children: ReactNode; count: number; hot?: boolean }) {
  return (
    <h2 className="m-0 flex items-center gap-2.5 text-xl font-bold text-cream">
      {children}
      <span className={cn("rounded-full px-2.5 py-0.5 text-[14px] font-bold tabular-nums", hot ? "bg-ember text-ink" : "bg-ink-raised text-cream-muted")}>{count}</span>
    </h2>
  );
}

const GRID = "grid items-start gap-3 xl:grid-cols-2";

export function ShopOrdersScreen() {
  // Home links here with ?tab=confirmed. The admin renders on the client only, so reading the
  // address in the first render is safe.
  const [tab, setTab] = useState<Tab>(() => {
    const asked = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("tab") : null;
    return asked === "confirmed" ? "CONFIRMED" : asked === "completed" ? "COMPLETED" : "AWAITING_PAYMENT";
  });
  const { refreshShopToConfirm } = useAdmin();
  const { house } = useHouseKitchen();
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  // Both lists load up front, so switching tabs shows orders straight away. A switch then
  // refreshes that tab quietly in the background (the list stays on screen meanwhile).
  const awaiting = useAdminQuery((token) => shopAdminListOrders(token, "AWAITING_PAYMENT"), []);
  const confirmed = useAdminQuery((token) => shopAdminListOrders(token, "CONFIRMED"), []);
  const completed = useAdminQuery((token) => shopAdminListOrders(token, "COMPLETED"), []);
  const lists = { AWAITING_PAYMENT: awaiting, CONFIRMED: confirmed, COMPLETED: completed };
  // Pending confirmation: only orders whose customer tapped "Payment made". An order nobody has
  // said they paid for is not listed (it stays in the database and its link still works).
  const pending = awaiting.data?.filter(claimed);
  const { loading, error, reload } = lists[tab];
  const data = tab === "AWAITING_PAYMENT" ? pending : lists[tab].data;
  // Confirming a payment or completing an order moves it across, so refresh every list.
  const reloadBoth = () => {
    refreshShopToConfirm();
    void awaiting.reload();
    void confirmed.reload();
    void completed.reload();
  };
  const switchTo = (next: Tab) => {
    if (next === tab) return;
    setTab(next);
    setNotice(null);
    void lists[next].reload();
  };
  const counts: Record<Tab, number | undefined> = {
    AWAITING_PAYMENT: pending?.length,
    CONFIRMED: confirmed.data?.length,
    COMPLETED: completed.data?.length,
  };
  const today = klToday();
  const shown = data?.filter((o) => matches(o, query));
  const toCheck = withAddOnsAfter(shown ?? []);
  const card = (o: ShopOrderAdmin) => <OrderCard key={o.id} order={o} house={house} onChanged={reloadBoth} onNotice={setNotice} />;

  return (
    <AdminPage
      title="Orders"
      eyebrow="Bakar & Roast"
      lead={
        tab === "CONFIRMED"
          ? "Paid orders from today on, by day, with what to prepare and any balance to collect."
          : tab === "COMPLETED"
            ? "Orders picked up or delivered, latest day first. A paid order whose day has passed shows here too."
            : "Customers who tapped Payment made. Check your bank, then tap Payment received or Received half."
      }
    >
      <div className="flex flex-wrap items-center gap-3">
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
        <label className="relative ml-auto flex min-w-[min(100%,260px)] flex-1 items-center sm:max-w-[340px]">
          <span className="sr-only">Search orders by name, phone or reference</span>
          <Search aria-hidden size={18} strokeWidth={1.75} className="pointer-events-none absolute left-4 text-cream-faint" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, phone or reference"
            autoComplete="off"
            className="min-h-11 w-full rounded-full border border-cream-faint bg-ink-raised pl-11 pr-11 text-cream placeholder:text-cream-faint focus:border-ember focus:outline-none focus:ring-2 focus:ring-ember/25 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear the search"
              onClick={() => setQuery("")}
              className="absolute right-1 grid size-9 place-items-center rounded-full text-cream-muted hover:text-cream"
            >
              <X aria-hidden size={16} strokeWidth={2} />
            </button>
          )}
        </label>
      </div>

      {notice && (
        <Banner tone={notice.tone} title={notice.title}>
          {notice.help}
        </Banner>
      )}

      {error ? (
        <LoadError onRetry={reload} />
      ) : loading && data === undefined ? (
        <div className={GRID}>
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      ) : !data || data.length === 0 ? (
        tab === "COMPLETED" ? (
          <EmptyState title="Nothing completed yet">
            Tap &ldquo;Picked up&rdquo; or &ldquo;Delivered&rdquo; on a confirmed order once it has been handed over.
          </EmptyState>
        ) : tab === "CONFIRMED" ? (
          <EmptyState title="Nothing confirmed yet">Orders show here, by day, once you confirm their payment.</EmptyState>
        ) : (
          <EmptyState title="No orders waiting">New orders land here as customers place them.</EmptyState>
        )
      ) : shown && shown.length === 0 ? (
        <EmptyState
          title={`No order matches "${query.trim()}"`}
          action={
            <Button size="sm" variant="cream" onClick={() => setQuery("")}>
              Clear the search
            </Button>
          }
        >
          Try a name, part of the phone number, or the reference (BR-…). {tab === "AWAITING_PAYMENT" ? "It may already be under Confirmed." : tab === "CONFIRMED" ? "It may be under Pending confirmation or Completed." : "It may still be under Confirmed."}
        </EmptyState>
      ) : tab === "COMPLETED" ? (
        <div className="grid gap-8">
          {byDay(shown ?? []).map((day) => {
            const owed = day.orders.reduce((n, o) => n + (o.status === "DEPOSIT_PAID" ? parseFloat(balanceOf(o)) : 0), 0);
            return (
              <section key={day.date} aria-label={formatDateLabel(day.date)} className="grid gap-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink-line pb-2">
                  <h2 className="m-0 text-xl font-bold text-cream">
                    {day.date === today ? "Today · " : ""}
                    {formatDateLabel(day.date)}
                  </h2>
                  <span className="text-cream-muted">
                    {day.orders.length} {day.orders.length === 1 ? "order" : "orders"}
                    {owed > 0 && <b className="text-ember"> · {formatRm(owed.toFixed(2))} still to collect</b>}
                  </span>
                </div>
                <div className={GRID}>{day.orders.map(card)}</div>
              </section>
            );
          })}
        </div>
      ) : tab === "CONFIRMED" ? (
        <div className="grid gap-8">
          {byDay(shown ?? []).map((day) => {
            const collect = day.orders.reduce((n, o) => n + (o.status === "DEPOSIT_PAID" ? parseFloat(balanceOf(o)) : 0), 0);
            return (
              <section key={day.date} aria-label={formatDateLabel(day.date)} className="grid gap-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink-line pb-2">
                  <h2 className="m-0 text-xl font-bold text-cream">
                    {day.date === today ? "Today · " : ""}
                    {formatDateLabel(day.date)}
                  </h2>
                  <span className="text-cream-muted">
                    {day.orders.length} {day.orders.length === 1 ? "order" : "orders"}
                    {collect > 0 && <b className="text-ember"> · collect {formatRm(collect.toFixed(2))} on the day</b>}
                  </span>
                </div>
                <div className="grid gap-2 rounded-card-sm border border-cream-faint p-4">
                  <span className="type-eyebrow text-cream-faint">To prepare</span>
                  <ul className="m-0 grid list-none items-start gap-x-6 gap-y-3 p-0 sm:grid-cols-2">
                    {day.prep.map((it) => (
                      <li key={`${it.caterer}|${it.name}`} className="flex gap-2 text-cream">
                        <b className="min-w-[2.5ch] tabular-nums">{it.qty}×</b>
                        <span className="min-w-0">
                          <span className={it.contents.length ? "font-semibold" : undefined}>{it.name}</span>
                          {it.caterer && !isOurs(it.caterer, house) && <span className="text-cream-faint"> · {it.caterer}</span>}
                          <PrepContents item={it} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className={GRID}>{day.orders.map(card)}</div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-8">
          {toCheck.length > 0 && (
            <section aria-label="Payments to check" className="grid gap-3">
              <SectionTitle count={toCheck.length} hot>
                Check these payments
              </SectionTitle>
              <div className={GRID}>{toCheck.map(card)}</div>
            </section>
          )}
        </div>
      )}
    </AdminPage>
  );
}
