"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { ClipboardCheck, History, Minus, PencilLine, Plus, Trash2, TriangleAlert } from "lucide-react";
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
import { Banner, EmptyState, Skeleton } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { useAdmin } from "@/components/admin/admin-context";
import { AdminPage, describeError, LoadError } from "@/components/admin/admin-page";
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
  const [deleting, setDeleting] = useState<ShopInventoryItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const items = q.data;
  const low = items?.filter((i) => i.isLow) ?? [];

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

  return (
    <AdminPage
      title="Stock"
      eyebrow="Bakar & Roast"
      lead="What is in the kitchen right now. You keep the numbers: add what comes in, take off what is used, and recount when you check the shelves. Orders do not change these counts."
    >
      {items === undefined ? (
        q.error ? (
          <LoadError onRetry={q.reload} />
        ) : (
          <div aria-busy="true" className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,1fr)]">
            <div className="grid gap-2">
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-[120px]" />
              ))}
            </div>
            <Skeleton className="h-[420px]" />
          </div>
        )
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,1fr)]">
          <section className="grid min-w-0 content-start gap-3" aria-labelledby="stock-list">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 id="stock-list" className="m-0 text-lg font-bold">
                {items.length} {items.length === 1 ? "item" : "items"}
              </h2>
              {low.length > 0 && (
                <span className="text-[14px] font-semibold text-ember">
                  {low.length} running low
                </span>
              )}
            </div>
            {q.error ? <LoadError onRetry={q.reload} /> : null}
            {notice && (
              <Banner tone={notice.tone} title={notice.title}>
                {notice.help}
              </Banner>
            )}
            {items.length === 0 ? (
              <EmptyState title="No stock items yet">Add the first one, for example whole chickens, with how many you have now.</EmptyState>
            ) : (
              <ul className="m-0 grid list-none gap-2 p-0">
                {items.map((it) => (
                  <ItemRow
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
          <AddItem
            onStart={() => setNotice(null)}
            onAdded={(it) => {
              q.setData((list) => [...(list ?? []), it].sort(byName));
              setNotice({ tone: "ok", title: `${it.name} added with ${amountOf(it.quantity, it.unit)} in stock.` });
            }}
          />
        </div>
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

function ItemRow({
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
  const action = (kind: NonNullable<Panel>["kind"], icon: ReactNode, label: string, aria: string) => (
    <Button size="sm" variant="ghost" onClick={() => onPanel(kind)} aria-label={aria}>
      <span className="inline-flex items-center gap-2">
        {icon}
        {label}
      </span>
    </Button>
  );
  return (
    <li className="grid gap-3 rounded-card-sm bg-ink-raised p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <span className="grid min-w-0 flex-[1_1_200px] gap-0.5">
          <b className="text-base [overflow-wrap:anywhere]">{it.name}</b>
          {it.note && <span className="text-[14px] text-cream-muted [overflow-wrap:anywhere]">{it.note}</span>}
          <span className="text-[14px] text-cream-faint">
            {it.lowStockAt !== null ? `Low at ${amountOf(it.lowStockAt, it.unit)} · ` : ""}
            Changed {when(it.updatedAt)}
          </span>
        </span>
        <span className="grid flex-none justify-items-end gap-1">
          <span className="flex items-baseline gap-1.5">
            <b className="text-[28px] leading-none tabular-nums">{num(it.quantity)}</b>
            {it.unit && <span className="text-cream-muted">{it.unit}</span>}
          </span>
          {it.isLow && (
            <span className="type-admin-meta inline-flex h-7 items-center gap-1.5 rounded-full border border-ember pl-2 pr-2.5 text-ember">
              <TriangleAlert aria-hidden size={14} strokeWidth={1.75} />
              Running low
            </span>
          )}
        </span>
      </div>
      {panel === null && (
        <div className="flex flex-wrap gap-2 border-t border-ink-line pt-3">
          {action("IN", <Plus aria-hidden size={16} strokeWidth={1.75} />, "Stock in", `Add stock to ${it.name}`)}
          {action("OUT", <Minus aria-hidden size={16} strokeWidth={1.75} />, "Stock out", `Take stock from ${it.name}`)}
          {action("COUNT", <ClipboardCheck aria-hidden size={16} strokeWidth={1.75} />, "Recount", `Recount ${it.name}`)}
          {action("HISTORY", <History aria-hidden size={16} strokeWidth={1.75} />, "History", `History of ${it.name}`)}
          {action("EDIT", <PencilLine aria-hidden size={16} strokeWidth={1.75} />, "Edit", `Edit ${it.name}`)}
          <Button size="sm" variant="ghost" onClick={onDelete} aria-label={`Delete ${it.name}`}>
            <span className="inline-flex items-center gap-2">
              <Trash2 aria-hidden size={16} strokeWidth={1.75} />
              Delete
            </span>
          </Button>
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
    <form onSubmit={submit} noValidate className="grid gap-3 border-t border-ink-line pt-3">
      <b>{copy.title}</b>
      <div className="grid items-start gap-3 sm:grid-cols-2">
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
    <form onSubmit={submit} noValidate className="grid gap-3 border-t border-ink-line pt-3">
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
    <div className="grid gap-3 border-t border-ink-line pt-3">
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

function AddItem({ onStart, onAdded }: { onStart: () => void; onAdded: (it: ShopInventoryItem) => void }) {
  const { run } = useAdmin();
  const [d, setD] = useState<Details>(EMPTY);
  const [quantity, setQuantity] = useState("");
  const [errors, setErrors] = useState<DetailErrors>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<Notice>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailed(null);
    onStart();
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
    <Block title="Add a stock item" className="xl:sticky xl:top-6">
      <form onSubmit={submit} noValidate className="grid gap-3">
        <DetailFields value={d} errors={errors} onChange={setD} />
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
        <div>
          <Button size="sm" variant="ember" type="submit" loading={saving} loadingLabel="Adding">
            Add item
          </Button>
        </div>
      </form>
    </Block>
  );
}
