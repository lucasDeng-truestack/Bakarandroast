"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { ClipboardCheck, History, Minus, PencilLine, Plus, Search, Trash2, TriangleAlert } from "lucide-react";
import {
  shopAdminAdjustInventory,
  shopAdminCreateInventoryItem,
  shopAdminDeleteInventoryItem,
  shopAdminInventoryMovements,
  shopAdminListInventory,
  shopAdminUpdateInventoryItem,
  type ShopInventoryItem,
  type ShopInventoryKind,
  type ShopInventoryMovement,
} from "@/lib/shop-api";
import { isSessionGone } from "@/lib/admin-session";
import { cn } from "@/lib/utils";
import { Banner, EmptyState, Skeleton } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { useAdmin } from "@/components/admin/admin-context";
import { AdminPage, describeError, LoadError } from "@/components/admin/admin-page";
import { iconBtn } from "@/components/admin/list-tools";
import { Tile } from "@/components/admin/tile";
import { useAdminQuery } from "@/components/admin/use-admin-query";
import { Block, type Notice } from "@/components/admin/bun-theory/order-parts";

/** Same limits as the backend DTOs (backend/src/modules/shop-inventory/dto). */
const NAME_MAX = 60;
const UNIT_MAX = 12;
const NOTE_MAX = 200;
const QTY_MAX = 100000;

/** 12, 2.5 or 0.25: up to two decimals, no trailing zeros. */
const num = (n: number) => String(Math.round(n * 100) / 100);
const amountOf = (n: number, unit: string) => (unit ? `${num(n)} ${unit}` : num(n));

/** A typed amount: a number from 0 to the limit with up to two decimals, else null. */
function parseAmount(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n <= QTY_MAX ? n : null;
}

const when = (at: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date(at));

const byName = (a: ShopInventoryItem, b: ShopInventoryItem) => a.name.localeCompare(b.name);

type Panel = { id: string; kind: ShopInventoryKind | "EDIT" | "HISTORY" } | null;

const ADJUST: Record<ShopInventoryKind, { title: string; label: string; save: string; saving: string }> = {
  IN: { title: "Stock in", label: "How many came in", save: "Add to stock", saving: "Adding" },
  OUT: { title: "Stock out", label: "How many were used or thrown away", save: "Take from stock", saving: "Saving" },
  COUNT: { title: "Recount", label: "How many are there now", save: "Save count", saving: "Saving" },
};

type Filter = "ALL" | "LOW";

/** Out (nothing left), low (at or below the warn level) or fine. */
const levelOf = (it: ShopInventoryItem): "out" | "low" | "ok" => (it.quantity <= 0 ? "out" : it.isLow ? "low" : "ok");

/**
 * Bakar & Roast kitchen stock: a hand-kept list of what is in the kitchen (whole chickens,
 * charcoal, boxes). Stock in, stock out and recounts each leave a history line. It is not tied
 * to orders or the menu: nothing here changes on its own.
 */
export function ShopInventoryScreen() {
  const { run } = useAdmin();
  const q = useAdminQuery(shopAdminListInventory, []);
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [deleting, setDeleting] = useState<ShopInventoryItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const items = q.data;
  const out = items?.filter((i) => levelOf(i) === "out") ?? [];
  const low = items?.filter((i) => levelOf(i) === "low") ?? [];
  const attention = out.length + low.length;
  const needle = query.trim().toLowerCase();
  const shown = (items ?? []).filter(
    (i) => (filter === "ALL" || levelOf(i) !== "ok") && (!needle || i.name.toLowerCase().includes(needle) || i.note.toLowerCase().includes(needle)),
  );

  const replace = (it: ShopInventoryItem) => q.setData((list) => list?.map((x) => (x.id === it.id ? it : x)).sort(byName));

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await run((t) => shopAdminDeleteInventoryItem(t, deleting.id));
      q.setData((list) => list?.filter((x) => x.id !== deleting.id));
      setNotice({ tone: "ok", title: `${deleting.name} was deleted.` });
    } catch (err) {
      if (!isSessionGone(err)) setNotice({ tone: "error", ...describeError(err) });
    } finally {
      setDeleteBusy(false);
      setDeleting(null);
    }
  };

  const addButton = (
    <Button
      size="sm"
      variant="ember"
      onClick={() => {
        setNotice(null);
        setAdding(true);
      }}
    >
      <span className="inline-flex items-center gap-2">
        <Plus aria-hidden size={16} strokeWidth={2} />
        Add item
      </span>
    </Button>
  );

  return (
    <AdminPage
      title="Stock"
      eyebrow="Bakar & Roast"
      lead="What is in the kitchen right now. You keep the numbers: add what comes in, take off what is used, and recount when you check the shelves. Orders do not change these counts."
      actions={items !== undefined && !adding ? addButton : undefined}
    >
      {items === undefined ? (
        q.error ? (
          <LoadError onRetry={q.reload} />
        ) : (
          <div aria-busy="true" className="grid gap-5">
            <div className="grid grid-cols-3 gap-3">
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-[112px]" />
              ))}
            </div>
            <div className={CARDS}>
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-[220px]" />
              ))}
            </div>
          </div>
        )
      ) : (
        <>
          {items.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              <Tile label="Items" value={items.length} sub="On the list" />
              <Tile label="Running low" value={low.length} sub={low.length ? "Restock soon" : "None"} hot={low.length > 0} />
              <Tile label="Out of stock" value={out.length} sub={out.length ? "Nothing left" : "None"} hot={out.length > 0} />
            </div>
          )}

          {q.error ? <LoadError onRetry={q.reload} /> : null}
          {notice && (
            <Banner tone={notice.tone} title={notice.title}>
              {notice.help}
            </Banner>
          )}

          {adding && (
            <AddItem
              onCancel={() => setAdding(false)}
              onAdded={(it) => {
                q.setData((list) => [...(list ?? []), it].sort(byName));
                setAdding(false);
                setNotice({ tone: "ok", title: `${it.name} added with ${amountOf(it.quantity, it.unit)} in stock.` });
              }}
            />
          )}

          {items.length === 0 ? (
            !adding && (
              <EmptyState title="No stock items yet" action={addButton}>
                Add the first one, for example whole chickens, with how many you have now.
              </EmptyState>
            )
          ) : (
            <section className="grid gap-3" aria-label="Stock items">
              <div className="flex flex-wrap items-center gap-3">
                <label className="relative flex min-w-0 flex-[1_1_240px] items-center sm:max-w-[360px]">
                  <span className="sr-only">Search stock by name or note</span>
                  <Search aria-hidden size={18} strokeWidth={1.75} className="pointer-events-none absolute left-4 text-cream-faint" />
                  <input
                    type="search"
                    value={query}
                    placeholder="Search stock"
                    onChange={(e) => setQuery(e.target.value)}
                    className="min-h-11 w-full rounded-full border border-cream-faint bg-ink-raised pl-11 pr-4 text-cream placeholder:text-cream-faint focus:border-ember focus:outline-none focus:ring-2 focus:ring-ember/25"
                  />
                </label>
                <div role="group" aria-label="Show" className="flex gap-2">
                  {(
                    [
                      ["ALL", `All ${items.length}`],
                      ["LOW", `Low or out ${attention}`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={filter === key}
                      onClick={() => setFilter(key)}
                      className={cn(
                        "min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors",
                        filter === key ? "border-cream bg-cream text-ink" : "border-cream-faint text-cream hover:border-cream",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {shown.length === 0 ? (
                <EmptyState title={filter === "LOW" && !needle ? "Nothing is low or out" : "No items match"}>
                  {filter === "LOW" && !needle ? "Every item is above its warn level." : "Try another name, or show all items."}
                </EmptyState>
              ) : (
                <ul className={cn(CARDS, "m-0 list-none p-0")}>
                  {shown.map((it) => (
                    <ItemCard
                      key={it.id}
                      item={it}
                      panel={panel?.id === it.id ? panel.kind : null}
                      onPanel={(kind) => {
                        setNotice(null);
                        setPanel(kind ? { id: it.id, kind } : null);
                      }}
                      onSaved={(updated, n) => {
                        replace(updated);
                        setPanel(null);
                        setNotice(n);
                      }}
                      onDelete={() => {
                        setNotice(null);
                        setDeleting(it);
                      }}
                    />
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      <Dialog
        open={!!deleting}
        onClose={() => !deleteBusy && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "this item"}?`}
        description="Its count and history are deleted too. This cannot be undone."
        confirmLabel="Delete it"
        cancelLabel="Keep it"
        confirmLoading={deleteBusy}
        confirmLoadingLabel="Deleting"
        onConfirm={() => void remove()}
      />
    </AdminPage>
  );
}

const CARDS = "grid items-start gap-3 md:grid-cols-2 2xl:grid-cols-3";

const LEVEL = {
  ok: { label: "In stock", chip: "border-cream-faint text-cream-muted", bar: "bg-cream" },
  low: { label: "Running low", chip: "border-ember text-ember", bar: "bg-ember" },
  out: { label: "Out of stock", chip: "border-ember bg-ember text-ink", bar: "bg-ember" },
} as const;

/**
 * How full the item is, as a bar with a tick at the warn level. Only for items with a warn
 * level: the bar is full at three times that level, so the tick sits a third of the way along.
 */
function LevelBar({ item: it }: { item: ShopInventoryItem }) {
  if (it.lowStockAt === null || it.lowStockAt <= 0) return null;
  const full = it.lowStockAt * 3;
  const pct = Math.max(0, Math.min(100, (it.quantity / full) * 100));
  return (
    <div className="grid gap-1.5" aria-hidden>
      <div className="relative h-2 rounded-full bg-ink-line">
        <div className={cn("h-full rounded-full transition-[width] duration-500", LEVEL[levelOf(it)].bar)} style={{ width: `${pct}%` }} />
        <span className="absolute -top-1 left-1/3 h-4 w-px bg-cream-faint" />
      </div>
      <span className="text-[13px] text-cream-faint">Warns at {amountOf(it.lowStockAt, it.unit)}</span>
    </div>
  );
}

function ItemCard({
  item: it,
  panel,
  onPanel,
  onSaved,
  onDelete,
}: {
  item: ShopInventoryItem;
  panel: NonNullable<Panel>["kind"] | null;
  onPanel: (kind: NonNullable<Panel>["kind"] | null) => void;
  onSaved: (updated: ShopInventoryItem, notice: Notice) => void;
  onDelete: () => void;
}) {
  const level = levelOf(it);
  const icon = (label: string, node: ReactNode, onClick: () => void) => (
    <button type="button" className={iconBtn} aria-label={`${label} ${it.name}`} title={label} onClick={onClick}>
      {node}
    </button>
  );
  return (
    <li
      className={cn(
        "grid content-start gap-4 rounded-card-sm bg-ink-raised p-5",
        level !== "ok" && "shadow-[inset_0_0_0_1.5px_theme(colors.ember.DEFAULT)]",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="grid min-w-0 gap-1">
          <b className="text-lg leading-tight [overflow-wrap:anywhere]">{it.name}</b>
          {it.note && <span className="text-[14px] text-cream-muted [overflow-wrap:anywhere]">{it.note}</span>}
        </span>
        <span className={cn("type-admin-meta inline-flex h-7 flex-none items-center gap-1.5 rounded-full border px-2.5", LEVEL[level].chip)}>
          {level !== "ok" && <TriangleAlert aria-hidden size={14} strokeWidth={1.75} />}
          {LEVEL[level].label}
        </span>
      </div>

      <div className="flex items-baseline gap-2">
        <b
          className={cn(
            "font-display text-[56px] font-extrabold leading-[0.86] tabular-nums [font-stretch:80%]",
            level !== "ok" && "text-ember",
          )}
        >
          {num(it.quantity)}
        </b>
        <span className="text-cream-muted">{it.unit ? `${it.unit} in stock` : "in stock"}</span>
      </div>

      <LevelBar item={it} />

      {panel === null && (
        <div className="grid gap-3 border-t border-ink-line pt-4">
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="cream" className="w-full" onClick={() => onPanel("IN")} aria-label={`Add stock to ${it.name}`}>
              <span className="inline-flex items-center gap-2">
                <Plus aria-hidden size={16} strokeWidth={2} />
                Stock in
              </span>
            </Button>
            <Button size="sm" variant="ghost" className="w-full" onClick={() => onPanel("OUT")} aria-label={`Take stock from ${it.name}`}>
              <span className="inline-flex items-center gap-2">
                <Minus aria-hidden size={16} strokeWidth={2} />
                Stock out
              </span>
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] text-cream-faint">Changed {when(it.updatedAt)}</span>
            <span className="flex gap-2">
              {icon("Recount", <ClipboardCheck aria-hidden size={18} strokeWidth={1.75} />, () => onPanel("COUNT"))}
              {icon("History of", <History aria-hidden size={18} strokeWidth={1.75} />, () => onPanel("HISTORY"))}
              {icon("Edit", <PencilLine aria-hidden size={18} strokeWidth={1.75} />, () => onPanel("EDIT"))}
              {icon("Delete", <Trash2 aria-hidden size={18} strokeWidth={1.75} />, onDelete)}
            </span>
          </div>
        </div>
      )}
      {(panel === "IN" || panel === "OUT" || panel === "COUNT") && (
        <AdjustForm item={it} kind={panel} onCancel={() => onPanel(null)} onSaved={onSaved} />
      )}
      {panel === "EDIT" && <EditForm item={it} onCancel={() => onPanel(null)} onSaved={onSaved} />}
      {panel === "HISTORY" && <HistoryList item={it} onClose={() => onPanel(null)} />}
    </li>
  );
}

function AdjustForm({
  item: it,
  kind,
  onCancel,
  onSaved,
}: {
  item: ShopInventoryItem;
  kind: ShopInventoryKind;
  onCancel: () => void;
  onSaved: (updated: ShopInventoryItem, notice: Notice) => void;
}) {
  const { run } = useAdmin();
  const copy = ADJUST[kind];
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<Notice>(null);

  const typed = parseAmount(amount);
  // What the count becomes, shown before saving so a slip is seen.
  const after = typed === null ? null : kind === "COUNT" ? typed : kind === "IN" ? it.quantity + typed : it.quantity - typed;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailed(null);
    if (typed === null || (kind !== "COUNT" && typed === 0)) {
      setError(kind === "COUNT" ? "Enter a number, 0 or more." : "Enter a number above 0.");
      return;
    }
    if (after !== null && after < 0) {
      setError(`Only ${amountOf(it.quantity, it.unit)} in stock.`);
      return;
    }
    setError(undefined);
    setSaving(true);
    try {
      const updated = await run((t) => shopAdminAdjustInventory(t, it.id, { kind, amount: typed, note: note.trim() || undefined }));
      onSaved(updated, { tone: "ok", title: `${updated.name}: ${amountOf(updated.quantity, updated.unit)} in stock now.` });
    } catch (err) {
      if (!isSessionGone(err)) setFailed({ tone: "error", ...describeError(err) });
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3 border-t border-ink-line pt-4">
      <b>{copy.title}</b>
      <div className="grid items-start gap-3">
        <Field
          size="sm"
          label={it.unit ? `${copy.label} (${it.unit})` : copy.label}
          inputMode="decimal"
          autoFocus
          autoComplete="off"
          value={amount}
          error={error}
          help={
            after !== null && after >= 0
              ? `Stock goes from ${amountOf(it.quantity, it.unit)} to ${amountOf(after, it.unit)}.`
              : `${amountOf(it.quantity, it.unit)} in stock now.`
          }
          onChange={(e) => setAmount(e.target.value)}
        />
        <Field
          size="sm"
          label="Note"
          optional
          autoComplete="off"
          maxLength={NOTE_MAX}
          value={note}
          placeholder={kind === "IN" ? "Supplier delivery" : kind === "OUT" ? "Used for Saturday orders" : undefined}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      {failed && (
        <Banner tone="error" title={failed.title}>
          {failed.help}
        </Banner>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="cream" type="submit" loading={saving} loadingLabel={copy.saving}>
          {copy.save}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Name, unit, low level and note, shared by Add and Edit. */
type Details = { name: string; unit: string; low: string; note: string };
type DetailErrors = Partial<Record<"name" | "low" | "quantity", string>>;

function checkDetails(d: Details): { errors: DetailErrors; low: number | null } {
  const errors: DetailErrors = {};
  if (!d.name.trim()) errors.name = "Give the item a name.";
  const low = d.low.trim() ? parseAmount(d.low) : null;
  if (d.low.trim() && low === null) errors.low = "Enter a number, or leave it empty.";
  return { errors, low };
}

function DetailFields({
  value: d,
  errors,
  onChange,
  autoFocus,
}: {
  value: Details;
  errors: DetailErrors;
  onChange: (next: Details) => void;
  autoFocus?: boolean;
}) {
  return (
    <>
      <Field
        size="sm"
        label="Name"
        autoFocus={autoFocus}
        autoComplete="off"
        maxLength={NAME_MAX}
        placeholder="Whole chicken"
        value={d.name}
        error={errors.name}
        onChange={(e) => onChange({ ...d, name: e.target.value })}
      />
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Field
          size="sm"
          label="Counted in"
          optional
          autoComplete="off"
          maxLength={UNIT_MAX}
          placeholder="pcs, kg, box"
          value={d.unit}
          onChange={(e) => onChange({ ...d, unit: e.target.value })}
        />
        <Field
          size="sm"
          label="Warn me at"
          optional
          inputMode="decimal"
          autoComplete="off"
          value={d.low}
          error={errors.low}
          help="Shows Running low at this count or below."
          onChange={(e) => onChange({ ...d, low: e.target.value })}
        />
      </div>
      <Field
        size="sm"
        label="Note"
        optional
        autoComplete="off"
        maxLength={NOTE_MAX}
        placeholder="Supplier, size, where it is kept"
        value={d.note}
        onChange={(e) => onChange({ ...d, note: e.target.value })}
      />
    </>
  );
}

function EditForm({
  item: it,
  onCancel,
  onSaved,
}: {
  item: ShopInventoryItem;
  onCancel: () => void;
  onSaved: (updated: ShopInventoryItem, notice: Notice) => void;
}) {
  const { run } = useAdmin();
  const [d, setD] = useState<Details>({ name: it.name, unit: it.unit, low: it.lowStockAt === null ? "" : num(it.lowStockAt), note: it.note });
  const [errors, setErrors] = useState<DetailErrors>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<Notice>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailed(null);
    const checked = checkDetails(d);
    setErrors(checked.errors);
    if (Object.keys(checked.errors).length) return;
    setSaving(true);
    try {
      const updated = await run((t) =>
        shopAdminUpdateInventoryItem(t, it.id, { name: d.name.trim(), unit: d.unit.trim(), lowStockAt: checked.low, note: d.note.trim() }),
      );
      onSaved(updated, { tone: "ok", title: `${updated.name} saved.` });
    } catch (err) {
      if (!isSessionGone(err)) setFailed({ tone: "error", ...describeError(err) });
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3 border-t border-ink-line pt-4">
      <DetailFields value={d} errors={errors} onChange={setD} autoFocus />
      <p className="m-0 text-[14px] text-cream-muted">To change the count, use Stock in, Stock out or Recount.</p>
      {failed && (
        <Banner tone="error" title={failed.title}>
          {failed.help}
        </Banner>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="cream" type="submit" loading={saving} loadingLabel="Saving">
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const KIND_LABEL: Record<ShopInventoryKind, string> = { IN: "Stock in", OUT: "Stock out", COUNT: "Recount" };

function HistoryList({ item: it, onClose }: { item: ShopInventoryItem; onClose: () => void }) {
  // Reloads when the count changes, so a new line shows without reopening.
  const q = useAdminQuery((t) => shopAdminInventoryMovements(t, it.id), [it.id, it.quantity]);
  return (
    <div className="grid gap-3 border-t border-ink-line pt-4">
      <b>History</b>
      {q.data === undefined ? (
        q.error ? (
          <LoadError onRetry={q.reload} />
        ) : (
          <Skeleton className="h-20" />
        )
      ) : q.data.length === 0 ? (
        <p className="m-0 text-cream-muted">No changes yet.</p>
      ) : (
        <>
          <ul className="m-0 grid list-none gap-0 p-0">
            {q.data.map((m: ShopInventoryMovement) => (
              <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-ink-line py-2 last:border-b-0">
                <span className="grid min-w-0 gap-0.5">
                  <span>
                    <b>{KIND_LABEL[m.kind]}</b>
                    <span className="tabular-nums">
                      {" "}
                      {m.delta > 0 ? "+" : "−"}
                      {num(Math.abs(m.delta))}
                    </span>
                    {m.note && <span className="text-cream-muted [overflow-wrap:anywhere]"> · {m.note}</span>}
                  </span>
                  <span className="text-[14px] text-cream-faint">
                    {when(m.createdAt)}
                    {m.byName ? ` · ${m.byName}` : ""}
                  </span>
                </span>
                <span className="text-[14px] text-cream-muted tabular-nums">Left {amountOf(m.balance, it.unit)}</span>
              </li>
            ))}
          </ul>
          {q.data.length >= 50 && <p className="m-0 text-[14px] text-cream-faint">Showing the latest 50 changes.</p>}
        </>
      )}
      <div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}

const EMPTY: Details = { name: "", unit: "", low: "", note: "" };

function AddItem({ onCancel, onAdded }: { onCancel: () => void; onAdded: (it: ShopInventoryItem) => void }) {
  const { run } = useAdmin();
  const [d, setD] = useState<Details>(EMPTY);
  const [quantity, setQuantity] = useState("");
  const [errors, setErrors] = useState<DetailErrors>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<Notice>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailed(null);
    const checked = checkDetails(d);
    const opening = quantity.trim() ? parseAmount(quantity) : 0;
    if (opening === null) checked.errors.quantity = "Enter a number, or leave it empty for 0.";
    setErrors(checked.errors);
    if (Object.keys(checked.errors).length || opening === null) return;
    setSaving(true);
    try {
      const created = await run((t) =>
        shopAdminCreateInventoryItem(t, {
          name: d.name.trim(),
          unit: d.unit.trim(),
          lowStockAt: checked.low,
          note: d.note.trim(),
          quantity: opening,
        }),
      );
      setD(EMPTY);
      setQuantity("");
      onAdded(created);
    } catch (err) {
      if (!isSessionGone(err)) setFailed({ tone: "error", ...describeError(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Block title="Add a stock item" className="max-w-[640px] p-5">
      <form onSubmit={submit} noValidate className="grid gap-3">
        <DetailFields value={d} errors={errors} onChange={setD} autoFocus />
        <Field
          size="sm"
          label="In stock now"
          optional
          inputMode="decimal"
          autoComplete="off"
          value={quantity}
          error={errors.quantity}
          help="Empty starts the count at 0."
          onChange={(e) => setQuantity(e.target.value)}
        />
        {failed && (
          <Banner tone="error" title={failed.title}>
            {failed.help}
          </Banner>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ember" type="submit" loading={saving} loadingLabel="Adding">
            Add item
          </Button>
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        </div>
      </form>
    </Block>
  );
}
