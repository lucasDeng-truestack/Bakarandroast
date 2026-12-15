"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, ChefHat, Globe, Plus, Settings, ShoppingBag, Store, Wallet } from "lucide-react";
import { shopAdminListOrders, shopAdminListPackages, SHOP_CATERER_DEFAULT, type ShopItemKind, type ShopOrderAdmin } from "@/lib/shop-api";
import { formatDateLabel, slotLabel } from "@/lib/shop";
import { formatRM, greeting } from "@/lib/admin";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { useAdmin } from "@/components/admin/admin-context";
import { AdminPage, LoadError } from "@/components/admin/admin-page";
import { SITE_URL } from "@/components/admin/nav";
import { Tile } from "@/components/admin/tile";
import { useAdminQuery } from "@/components/admin/use-admin-query";
import { KITCHEN_LIST, newItemHref, useHouseKitchen } from "@/components/admin/shop-packages";
import { byDay, klToday, PrepContents } from "@/components/admin/shop-orders";

/** The list endpoint returns the newest orders up to this many; past it the numbers say so. */
const LIST_CAP = 200;

type Range = "7" | "30" | "all";
const RANGES: { key: Range; label: string }[] = [
  { key: "7", label: "Last 7 days" },
  { key: "30", label: "Last 30 days" },
  { key: "all", label: "All time" },
];

const cents = (decimal: string) => Math.round(parseFloat(decimal) * 100) || 0;
/** A timestamp as a Malaysia calendar day, YYYY-MM-DD. */
const klDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date(iso));
/** `n` days before a YYYY-MM-DD day. */
function daysBefore(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

/** Money in hand for one order: the whole total once paid in full, the deposit while only that is in. */
const received = (o: ShopOrderAdmin) =>
  o.status === "PAID" ? cents(o.total) : o.status === "DEPOSIT_PAID" ? cents(o.amountDue) : 0;
/** What a deposit order still owes on the day. */
const balance = (o: ShopOrderAdmin) => (o.status === "DEPOSIT_PAID" ? cents(o.total) - cents(o.amountDue) : 0);
const isSale = (o: ShopOrderAdmin) => o.status === "PAID" || o.status === "DEPOSIT_PAID";

type SummaryLine = { key: string; name: string; caterer: string | null; qty: number };

/** The two halves of the order summary, in the menu's words. */
const SUMMARY_GROUPS: { kind: ShopItemKind; title: string; empty: string }[] = [
  { kind: "PACKAGE", title: "Packages", empty: "No packages ordered." },
  { kind: "ADDON", title: "À la carte", empty: "No à la carte items ordered." },
];

function Card({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn("grid content-start gap-4 rounded-card-md bg-ink-raised p-5", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="type-admin-meta m-0 text-cream-faint">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const MORE = "inline-flex min-h-11 items-center gap-1.5 font-semibold text-cream underline underline-offset-4 hover:text-ember";

/**
 * The admin home: what needs doing now, how Bakar & Roast is selling, what to cook next, and
 * shortcuts to the common jobs. Built from the order lists the other screens already use.
 */
export function HomeScreen() {
  const { admin, ordersPending, shopToConfirm } = useAdmin();
  const all = useAdminQuery((t) => shopAdminListOrders(t), []);
  const confirmed = useAdminQuery((t) => shopAdminListOrders(t, "CONFIRMED"), []);
  const menu = useAdminQuery(shopAdminListPackages, []);
  const { house } = useHouseKitchen();
  const [range, setRange] = useState<Range>("30");

  const today = klToday();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kuala_Lumpur", hour: "numeric", hour12: false }).format(new Date()));
  const dateLine = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kuala_Lumpur", weekday: "long", day: "numeric", month: "long" }).format(new Date());

  // An order nobody has said they paid for is left out, as on the Orders screen.
  const orders = all.data?.filter((o) => o.status !== "AWAITING_PAYMENT" || o.customerPaidAt);
  const toCheck = orders?.filter((o) => o.status === "AWAITING_PAYMENT") ?? [];
  const days = confirmed.data ? byDay(confirmed.data) : undefined;
  const next = days?.[0];

  const since = range === "all" ? null : daysBefore(today, Number(range) - 1);
  const inRange = (orders ?? []).filter((o) => !since || klDay(o.createdAt) >= since);
  const sales = inRange.filter(isSale);
  const money = sales.reduce((n, o) => n + received(o), 0);
  const owed = sales.reduce((n, o) => n + balance(o), 0);
  const booked = sales.reduce((n, o) => n + cents(o.total), 0);

  // Sales per day (by the day the order was placed), for the bar chart: 7 days, else 30.
  const span = range === "7" ? 7 : 30;
  const bars = Array.from({ length: span }, (_, i) => {
    const day = daysBefore(today, span - 1 - i);
    return { day, value: (orders ?? []).filter((o) => isSale(o) && klDay(o.createdAt) === day).reduce((n, o) => n + cents(o.total), 0) };
  });
  const peak = Math.max(1, ...bars.map((b) => b.value));

  // Order summary: how many of each item the confirmed orders in the range hold, packages apart
  // from à la carte. The menu says which is which; an item deleted from the menu since is a
  // package when its order kept a "what's included" list (à la carte items have none).
  const kindOf = new Map(menu.data?.map((p) => [p.id, p.kind]));
  const tally: Record<ShopItemKind, Map<string, SummaryLine>> = { PACKAGE: new Map(), ADDON: new Map() };
  for (const o of sales)
    for (const i of o.items) {
      const kind = kindOf.get(i.packageKey) ?? (i.includes?.length ? "PACKAGE" : "ADDON");
      const key = `${i.caterer ?? ""}|${i.packageName}`;
      const line = tally[kind].get(key) ?? { key, name: i.packageName, caterer: i.caterer, qty: 0 };
      line.qty += i.quantity;
      tally[kind].set(key, line);
    }
  const summary = SUMMARY_GROUPS.map((g) => {
    const lines = [...tally[g.kind].values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
    return { ...g, lines, total: lines.reduce((n, l) => n + l.qty, 0) };
  });
  const summaryTotal = summary.reduce((n, g) => n + g.total, 0);

  const loading = orders === undefined;

  return (
    <AdminPage title={greeting(hour, admin.displayName)} titleOnPhone lead={`${dateLine}. Here is what needs you today.`}>
      {all.error ? (
        <LoadError onRetry={all.reload} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Tile
              label="Payments to check"
              value={loading ? "–" : (shopToConfirm ?? toCheck.length)}
              sub={toCheck.length > 0 ? "Customer says paid. Check your bank." : "Nothing to confirm"}
              hot={toCheck.length > 0}
              href="/admin/shop-orders"
            />
            <Tile
              label="Orders to cook"
              value={confirmed.data === undefined ? "–" : confirmed.data.length}
              sub={next ? `Next: ${next.date === today ? "today" : formatDateLabel(next.date)}` : "No confirmed orders yet"}
              href="/admin/shop-orders?tab=confirmed"
            />
            <Tile
              label="Bun Theory orders"
              value={ordersPending ?? "–"}
              sub="Not delivered yet"
              hot={!!ordersPending}
              href="/admin/bun-theory/orders"
            />
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-3">
            <Card
              title="Bakar & Roast earnings"
              className="lg:col-span-2"
              aside={
                <div role="tablist" aria-label="Time range" className="flex flex-wrap gap-1.5">
                  {RANGES.map((r) => (
                    <button
                      key={r.key}
                      type="button"
                      role="tab"
                      aria-selected={range === r.key}
                      onClick={() => setRange(r.key)}
                      className={cn(
                        "inline-flex min-h-9 items-center rounded-full border px-3.5 text-[14px] font-semibold transition-colors",
                        range === r.key ? "border-cream bg-cream text-ink" : "border-cream-faint text-cream hover:border-ember",
                      )}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              }
            >
              {loading ? (
                <Skeleton className="h-56" />
              ) : (
                <>
                  <div className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
                    <Figure label="Money received" value={formatRM(money)} sub="Deposits and full payments you confirmed" strong />
                    <Figure label="Still to collect" value={formatRM(owed)} sub="Balances on deposit orders" />
                    <Figure label="Confirmed sales" value={formatRM(booked)} sub={`${sales.length} ${sales.length === 1 ? "order" : "orders"}, avg ${formatRM(sales.length ? Math.round(booked / sales.length) : 0)}`} />
                  </div>
                  <div aria-hidden className="flex h-36 items-end gap-[3px] border-b border-ink-line pt-2">
                    {bars.map((b) => (
                      <div
                        key={b.day}
                        title={`${formatDateLabel(b.day)}: ${formatRM(b.value)}`}
                        className={cn(
                          "min-w-0 flex-1 rounded-t-[4px] transition-[height] duration-500 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none",
                          b.value > 0 ? (b.day === today ? "bg-ember" : "bg-ember/45") : "bg-ink-line",
                        )}
                        style={{ height: b.value > 0 ? `${Math.max(6, (b.value / peak) * 100)}%` : "3px" }}
                      />
                    ))}
                  </div>
                  <p className="m-0 flex flex-wrap justify-between gap-2 text-[14px] text-cream-muted">
                    <span>
                      Confirmed sales by the day ordered, {formatDateLabel(bars[0].day)} to today.
                    </span>
                    {orders.length >= LIST_CAP && <span>Based on your latest {LIST_CAP} orders.</span>}
                  </p>
                </>
              )}
            </Card>

            <Card title="Order summary" aside={<span className="text-[14px] text-cream-muted">{RANGES.find((r) => r.key === range)?.label}</span>}>
              {loading || (menu.data === undefined && !menu.error) ? (
                <Skeleton className="h-40" />
              ) : summaryTotal === 0 ? (
                <p className="m-0 text-cream-muted">Items show here once an order is confirmed.</p>
              ) : (
                <>
                  <p className="m-0 text-cream-muted">
                    <b className="text-cream">{summaryTotal}</b> {summaryTotal === 1 ? "item" : "items"} in{" "}
                    <b className="text-cream">{sales.length}</b> confirmed {sales.length === 1 ? "order" : "orders"}
                  </p>
                  {summary.map((g) => (
                    <div key={g.kind} className="grid gap-2 border-t border-ink-line pt-3">
                      <h3 className="m-0 flex items-baseline justify-between gap-3 text-base font-bold">
                        {g.title}
                        <span className="tabular-nums">{g.total}</span>
                      </h3>
                      {g.lines.length === 0 ? (
                        <p className="m-0 text-[14px] text-cream-muted">{g.empty}</p>
                      ) : (
                        <ul className="m-0 grid list-none gap-1.5 p-0">
                          {g.lines.map((l) => (
                            <li key={l.key} className="flex items-baseline gap-3">
                              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                                {l.name}
                                {l.caterer && l.caterer !== house && l.caterer !== SHOP_CATERER_DEFAULT && (
                                  <span className="text-cream-faint"> · {l.caterer}</span>
                                )}
                              </span>
                              <b className="tabular-nums">{l.qty}</b>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </>
              )}
            </Card>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Card
              title={toCheck.length > 0 ? "Payments to check" : "Latest orders"}
              aside={
                <Link href="/admin/shop-orders" className={MORE}>
                  All orders <ArrowRight aria-hidden size={15} />
                </Link>
              }
            >
              {loading ? (
                <Skeleton className="h-32" />
              ) : (toCheck.length > 0 ? toCheck : orders).length === 0 ? (
                <p className="m-0 text-cream-muted">No orders yet. They show here as customers place them.</p>
              ) : (
                <ul className="m-0 grid list-none gap-2 p-0">
                  {(toCheck.length > 0 ? toCheck : orders).slice(0, 4).map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-card-sm bg-ink px-4 py-3">
                      <span className="grid min-w-0">
                        <b className="truncate">{o.customerName}</b>
                        <span className="text-[14px] text-cream-muted">
                          {o.reference} · {formatDateLabel(o.fulfilmentDate)} · {slotLabel(o.timeSlot)}
                        </span>
                      </span>
                      <span className="grid justify-items-end">
                        <b className="tabular-nums">{formatRM(cents(o.total))}</b>
                        <span className={cn("text-[13px] font-semibold uppercase tracking-wide", o.status === "AWAITING_PAYMENT" && o.customerPaidAt ? "text-ember" : "text-cream-faint")}>
                          {o.status === "AWAITING_PAYMENT" ? (o.customerPaidAt ? "Check payment" : "Not paid yet") : o.status === "DEPOSIT_PAID" ? "Deposit in" : o.status === "PAID" ? "Paid" : "Cancelled"}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title="Next to cook"
              aside={
                <Link href="/admin/shop-orders?tab=confirmed" className={MORE}>
                  All cooking days <ArrowRight aria-hidden size={15} />
                </Link>
              }
            >
              {days === undefined ? (
                <Skeleton className="h-32" />
              ) : !next ? (
                <p className="m-0 text-cream-muted">Nothing to cook yet. Orders show here once you confirm their payment.</p>
              ) : (
                <>
                  <p className="m-0 flex flex-wrap items-baseline gap-x-3">
                    <b className="text-xl">{next.date === today ? "Today" : formatDateLabel(next.date)}</b>
                    <span className="text-cream-muted">
                      {next.orders.length} {next.orders.length === 1 ? "order" : "orders"}
                    </span>
                  </p>
                  <ul className="m-0 grid list-none items-start gap-x-6 gap-y-3 p-0 sm:grid-cols-2">
                    {next.prep.map((it) => (
                      <li key={`${it.caterer}|${it.name}`} className="flex gap-2">
                        <b className="min-w-[2.5ch] tabular-nums">{it.qty}×</b>
                        <span className="min-w-0">
                          <span className={it.contents.length ? "font-semibold" : undefined}>{it.name}</span>
                          {it.caterer && it.caterer !== house && it.caterer !== SHOP_CATERER_DEFAULT && (
                            <span className="text-cream-faint"> · {it.caterer}</span>
                          )}
                          <PrepContents item={it} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
          </div>

          <section aria-label="Shortcuts" className="grid gap-3">
            <h2 className="type-admin-meta m-0 text-cream-faint">Shortcuts</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Shortcut href="/admin/shop-orders" icon={<ShoppingBag aria-hidden size={22} strokeWidth={1.6} />} label="Confirm a payment" />
              <Shortcut href={newItemHref("ADDON", house)} icon={<Plus aria-hidden size={22} strokeWidth={1.8} />} label="Add a menu item" />
              <Shortcut href="/admin/shop-schedule" icon={<CalendarClock aria-hidden size={22} strokeWidth={1.6} />} label="Days off and hours" />
              <Shortcut href={KITCHEN_LIST} icon={<Store aria-hidden size={22} strokeWidth={1.6} />} label="Kitchens" />
              <Shortcut href="/admin/settings?brand=bakar-roast&section=payment" icon={<Wallet aria-hidden size={22} strokeWidth={1.6} />} label="Bank and QR" />
              <Shortcut href="/admin/bun-theory/board" icon={<ChefHat aria-hidden size={22} strokeWidth={1.6} />} label="Bun Theory board" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" href={SITE_URL} target="_blank" rel="noreferrer">
                <span className="inline-flex items-center gap-2">
                  <Globe aria-hidden size={16} strokeWidth={1.75} />
                  Open the website
                </span>
              </Button>
              <Button size="sm" variant="ghost" href="/admin/settings">
                <span className="inline-flex items-center gap-2">
                  <Settings aria-hidden size={16} strokeWidth={1.75} />
                  Settings
                </span>
              </Button>
            </div>
          </section>
        </>
      )}
    </AdminPage>
  );
}

function Figure({ label, value, sub, strong }: { label: string; value: string; sub: string; strong?: boolean }) {
  return (
    <div className="grid content-start gap-1">
      <span className="text-[14px] font-semibold text-cream-muted">{label}</span>
      <b className={cn("font-display text-[38px] font-extrabold leading-[0.95] tabular-nums [font-stretch:80%]", strong && "text-ember")}>{value}</b>
      <small className="text-[14px] text-cream-muted">{sub}</small>
    </div>
  );
}

function Shortcut({ href, icon, label }: { href: string; icon: ReactNode; label: string }) {
  return (
    <Link
      href={href}
      className="group grid min-h-[92px] content-between gap-3 rounded-card-sm border border-cream-faint bg-ink-raised p-4 font-semibold text-cream no-underline transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-ember motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span className="text-ember">{icon}</span>
      {label}
    </Link>
  );
}
