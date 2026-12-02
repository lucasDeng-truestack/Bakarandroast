"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, Package, Pencil, Plus, RefreshCw, Store, Utensils } from "lucide-react";
import {
  shopAdminListPackages,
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
import { Toggle } from "@/components/ui/toggle";
import { useAdmin } from "@/components/admin/admin-context";
import { AdminPage, describeError, LoadError } from "@/components/admin/admin-page";
import { OrderArrows, useSerial } from "@/components/admin/list-tools";
import type { Notice } from "@/components/admin/bun-theory/order-parts";
import { MenuPhoto } from "@/components/admin/bun-theory/menu-photo";
import { useAdminQuery } from "@/components/admin/use-admin-query";

export const PACKAGE_LIST = "/admin/shop-packages";

/** The menu list on this kitchen's tab, with an optional "done" message for it to show. */
export function menuHref(kitchen: string, done?: { done: string; name: string }): string {
  const q = new URLSearchParams();
  if (kitchen !== SHOP_CATERER_DEFAULT) q.set("kitchen", kitchen);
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
  if (kitchen !== SHOP_CATERER_DEFAULT) q.set("kitchen", kitchen);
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
  // Renaming the kitchen on the open tab: the name as typed, or null when not renaming.
  const [renameTo, setRenameTo] = useState<string | null>(null);
  const [renameError, setRenameError] = useState("");
  const [renaming, setRenaming] = useState(false);

  const all = q.data;
  // Kitchens in menu order: ours first, then where each one's first item sits.
  const kitchens = all
    ? [SHOP_CATERER_DEFAULT, ...new Set(all.map((p) => p.caterer).filter((c) => c !== SHOP_CATERER_DEFAULT))]
    : [SHOP_CATERER_DEFAULT];
  const asked = params.get("kitchen");
  const kitchen = asked && kitchens.includes(asked) ? asked : SHOP_CATERER_DEFAULT;
  const ours = kitchen === SHOP_CATERER_DEFAULT;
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

  const rename = async () => {
    const to = (renameTo ?? "").trim();
    if (!to) return setRenameError("Enter the new name.");
    if (to === kitchen) return setRenameTo(null);
    if (to === SHOP_CATERER_DEFAULT) return setRenameError(`${SHOP_CATERER_DEFAULT} is our own kitchen. Pick another name.`);
    setRenaming(true);
    setRenameError("");
    try {
      const fresh = await run((t) => shopAdminRenameKitchen(t, kitchen, to));
      q.setData(() => fresh);
      setRenameTo(null);
      const merged = kitchens.includes(to);
      setNotice({
        tone: "ok",
        title: merged ? `Moved everything from ${kitchen} to ${to}.` : `Renamed ${kitchen} to ${to}.`,
        help: "The order page shows the new name now. Past orders keep the name they were placed with.",
      });
      router.replace(menuHref(to), { scroll: false });
    } catch (err) {
      if (!isSessionGone(err)) setRenameError(describeError(err).title);
    } finally {
      setRenaming(false);
    }
  };

  return (
    <AdminPage
      eyebrow="Bakar & Roast"
      title="Menu"
      lead="Everything customers can order, one tab per kitchen, as on the order page. Add a kitchen to give a caterer or bakery its own tab."
      actions={
        <>
          <Button size="sm" variant="ghost" onClick={() => void q.reload()} loading={q.loading && list !== undefined} loadingLabel="Refreshing">
            <span className="inline-flex items-center gap-2">
              <RefreshCw aria-hidden size={16} strokeWidth={1.75} />
              Refresh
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
                setRenameTo(null);
                setRenameError("");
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

      {!ours && all !== undefined && (
        renameTo === null ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-cream-muted">Items cooked by {kitchen}.</span>
            <button
              type="button"
              onClick={() => {
                setRenameTo(kitchen);
                setRenameError("");
                requestAnimationFrame(() => document.getElementById("kitchen-rename")?.focus());
              }}
              className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-cream underline underline-offset-4 hover:text-ember"
            >
              <Pencil aria-hidden size={14} />
              Rename kitchen
            </button>
          </div>
        ) : (
          <form
            className="grid max-w-[520px] gap-3 rounded-card-sm bg-ink-raised p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!renaming) void rename();
            }}
          >
            <Field
              id="kitchen-rename"
              size="sm"
              label="Kitchen name"
              autoComplete="off"
              maxLength={80}
              help="Changes it on every item from this kitchen and on its tab. Past orders keep the old name."
              value={renameTo}
              error={renameError}
              onChange={(e) => {
                setRenameTo(e.target.value);
                setRenameError("");
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" type="submit" loading={renaming} loadingLabel="Renaming">
                Save name
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={renaming}
                onClick={() => {
                  setRenameTo(null);
                  setRenameError("");
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        )
      )}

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
                    className="flex flex-wrap items-center justify-between gap-3 rounded-card-sm bg-ink-raised px-3.5 py-3"
                  >
                    <div className={cn("flex min-w-0 flex-[1_1_260px] items-center gap-3", !pkg.active && "opacity-50")}>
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
                    <div className="flex flex-wrap items-center gap-2">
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
                      <Button size="sm" variant="ghost" href={`${PACKAGE_LIST}/${pkg.id}`} aria-label={`Edit ${pkg.name}`}>
                        Edit
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </AdminPage>
  );
}
