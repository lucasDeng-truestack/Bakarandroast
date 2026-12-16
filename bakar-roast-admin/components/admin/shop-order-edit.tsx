"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CalendarClock, Minus, Plus, ShoppingBag, Trash2, Truck, UserRound, X } from "lucide-react";
import { useLenis } from "lenis/react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { MY_STATES } from "@/lib/booking";
import {
  shopAdminListPackages,
  shopAdminSlots,
  shopAdminUpdateOrder,
  type ShopOrderAdmin,
  type ShopOrderEdit,
} from "@/lib/shop-api";
import { formatDateLabel, formatRm, slotLabel } from "@/lib/shop";
import { isSessionGone } from "@/lib/admin-session";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, SelectField, TextareaField } from "@/components/ui/field";
import { describeError } from "@/components/admin/admin-page";
import { useAdmin } from "@/components/admin/admin-context";
import type { Notice } from "@/components/admin/bun-theory/order-parts";
import { useAdminQuery } from "@/components/admin/use-admin-query";

type Line = { packageKey: string; name: string; unitPrice: string; quantity: number };

const cents = (rm: string) => Math.round(parseFloat(rm) * 100);
const rm = (c: number) => formatRm((c / 100).toFixed(2));
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());

const STEP =
  "inline-flex size-10 flex-none items-center justify-center rounded-full text-cream transition-colors hover:bg-ink-soft disabled:opacity-30";

/** One titled block of the edit panel. */
function Section({ icon, title, aside, children }: { icon: ReactNode; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-b border-ink-line px-5 py-5 last:border-b-0 sm:px-7">
      <h3 className="m-0 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.18em] text-cream-faint">
        <span aria-hidden className="text-ember">
          {icon}
        </span>
        {title}
        {aside && <span className="ml-auto normal-case tracking-normal">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

/** A line of the money summary. */
function Sum({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "ember" }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4", strong ? "font-semibold text-cream" : "text-cream-muted", tone === "ember" && "text-ember")}>
      <dt>{label}</dt>
      <dd className="m-0 tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * What an edit does to the money, in the owner's words. Received money never changes: a higher
 * total leaves a balance to collect, a lower one a refund to give by hand.
 */
export function moneyAfter(order: ShopOrderAdmin, totalCents: number): { tone: "ok" | "warn"; text: string } | null {
  if (totalCents === cents(order.total)) return null;
  const was = `The total goes from ${formatRm(order.total)} to ${rm(totalCents)}.`;
  if (order.status === "AWAITING_PAYMENT") {
    return order.customerPaidAt
      ? {
          tone: "warn",
          text: `${was} The customer says they paid ${formatRm(order.amountDue)}: check what really came in, then confirm it.`,
        }
      : { tone: "ok", text: was };
  }
  const got = cents(order.amountReceived);
  if (got > totalCents) {
    return { tone: "warn", text: `${was} You have received ${rm(got)}, so refund ${rm(got - totalCents)} to the customer yourself.` };
  }
  if (got < totalCents) {
    return { tone: "warn", text: `${was} You have received ${rm(got)}, so ${rm(totalCents - got)} is still to collect.` };
  }
  return { tone: "ok", text: `${was} You have received ${rm(got)}, so nothing more is owed.` };
}

/**
 * Edit an order in place on its card: items, date and time, delivery or pickup, contact. An
 * add-on shows its items only, since the rest follows its original order.
 */
export function OrderEditor({
  order,
  onCancel,
  onSaved,
}: {
  order: ShopOrderAdmin;
  onCancel: () => void;
  onSaved: (notice: Notice) => void;
}) {
  const { run } = useAdmin();
  const isAddOn = !!order.addOnTo;
  const packages = useAdminQuery((t) => shopAdminListPackages(t), []);

  const [lines, setLines] = useState<Line[]>(
    order.items.map((i) => ({ packageKey: i.packageKey, name: i.packageName, unitPrice: i.unitPrice, quantity: i.quantity })),
  );
  const [date, setDate] = useState(order.fulfilmentDate);
  const [slot, setSlot] = useState(order.timeSlot);
  const [type, setType] = useState<"PICKUP" | "DELIVERY">(order.type);
  const [addr, setAddr] = useState({
    line1: order.address?.line1 ?? "",
    line2: order.address?.line2 ?? "",
    postcode: order.address?.postcode ?? "",
    city: order.address?.city ?? "",
    state: order.address?.state ?? "",
    notes: order.address?.notes ?? "",
  });
  const [who, setWho] = useState({ name: order.customerName, phone: order.customerPhone, email: order.customerEmail ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<Notice>(null);
  /** The server said the time is full or outside the day's hours: saving again books it anyway. */
  const [override, setOverride] = useState<string | null>(null);

  const slots = useAdminQuery((t) => (isAddOn ? Promise.resolve(null) : shopAdminSlots(t, date)), [date, isAddOn]);
  const moved = date !== order.fulfilmentDate || slot !== order.timeSlot;
  const offered = slots.data?.slots ?? [];
  const options = offered.some((s) => s.slot === slot) ? offered : [{ slot, used: 0 }, ...offered];
  const picked = offered.find((s) => s.slot === slot);
  const full = moved && !!picked && !!slots.data && picked.used >= slots.data.capacity;

  const totalCents = lines.reduce((n, l) => n + cents(l.unitPrice) * l.quantity, 0);
  const money = moneyAfter(order, totalCents);
  const canAdd = (packages.data ?? []).filter((p) => !lines.some((l) => l.packageKey === p.id));

  const setQty = (key: string, quantity: number) =>
    setLines((ls) => ls.map((l) => (l.packageKey === key ? { ...l, quantity: Math.max(1, Math.min(50, quantity)) } : l)));

  const build = (): ShopOrderEdit | null => {
    const e: Record<string, string> = {};
    const edit: ShopOrderEdit = {};
    const same =
      lines.length === order.items.length &&
      order.items.every((i) => lines.find((l) => l.packageKey === i.packageKey)?.quantity === i.quantity);
    if (lines.length === 0) e.items = "An order needs at least one item. To remove everything, cancel the order.";
    else if (!same) edit.items = lines.map((l) => ({ packageKey: l.packageKey, quantity: l.quantity }));

    if (!isAddOn) {
      if (moved) {
        if (!date || date < today()) e.date = "Pick a date from today on.";
        edit.fulfilmentDate = date;
        edit.timeSlot = slot;
      }
      const was = order.address;
      if (type !== order.type) edit.type = type;
      if (type === "DELIVERY") {
        if (!addr.line1.trim()) e.line1 = "Enter the address.";
        if (!/^\d{5}$/.test(addr.postcode.trim())) e.postcode = "Enter a 5-digit postcode.";
        if (!addr.city.trim()) e.city = "Enter the city.";
        if (!addr.state.trim()) e.state = "Pick the state.";
        const changed =
          type !== order.type ||
          addr.line1.trim() !== (was?.line1 ?? "") ||
          addr.line2.trim() !== (was?.line2 ?? "") ||
          addr.postcode.trim() !== (was?.postcode ?? "") ||
          addr.city.trim() !== (was?.city ?? "") ||
          addr.state.trim() !== (was?.state ?? "");
        if (changed) {
          edit.type = type;
          edit.addressLine1 = addr.line1.trim();
          edit.addressLine2 = addr.line2.trim();
          edit.postcode = addr.postcode.trim();
          edit.city = addr.city.trim();
          edit.state = addr.state.trim();
        }
        if (addr.notes.trim() !== (was?.notes ?? "")) edit.deliveryNotes = addr.notes.trim();
      }
      if (!who.name.trim()) e.name = "Enter the name.";
      else if (who.name.trim() !== order.customerName) edit.customerName = who.name.trim();
      if (who.phone.trim() !== order.customerPhone) {
        if (!/^\+?(?:[\s-]*\d){7,15}[\s-]*$/.test(who.phone.trim())) e.phone = "Enter a valid phone number.";
        edit.customerPhone = who.phone.trim();
      }
      if (who.email.trim().toLowerCase() !== (order.customerEmail ?? "")) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(who.email.trim())) e.email = "Enter a valid email.";
        edit.customerEmail = who.email.trim().toLowerCase();
      }
    }
    setErrors(e);
    return Object.keys(e).length ? null : edit;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setFailed(null);
    const edit = build();
    if (!edit) return;
    if (Object.keys(edit).length === 0) {
      onCancel();
      return;
    }
    setSaving(true);
    try {
      await run((t) => shopAdminUpdateOrder(t, order.id, override ? { ...edit, force: true } : edit));
      const emailed = order.customerEmail || edit.customerEmail ? " The customer was emailed." : "";
      const after = edit.items ? moneyAfter(order, totalCents) : null;
      onSaved({
        tone: "ok",
        title: `${order.reference} was updated.${emailed}`,
        help: after?.text,
      });
    } catch (err) {
      setSaving(false);
      if (isSessionGone(err)) return;
      if (err instanceof ApiError && (err.code === "SLOT_FULL" || err.code === "SLOT_NOT_OFFERED")) {
        setOverride(
          err.code === "SLOT_FULL"
            ? `${slotLabel(slot)} on ${formatDateLabel(date)} is already full. Save again to book it anyway.`
            : `${err.message} Save again to book it anyway.`,
        );
        return;
      }
      setFailed({ tone: "error", ...describeError(err) });
    }
  };

  // The panel is a modal <dialog>: Escape and the scrim discard, focus returns to the opener.
  const ref = useRef<HTMLDialogElement>(null);
  const lenis = useLenis();
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!el.open) el.showModal();
    lenis?.stop();
    return () => {
      lenis?.start();
      opener?.focus?.();
    };
  }, [lenis]);

  const got = cents(order.amountReceived);
  const confirmedPaid = order.status === "PAID" || order.status === "DEPOSIT_PAID";
  const says = order.status === "AWAITING_PAYMENT" && !!order.customerPaidAt;
  const changedTotal = totalCents !== cents(order.total);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-tone="ink"
      data-lenis-prevent
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onCancel();
      }}
      className={cn(
        "m-0 ml-auto h-dvh max-h-none w-full max-w-[520px] overflow-visible bg-transparent p-0 text-cream",
        "backdrop:bg-ink/70 open:animate-fade-in open:backdrop:animate-fade-in",
      )}
    >
      <form onSubmit={submit} noValidate className="flex h-full flex-col border-l border-ink-line bg-ink-raised max-sm:border-l-0">
        <header className="flex items-start gap-3 border-b border-ink-line px-5 py-4 sm:px-7">
          <div className="grid min-w-0 flex-1 gap-1">
            <span className="text-[13px] font-semibold uppercase tracking-[0.18em] text-ember">{isAddOn ? "Edit add-on" : "Edit order"}</span>
            <h2 id={titleId} className="m-0 text-[22px] font-semibold leading-tight [overflow-wrap:anywhere]">
              {order.customerName}
            </h2>
            <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-cream-muted">
              <span className="rounded-full border border-cream-faint px-2 py-px font-semibold tracking-wide text-cream">{order.reference}</span>
              {order.status === "PAID"
                ? `Paid ${formatRm(order.amountReceived)}`
                : order.status === "DEPOSIT_PAID"
                  ? `Received ${formatRm(order.amountReceived)} of ${formatRm(order.total)}`
                  : says
                    ? `Says paid ${formatRm(order.amountDue)}, not confirmed`
                    : "Not paid yet"}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label="Close without saving"
            className="-mr-2 inline-flex size-11 flex-none items-center justify-center rounded-full text-cream-muted transition-colors hover:bg-ink-soft hover:text-cream disabled:opacity-40"
          >
            <X aria-hidden size={20} strokeWidth={1.75} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <Section icon={<ShoppingBag size={15} strokeWidth={2} />} title="Items">
            <ul className="m-0 grid list-none gap-0 rounded-card-sm border border-ink-line p-0">
              {lines.map((l) => (
                <li key={l.packageKey} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-ink-line px-3.5 py-3 last:border-b-0">
                  <b className="[overflow-wrap:anywhere]">{l.name}</b>
                  <b className="text-right tabular-nums">{rm(cents(l.unitPrice) * l.quantity)}</b>
                  <span className="text-[14px] text-cream-muted">{formatRm(l.unitPrice)} each</span>
                  <span className="flex items-center justify-end gap-1">
                    <span className="inline-flex items-center rounded-full border border-cream-faint">
                      <button type="button" className={STEP} disabled={l.quantity <= 1} onClick={() => setQty(l.packageKey, l.quantity - 1)} aria-label={`One less ${l.name}`}>
                        <Minus aria-hidden size={15} strokeWidth={2} />
                      </button>
                      <b className="w-7 text-center tabular-nums" aria-live="polite">
                        {l.quantity}
                      </b>
                      <button type="button" className={STEP} disabled={l.quantity >= 50} onClick={() => setQty(l.packageKey, l.quantity + 1)} aria-label={`One more ${l.name}`}>
                        <Plus aria-hidden size={15} strokeWidth={2} />
                      </button>
                    </span>
                    <button
                      type="button"
                      className={cn(STEP, "text-cream-muted hover:text-ember")}
                      onClick={() => setLines((ls) => ls.filter((x) => x.packageKey !== l.packageKey))}
                      aria-label={`Remove ${l.name}`}
                    >
                      <Trash2 aria-hidden size={16} strokeWidth={1.75} />
                    </button>
                  </span>
                </li>
              ))}
              {lines.length === 0 && <li className="px-3.5 py-4 text-cream-muted">No items. Add one below.</li>}
            </ul>
            {errors.items && <Banner tone="error" title={errors.items} />}
            {canAdd.length > 0 && (
              <SelectField
                size="sm"
                label="Add an item"
                value=""
                onChange={(e) => {
                  const p = canAdd.find((x) => x.id === e.target.value);
                  if (p) setLines((ls) => [...ls, { packageKey: p.id, name: p.name, unitPrice: p.price, quantity: 1 }]);
                }}
              >
                <option value="">Pick from the menu…</option>
                {canAdd.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {formatRm(p.price)}
                    {p.active ? "" : " (hidden on the menu)"}
                  </option>
                ))}
              </SelectField>
            )}
            <dl className={cn("m-0 grid gap-1.5 rounded-card-sm px-3.5 py-3 text-[15px]", money?.tone === "warn" ? "bg-ember/10" : "bg-ink-soft")}>
              {changedTotal && <Sum label="Total before" value={formatRm(order.total)} />}
              <Sum label={changedTotal ? "New total" : "Total"} value={rm(totalCents)} strong />
              {confirmedPaid && <Sum label="You received" value={rm(got)} />}
              {says && <Sum label="Customer says they paid" value={formatRm(order.amountDue)} />}
              {confirmedPaid && got < totalCents && <Sum label="Still to collect" value={rm(totalCents - got)} strong tone="ember" />}
              {confirmedPaid && got > totalCents && <Sum label="Refund to the customer" value={rm(got - totalCents)} strong tone="ember" />}
              {confirmedPaid && got === totalCents && <Sum label="Still to collect" value="Nothing" />}
            </dl>
            {confirmedPaid && got > totalCents && changedTotal && (
              <p className="m-0 text-[14px] text-cream-muted">Saving does not send money back. Refund it yourself, then tap Refund done on the order.</p>
            )}
            {says && changedTotal && (
              <p className="m-0 text-[14px] text-cream-muted">Check what really came into your bank, then confirm that amount on the order.</p>
            )}
          </Section>

          {isAddOn ? (
            <p className="m-0 px-5 py-5 text-[15px] text-cream-muted sm:px-7">
              The date, time, address and contact follow order {order.addOnTo!.reference}. Change them there.
            </p>
          ) : (
            <>
              <Section
                icon={<CalendarClock size={15} strokeWidth={2} />}
                title="Date and time"
                aside={moved ? <span className="text-[14px] font-semibold text-ember">Moved</span> : undefined}
              >
                <Field
                  size="sm"
                  type="date"
                  label="Date"
                  min={today()}
                  value={date}
                  error={errors.date}
                  help={date ? formatDateLabel(date) : undefined}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setOverride(null);
                  }}
                />
                <div className="grid gap-2">
                  <span className="text-[14px] font-semibold text-cream">Time</span>
                  <div role="radiogroup" aria-label="Time" className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3">
                    {options.map((s) => {
                      const own = s.slot === order.timeSlot && date === order.fulfilmentDate;
                      const taken = !!slots.data && s.used >= slots.data.capacity && !own;
                      const on = s.slot === slot;
                      return (
                        <button
                          key={s.slot}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => {
                            setSlot(s.slot);
                            setOverride(null);
                          }}
                          className={cn(
                            "grid min-h-12 place-items-center rounded-card-sm border px-2 py-1.5 text-[14px] font-semibold leading-tight transition-colors",
                            on ? "border-cream bg-cream text-ink" : "border-ink-line text-cream hover:border-ember",
                          )}
                        >
                          {slotLabel(s.slot)}
                          {taken && <span className={cn("text-[12px] font-semibold uppercase tracking-wide", on ? "text-ink/70" : "text-ember")}>Full</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {moved && slots.data?.closed && (
                  <p className="m-0 text-[14px] font-semibold text-ember">{formatDateLabel(date)} is closed on your schedule. You can still book it.</p>
                )}
                {full && !override && <p className="m-0 text-[14px] font-semibold text-ember">That time is already full. You can still book it.</p>}
              </Section>

              <Section icon={<Truck size={15} strokeWidth={2} />} title="Delivery or pickup">
                <div className="grid grid-cols-2 gap-1 rounded-full border border-ink-line p-1" role="radiogroup" aria-label="Delivery or pickup">
                  {(["PICKUP", "DELIVERY"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={type === t}
                      onClick={() => setType(t)}
                      className={cn(
                        "min-h-11 rounded-full px-5 font-semibold transition-colors",
                        type === t ? "bg-cream text-ink" : "text-cream-muted hover:text-cream",
                      )}
                    >
                      {t === "PICKUP" ? "Pickup" : "Delivery"}
                    </button>
                  ))}
                </div>
                {type === "DELIVERY" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field size="sm" className="sm:col-span-2" label="Address" value={addr.line1} error={errors.line1} onChange={(e) => setAddr({ ...addr, line1: e.target.value })} maxLength={160} />
                    <Field size="sm" className="sm:col-span-2" label="Unit, floor or building" optional value={addr.line2} onChange={(e) => setAddr({ ...addr, line2: e.target.value })} maxLength={160} />
                    <Field size="sm" label="Postcode" inputMode="numeric" value={addr.postcode} error={errors.postcode} onChange={(e) => setAddr({ ...addr, postcode: e.target.value })} maxLength={5} />
                    <Field size="sm" label="City" value={addr.city} error={errors.city} onChange={(e) => setAddr({ ...addr, city: e.target.value })} maxLength={80} />
                    <SelectField size="sm" className="sm:col-span-2" label="State" value={addr.state} error={errors.state} onChange={(e) => setAddr({ ...addr, state: e.target.value })}>
                      <option value="">Pick a state…</option>
                      {[...new Set([...(addr.state && !MY_STATES.includes(addr.state) ? [addr.state] : []), ...MY_STATES])].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </SelectField>
                    <TextareaField size="sm" className="sm:col-span-2" label="Notes for the rider" optional rows={2} value={addr.notes} onChange={(e) => setAddr({ ...addr, notes: e.target.value })} maxLength={300} />
                  </div>
                )}
              </Section>

              <Section icon={<UserRound size={15} strokeWidth={2} />} title="Customer">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field size="sm" className="sm:col-span-2" label="Name" value={who.name} error={errors.name} onChange={(e) => setWho({ ...who, name: e.target.value })} maxLength={80} />
                  <Field size="sm" label="Phone" type="tel" value={who.phone} error={errors.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} />
                  <Field size="sm" label="Email" type="email" value={who.email} error={errors.email} onChange={(e) => setWho({ ...who, email: e.target.value })} maxLength={160} />
                </div>
              </Section>
            </>
          )}
        </div>

        <footer className="grid gap-3 border-t border-ink-line px-5 py-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:px-7">
          {override && <Banner tone="error" title={override} />}
          {failed && (
            <Banner tone="error" title={failed.title}>
              {failed.help}
            </Banner>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="cream" chip={false} type="submit" loading={saving} loadingLabel="Saving">
              {override ? "Book it anyway" : "Save changes"}
            </Button>
            <Button size="sm" variant="ghost" onClick={onCancel} disabled={saving}>
              Discard
            </Button>
            <span className="ml-auto grid justify-items-end leading-tight">
              <span className="text-[13px] text-cream-muted">{changedTotal ? "New total" : "Total"}</span>
              <b className="font-display text-[22px] font-extrabold tabular-nums [font-stretch:80%]">{rm(totalCents)}</b>
            </span>
          </div>
          <p className="m-0 text-[13px] text-cream-muted">The customer is emailed the updated order.</p>
        </footer>
      </form>
    </dialog>
  );
}
