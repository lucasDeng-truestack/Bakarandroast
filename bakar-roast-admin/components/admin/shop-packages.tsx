"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRightLeft, Check, ChevronDown, Package, Pencil, Plus, RefreshCw, Shapes, Store, Trash2, Utensils } from "lucide-react";
import {
  shopAdminListPackages,
  shopAdminDeletePackages,
  shopAdminMovePackages,
  shopAdminHouseKitchen,
  shopAdminRenameKitchen,
  shopAdminReorderPackages,
  shopAdminUpdatePackage,
  SHOP_CATERER_DEFAULT,
  type ShopItemKind,
  type ShopPackageAdmin,
} from "@/lib/shop-api";
import { moneyCents } from "@/lib/bun-theory";
import { formatRM } from "@/lib/admin";
import { isSessionGone } from "@/lib/admin-session";
import { cn } from "@/lib/utils";
import { Banner, EmptyState, Skeleton } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Dialog } from "@/components/ui/dialog";
import { SelectMenu } from "@/components/ui/select-menu";
import { Toggle } from "@/components/ui/toggle";
import { useAdmin } from "@/components/admin/admin-context";
import { AdminActionBar, AdminPage, describeError, LoadError } from "@/components/admin/admin-page";
import { OrderArrows, useSerial } from "@/components/admin/list-tools";
import type { Notice } from "@/components/admin/bun-theory/order-parts";
import { MenuPhoto } from "@/components/admin/bun-theory/menu-photo";
import { useAdminQuery } from "@/components/admin/use-admin-query";

export const PACKAGE_LIST = "/admin/shop-packages";
/** The Kitchens page: every kitchen, with rename. */
export const KITCHEN_LIST = `${PACKAGE_LIST}/kitchens`;

/**
 * Our own kitchen's name, as saved in settings (the owner can rename it). `ready` turns true once
 * it has loaded, or failed, in which case the old default stands in.
 */
export function useHouseKitchen() {
  const q = useAdminQuery((t) => shopAdminHouseKitchen(t), []);
  return {
    house: q.data?.name ?? SHOP_CATERER_DEFAULT,
    ready: q.data !== undefined || !!q.error,
    setHouse: (name: string) => q.setData(() => ({ name })),
  };
}

/** The menu list on this kitchen's tab, with an optional "done" message for it to show. */
export function menuHref(kitchen: string, done?: { done: string; name: string }): string {
  const q = new URLSearchParams();
  if (kitchen) q.set("kitchen", kitchen);
  if (done) {
    q.set("done", done.done);
    q.set("name", done.name);
  }
  const qs = q.toString();
  return qs ? `${PACKAGE_LIST}?${qs}` : PACKAGE_LIST;
}

/** Opens the editor for a new item: in a kitchen, or with "Add a new kitchen" already chosen. */
export function newItemHref(kind: ShopItemKind, kitchen: string | "new"): string {
  const q = new URLSearchParams();
  if (kind === "ADDON") q.set("kind", "ADDON");
  if (kitchen) q.set("kitchen", kitchen);
  const qs = q.toString();
  return `${PACKAGE_LIST}/new${qs ? `?${qs}` : ""}`;
}

/**
 * One "Add" button with a short menu: what can be added on this kitchen's tab, and a new kitchen.
 * Closes on Escape, on a click outside, or when a choice is made.
 */
function AddMenu({ kitchen, ours }: { kitchen: string; ours: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    wrap.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const choices = [
    ...(ours
      ? [
          { href: newItemHref("PACKAGE", kitchen), label: "Package", hint: "A set spread, with a list of what is included", Icon: Package },
          { href: newItemHref("ADDON", kitchen), label: "Single item", hint: "One dish, side or cake. Orders on its own or with a package", Icon: Utensils },
        ]
      : [{ href: newItemHref("ADDON", kitchen), label: "Item", hint: `Something ${kitchen} makes`, Icon: Utensils }]),
    { href: newItemHref("ADDON", "new"), label: "New kitchen", hint: "A caterer or bakery, with its own tab", Icon: Store },
  ];

  return (
    <div ref={wrap} className="relative">
      <Button size="sm" ref={button} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="inline-flex items-center gap-2">
          <Plus aria-hidden size={16} strokeWidth={1.75} />
          Add
          <ChevronDown aria-hidden size={16} className={cn("transition-transform", open && "rotate-180")} />
        </span>
      </Button>
      {open && (
        <div
          role="menu"
          aria-label="Add to the menu"
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            const items = [...(wrap.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
            const i = items.indexOf(document.activeElement as HTMLElement);
            items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
          }}
          className="absolute left-0 top-full z-30 mt-1.5 grid w-[320px] lg:left-auto lg:right-0 max-w-[calc(100vw-32px)] gap-0.5 rounded-card-sm border border-cream-faint bg-ink-raised p-1.5 shadow-[0_12px_32px_rgb(40_30_20/0.16)] animate-fade-in"
        >
          {choices.map(({ href, label, hint, Icon }, i) => (
            <Link
              key={label}
              href={href}
              role="menuitem"
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-start gap-3 rounded-[10px] px-2.5 py-2 text-cream no-underline outline-none hover:bg-ember/10 focus-visible:bg-ember/10",
                i === choices.length - 1 && "mt-1 border-t border-ink-line pt-2.5",
              )}
            >
              <Icon aria-hidden size={18} className="mt-0.5 flex-none text-ember" />
              <span className="grid">
                <span className="font-semibold">{label}</span>
                <span className="type-small text-cream-muted">{hint}</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** What the editor reports back after it leaves (?done=…&name=…). */
function doneNotice(done: string | null, name: string): Notice {
  if (done === "added") return { tone: "ok", title: `Added ${name}.`, help: "It is on the order page if it is shown." };
  if (done === "saved") return { tone: "ok", title: `Saved ${name}.`, help: "Changes are live on the order page." };
  if (done === "deleted") return { tone: "ok", title: `Deleted ${name}.`, help: "Past orders keep their own copy of it." };
  return null;
}

/**
 * The Bakar & Roast menu, one tab per kitchen (ours first), each in menu order. Each row has its
 * cover photo and price, arrows to move it within its tab, a switch for showing it, and Edit.
 * Adding, editing and deleting happen on the editor screen. The tab lives in the URL (?kitchen=…).
 */
export function ShopPackagesScreen() {
  const params = useSearchParams();
  const { run } = useAdmin();
  const serial = useSerial();
  const q = useAdminQuery((t) => shopAdminListPackages(t), []);
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>(() => doneNotice(params.get("done"), params.get("name") ?? "the item"));
  const [busy, setBusy] = useState<string | null>(null);
  // Edit mode: the tick boxes slide in and the bottom bar moves or deletes what is ticked.
  // Shift-click ticks a run from the last box ticked.
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const lastPick = useRef<number | null>(null);
  // The items the Move dialog is for: the ticked ones, or one row's own Move.
  const [moveIds, setMoveIds] = useState<string[]>([]);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveTo, setMoveTo] = useState("");
  const [moveNew, setMoveNew] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  // Change type: make the ticked items single items or packages.
  const [kindOpen, setKindOpen] = useState(false);
  const [kindTo, setKindTo] = useState<ShopItemKind>("ADDON");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState("");

  const { house, ready: houseReady, setHouse } = useHouseKitchen();
  const all = houseReady ? q.data : undefined;
  // Kitchens in menu order: ours first, then where each one's first item sits.
  const kitchens = all ? [house, ...new Set(all.map((p) => p.caterer).filter((c) => c !== house))] : [house];
  const asked = params.get("kitchen");
  const kitchen = asked && kitchens.includes(asked) ? asked : house;
  const ours = kitchen === house;
  const list = all?.filter((p) => p.caterer === kitchen);
  const countOf = (k: string) => all?.filter((p) => p.caterer === k).length;

  // The message was read; drop it from the URL so a reload does not repeat it.
  useEffect(() => {
    if (params.get("done")) window.history.replaceState(null, "", menuHref(kitchen));
  }, [params, kitchen]);

  const toggle = async (pkg: ShopPackageAdmin, on: boolean) => {
    setNotice(null);
    setBusy(pkg.id);
    q.setData((cur) => cur?.map((p) => (p.id === pkg.id ? { ...p, active: on } : p)));
    try {
      const saved = await run((t) => shopAdminUpdatePackage(t, pkg.id, { active: on }));
      q.setData((cur) => cur?.map((p) => (p.id === saved.id ? saved : p)));
      setNotice({ tone: "ok", title: on ? `${pkg.name} is on the order page.` : `${pkg.name} is hidden from the order page.` });
    } catch (err) {
      q.setData((cur) => cur?.map((p) => (p.id === pkg.id ? { ...p, active: !on } : p)));
      if (!isSessionGone(err)) setNotice({ tone: "error", ...describeError(err) });
    } finally {
      setBusy(null);
    }
  };

  // The list changes at once, then the whole order is sent. Sends run one at a time, so the
  // last tap always wins on the server.
  const move = async (index: number, dir: -1 | 1) => {
    if (!list || !all) return;
    const j = index + dir;
    if (j < 0 || j >= list.length) return;
    // Swap the two rows where they sit in the whole menu, so the other tab keeps its order.
    const a = all.indexOf(list[index]);
    const b = all.indexOf(list[j]);
    const next = [...all];
    [next[a], next[b]] = [next[b], next[a]];
    setNotice(null);
    q.setData(() => next);
    try {
      await serial(() => run((t) => shopAdminReorderPackages(t, next.map((p) => p.id))));
    } catch (err) {
      if (!isSessionGone(err)) setNotice({ tone: "error", ...describeError(err) });
      void q.reload();
    }
  };

  const pickedHere = list?.filter((p) => picked.has(p.id)) ?? [];
  const allPicked = !!list && list.length > 0 && pickedHere.length === list.length;
  const itemsWord = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;
  /** Tick or untick row `index`; with Shift, every row from the last one ticked gets the same state. */
  const pick = (index: number, shift: boolean) => {
    if (!list) return;
    const id = list[index].id;
    // Read the anchor now: React may run the updater after lastPick has moved on.
    const anchor = shift ? lastPick.current : null;
    const from = anchor !== null ? Math.min(anchor, index) : index;
    const to = anchor !== null ? Math.max(anchor, index) : index;
    setPicked((cur) => {
      const next = new Set(cur);
      const on = !cur.has(id);
      for (let k = from; k <= to; k++) {
        const kid = list[k]?.id;
        if (!kid) continue;
        if (on) next.add(kid);
        else next.delete(kid);
      }
      return next;
    });
    lastPick.current = index;
  };
  const clearPicks = () => {
    setPicked(new Set());
    lastPick.current = null;
  };
  const stopEditing = () => {
    setEditing(false);
    clearPicks();
  };
  const openMove = (ids: string[]) => {
    setMoveIds(ids);
    setMoveTo(kitchens.find((k) => k !== kitchen) ?? NEW);
    setMoveNew("");
    setBulkError("");
    setMoveOpen(true);
  };
  const NEW = "__new__";
  const moveTarget = moveTo === NEW ? moveNew.trim() : moveTo;

  const moveItems = async () => {
    if (!moveTarget) return setBulkError(moveTo === NEW ? "Enter the new kitchen's name." : "Choose a kitchen.");
    setBulkBusy(true);
    setBulkError("");
    try {
      const ids = moveIds;
      const fresh = await run((t) => shopAdminMovePackages(t, ids, moveTarget));
      q.setData(() => fresh);
      setMoveOpen(false);
      clearPicks();
      setNotice({ tone: "ok", title: `Moved ${itemsWord(ids.length)} to ${moveTarget}.`, help: "The order page shows them under that kitchen now." });
      // A kitchen with nothing left drops off: go back to ours.
      if (!fresh.some((p) => p.caterer === kitchen)) router.replace(menuHref(house), { scroll: false });
    } catch (err) {
      if (!isSessionGone(err)) setBulkError(describeError(err).title);
    } finally {
      setBulkBusy(false);
    }
  };

  const deleteItems = async () => {
    setBulkBusy(true);
    setBulkError("");
    try {
      const ids = pickedHere.map((p) => p.id);
      const fresh = await run((t) => shopAdminDeletePackages(t, ids));
      q.setData(() => fresh);
      setDeleteOpen(false);
      clearPicks();
      setNotice({ tone: "ok", title: `Deleted ${itemsWord(ids.length)}.`, help: "Past orders keep their own copy of each one." });
      // A kitchen with nothing left drops off: go back to ours.
      if (!fresh.some((p) => p.caterer === kitchen)) router.replace(menuHref(house), { scroll: false });
    } catch (err) {
      if (!isSessionGone(err)) setBulkError(describeError(err).title);
    } finally {
      setBulkBusy(false);
    }
  };

  const openKind = () => {
    // Start on the type most of the ticked items are not, so one tap usually does it.
    const singles = pickedHere.filter((p) => p.kind === "ADDON").length;
    setKindTo(singles > pickedHere.length / 2 ? "PACKAGE" : "ADDON");
    setBulkError("");
    setKindOpen(true);
  };
  const kindWord = (k: ShopItemKind, n = 1) => (k === "ADDON" ? (n === 1 ? "a single item" : "single items") : n === 1 ? "a package" : "packages");

  // One update per item (there are only a handful); the list is refreshed from the replies.
  const changeKind = async () => {
    const ids = pickedHere.filter((p) => p.kind !== kindTo).map((p) => p.id);
    const n = pickedHere.length;
    if (ids.length === 0) {
      setKindOpen(false);
      clearPicks();
      return setNotice({ tone: "ok", title: n === 1 ? `It is already ${kindWord(kindTo)}.` : `They are already ${kindWord(kindTo, 2)}.` });
    }
    setBulkBusy(true);
    setBulkError("");
    try {
      const saved = await Promise.all(ids.map((id) => run((t) => shopAdminUpdatePackage(t, id, { kind: kindTo }))));
      const byId = new Map(saved.map((x) => [x.id, x]));
      q.setData((cur) => cur?.map((x) => byId.get(x.id) ?? x));
      setKindOpen(false);
      clearPicks();
      setNotice({
        tone: "ok",
        title: `Changed ${itemsWord(ids.length)} to ${kindWord(kindTo, ids.length)}.`,
        help: `${ids.length === 1 ? "It shows" : "They show"} under ${kindTo === "ADDON" ? "Single items" : "Packages"} on the order page.`,
      });
    } catch (err) {
      if (!isSessionGone(err)) setBulkError(describeError(err).title);
      void q.reload();
    } finally {
      setBulkBusy(false);
    }
  };

  const none = pickedHere.length === 0;
  const selectionBar = (phone: boolean) => (
    <div
      role="region"
      aria-label="Edit the menu"
      className={cn(
        "flex flex-wrap items-center gap-2 motion-safe:animate-bar-up",
        phone
          ? "w-full"
          : "mx-auto w-fit rounded-full border border-ember/40 bg-ink-raised py-2 pl-5 pr-2 shadow-[0_12px_32px_rgb(40_30_20/0.18)]",
      )}
    >
      <span className={cn("font-semibold text-cream", phone && "basis-full text-[15px]")}>
        {/* The key replays the pop each time the count changes. */}
        <span key={pickedHere.length} className="inline-block motion-safe:animate-pop">
          {none ? "Tap items to select" : `${pickedHere.length} selected`}
        </span>
        {!allPicked && list && list.length > 0 && (
          <button
            type="button"
            onClick={() => setPicked(new Set(list.map((p) => p.id)))}
            className="ml-3 font-semibold text-cream-muted underline underline-offset-4 hover:text-cream"
          >
            Select all {list.length}
          </button>
        )}
        {allPicked && (
          <button
            type="button"
            onClick={clearPicks}
            className="ml-3 font-semibold text-cream-muted underline underline-offset-4 hover:text-cream"
          >
            Select none
          </button>
        )}
      </span>
      <Button size="sm" disabled={none} onClick={() => openMove(pickedHere.map((p) => p.id))} className={cn(phone && "flex-1")}>
        <span className="inline-flex items-center gap-2">
          <ArrowRightLeft aria-hidden size={16} strokeWidth={1.75} />
          Move to kitchen
        </span>
      </Button>
      <Button size="sm" variant="ghost" disabled={none} onClick={openKind} className={cn(phone && "flex-1")}>
        <span className="inline-flex items-center gap-2">
          <Shapes aria-hidden size={16} strokeWidth={1.75} />
          Change type
        </span>
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={none}
        onClick={() => {
          setBulkError("");
          setDeleteOpen(true);
        }}
        className={cn(phone && "flex-1")}
      >
        <span className="inline-flex items-center gap-2">
          <Trash2 aria-hidden size={16} strokeWidth={1.75} />
          Delete
        </span>
      </Button>
      <Button size="sm" variant="cream" onClick={stopEditing}>
        <span className="inline-flex items-center gap-2">
          <Check aria-hidden size={16} strokeWidth={2} />
          Done
        </span>
      </Button>
    </div>
  );

  return (
    <AdminPage
      eyebrow="Bakar & Roast"
      title="Menu"
      lead="Everything customers can order, one tab per kitchen, as on the order page. Rename a kitchen or see them all under Kitchens."
      actions={
        <>
          <Button size="sm" variant="ghost" onClick={() => void q.reload()} loading={q.loading && list !== undefined} loadingLabel="Refreshing">
            <span className="inline-flex items-center gap-2">
              <RefreshCw aria-hidden size={16} strokeWidth={1.75} />
              Refresh
            </span>
          </Button>
          <Button size="sm" variant="ghost" href={KITCHEN_LIST}>
            <span className="inline-flex items-center gap-2">
              <Store aria-hidden size={16} strokeWidth={1.75} />
              Kitchens
            </span>
          </Button>
          <Button
            size="sm"
            variant={editing ? "cream" : "ghost"}
            aria-pressed={editing}
            disabled={!list || list.length === 0}
            onClick={() => (editing ? stopEditing() : setEditing(true))}
          >
            <span className="inline-flex items-center gap-2">
              {editing ? <Check aria-hidden size={16} strokeWidth={2} /> : <Pencil aria-hidden size={16} strokeWidth={1.75} />}
              {editing ? "Done" : "Edit"}
            </span>
          </Button>
          <AddMenu kitchen={kitchen} ours={ours} />
        </>
      }
    >
      {notice && (
        <Banner tone={notice.tone} title={notice.title}>
          {notice.help}
        </Banner>
      )}

      <div role="tablist" aria-label="Kitchens" className="flex flex-wrap gap-2">
        {kitchens.map((k) => {
          const on = kitchen === k;
          const count = countOf(k);
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => {
                setNotice(null);
                clearPicks();
                router.replace(menuHref(k), { scroll: false });
              }}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-full border px-5 text-left font-semibold transition-colors",
                on ? "border-cream bg-cream text-ink" : "border-cream-faint text-cream hover:border-ember",
              )}
            >
              {k}
              {count !== undefined && (
                <span className={cn("tabular-nums", on ? "text-ink/70" : "text-cream-muted")}>{count}</span>
              )}
            </button>
          );
        })}
      </div>

      {list === undefined ? (
        q.error ? (
          <LoadError onRetry={q.reload} />
        ) : (
          <div aria-busy="true" className="grid gap-2">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-[92px]" />
            ))}
          </div>
        )
      ) : (
        <>
          {q.error ? <LoadError onRetry={q.reload} /> : null}
          {list.length === 0 ? (
            <EmptyState
              title="Nothing on the menu yet."
              action={
                <Button size="sm" variant="cream" href={newItemHref("PACKAGE", kitchen)}>
                  Add a package
                </Button>
              }
            >
              Add one so customers have something to order.
            </EmptyState>
          ) : (
            <>
              {list.every((p) => !p.active) && (
                <Banner tone="error" title={`Everything from ${kitchen} is hidden.`}>
                  Customers do not see this kitchen until one of its items is shown.
                </Banner>
              )}
              <ul className="m-0 grid list-none gap-2 p-0">
                {list.map((pkg, i) => (
                  <li
                    key={pkg.id}
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-3 rounded-card-sm border bg-ink-raised px-3.5 py-3",
                      "transition-[border-color,background-color,transform] duration-200 motion-reduce:transition-none",
                      editing && picked.has(pkg.id) ? "border-ember bg-ember/[0.06]" : "border-transparent",
                      editing && "active:scale-[0.995]",
                    )}
                  >
                    {/* The tick box slides in with Edit and out with Done (the negative margin eats the row gap). */}
                    <div
                      className={cn(
                        "flex-none overflow-hidden transition-all duration-300 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none",
                        editing ? "w-5 opacity-100" : "-mr-3 w-0 opacity-0",
                      )}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${pkg.name}`}
                        title="Select. Shift-click to select a run."
                        tabIndex={editing ? 0 : -1}
                        disabled={!editing}
                        className="block size-5 cursor-pointer accent-[rgb(200_80_30)] transition-transform duration-150 checked:scale-110 motion-reduce:transition-none"
                        checked={picked.has(pkg.id)}
                        onChange={() => {}}
                        onClick={(e) => pick(i, e.shiftKey)}
                      />
                    </div>
                    {/* While editing, the photo and text tick the row too, so a wide target works with Shift. */}
                    <div
                      onClick={
                        editing
                          ? (e) => {
                              if (e.shiftKey) window.getSelection()?.removeAllRanges();
                              pick(i, e.shiftKey);
                            }
                          : undefined
                      }
                      className={cn(
                        "flex min-w-0 flex-[1_1_260px] items-center gap-3",
                        editing && "cursor-pointer select-none",
                        !pkg.active && "opacity-50",
                      )}
                    >
                      <div aria-hidden className="w-[72px] flex-none">
                        <MenuPhoto url={pkg.images[0]} alt="" sizes="72px" className="h-[54px] rounded-[10px]" />
                      </div>
                      <div className="grid min-w-0 gap-0.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <b className="[overflow-wrap:anywhere]">{pkg.name}</b>
                          {ours && pkg.kind === "ADDON" && (
                            <span className="rounded-full bg-ember/15 px-2 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-ember">
                              Single item
                            </span>
                          )}
                        </span>
                        <span className="text-sm">
                          <b className="tabular-nums">{formatRM(moneyCents(pkg.price) ?? 0)}</b>
                          {pkg.tagline ? <span className="text-cream-muted"> · {pkg.tagline}</span> : null}
                        </span>
                        <span className="text-[14px] text-cream-muted">
                          {pkg.images.length === 0 ? "No photo yet" : pkg.images.length === 1 ? "1 photo" : `${pkg.images.length} photos`}
                          {pkg.kind === "ADDON" && pkg.includes.length === 0
                            ? null
                            : ` · ${pkg.includes.length === 1 ? "1 item included" : `${pkg.includes.length} items included`}`}
                        </span>
                      </div>
                    </div>
                    {/* The row's own controls fold away while editing, so a tap only ever ticks. */}
                    <div
                      aria-hidden={editing || undefined}
                      className={cn(
                        "flex flex-wrap items-center gap-2 overflow-hidden transition-all duration-300 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none",
                        editing ? "pointer-events-none invisible max-h-0 max-w-0 opacity-0" : "max-h-40 max-w-[640px] opacity-100",
                      )}
                    >
                      <OrderArrows name={pkg.name} first={i === 0} last={i === list.length - 1} onMove={(dir) => void move(i, dir)} />
                      <Toggle
                        label={<span className="sr-only">Show {pkg.name} on the order page</span>}
                        onText="Shown"
                        offText="Hidden"
                        checked={pkg.active}
                        disabled={busy === pkg.id}
                        aria-busy={busy === pkg.id || undefined}
                        onChange={(e) => void toggle(pkg, e.target.checked)}
                      />
                      <Button size="sm" variant="ghost" onClick={() => openMove([pkg.id])} aria-label={`Move ${pkg.name} to another kitchen`}>
                        <span className="inline-flex items-center gap-1.5">
                          <ArrowRightLeft aria-hidden size={15} strokeWidth={1.75} />
                          Move
                        </span>
                      </Button>
                      <Button size="sm" variant="ghost" href={`${PACKAGE_LIST}/${pkg.id}`} aria-label={`Edit ${pkg.name}`}>
                        Edit
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>

              {editing && (
                <>
                  {/* Wide screens: sticks to the bottom of the window while the list is in view. */}
                  <div className="sticky bottom-4 z-20 max-lg:hidden">{selectionBar(false)}</div>
                  {/* Phones: takes the place of the bottom navigation until Done. */}
                  <AdminActionBar>{selectionBar(true)}</AdminActionBar>
                </>
              )}
            </>
          )}
        </>
      )}

      <Dialog
        open={moveOpen}
        onClose={() => !bulkBusy && setMoveOpen(false)}
        title={moveIds.length === 1 ? `Move ${list?.find((p) => p.id === moveIds[0])?.name ?? "this item"} to another kitchen` : `Move ${itemsWord(moveIds.length)} to another kitchen`}
        description="They show under that kitchen's tab on the order page. Past orders keep the name they were placed with."
        confirmLabel="Move"
        cancelLabel="Cancel"
        confirmLoading={bulkBusy}
        confirmLoadingLabel="Moving"
        onConfirm={() => void moveItems()}
      >
        <div className="grid gap-3 text-left">
          <SelectMenu
            label="Move to"
            value={moveTo}
            onChange={(v) => {
              setMoveTo(v);
              setBulkError("");
              if (v === NEW) requestAnimationFrame(() => document.getElementById("move-new-kitchen")?.focus());
            }}
            options={[
              ...kitchens.filter((k) => k !== kitchen).map((k) => ({ value: k, label: k })),
              { value: NEW, label: "A new kitchen", hint: "Type its name below" },
            ]}
          />
          {moveTo === NEW && (
            <Field
              id="move-new-kitchen"
              size="sm"
              label="New kitchen name"
              placeholder="Cakes by Quinnery"
              autoComplete="off"
              maxLength={80}
              value={moveNew}
              onChange={(e) => {
                setMoveNew(e.target.value);
                setBulkError("");
              }}
            />
          )}
          {bulkError && <p className="type-small m-0 text-cream">{bulkError}</p>}
        </div>
      </Dialog>

      <Dialog
        open={kindOpen}
        onClose={() => !bulkBusy && setKindOpen(false)}
        title={pickedHere.length === 1 ? `Change the type of ${pickedHere[0].name}` : `Change the type of ${itemsWord(pickedHere.length)}`}
        description="A package is a set with a list of what is included. A single item is one dish, side or cake that can be ordered on its own. Past orders do not change."
        confirmLabel="Change type"
        cancelLabel="Cancel"
        confirmLoading={bulkBusy}
        confirmLoadingLabel="Changing"
        onConfirm={() => void changeKind()}
      >
        <div className="grid gap-3 text-left">
          <SelectMenu
            label={pickedHere.length === 1 ? "Make it" : "Make them"}
            value={kindTo}
            onChange={(v) => {
              setKindTo(v as ShopItemKind);
              setBulkError("");
            }}
            options={[
              { value: "ADDON", label: pickedHere.length === 1 ? "A single item" : "Single items", hint: "One dish, side or cake", badge: <Utensils aria-hidden size={18} strokeWidth={1.75} className="flex-none text-ember" /> },
              { value: "PACKAGE", label: pickedHere.length === 1 ? "A package" : "Packages", hint: "A set, with what is included", badge: <Package aria-hidden size={18} strokeWidth={1.75} className="flex-none text-ember" /> },
            ]}
          />
          {kindTo === "ADDON" && pickedHere.some((p) => p.kind === "PACKAGE" && p.includes.length > 0) && (
            <p className="type-small m-0 text-cream-muted">{pickedHere.length === 1 ? "Its list of what is included is kept but not shown while it is a single item." : "Their lists of what is included are kept but not shown while they are single items."}</p>
          )}
          {bulkError && <p className="type-small m-0 text-cream">{bulkError}</p>}
        </div>
      </Dialog>

      <Dialog
        open={deleteOpen}
        onClose={() => !bulkBusy && setDeleteOpen(false)}
        title={`Delete ${itemsWord(pickedHere.length)}?`}
        description={`${pickedHere.map((p) => p.name).join(", ")}. This cannot be undone. Past orders keep their own copy.`}
        confirmLabel={`Delete ${itemsWord(pickedHere.length)}`}
        cancelLabel="Keep them"
        confirmLoading={bulkBusy}
        confirmLoadingLabel="Deleting"
        onConfirm={() => void deleteItems()}
      >
        {bulkError && <p className="type-small m-0 text-cream">{bulkError}</p>}
      </Dialog>
    </AdminPage>
  );
}
