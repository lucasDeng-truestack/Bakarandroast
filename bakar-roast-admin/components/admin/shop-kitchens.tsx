"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Pencil, Plus } from "lucide-react";
import { shopAdminListPackages, shopAdminRenameKitchen, type ShopPackageAdmin } from "@/lib/shop-api";
import { isSessionGone } from "@/lib/admin-session";
import { cn } from "@/lib/utils";
import { Banner, Skeleton } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useAdmin, useAdminTopBar } from "@/components/admin/admin-context";
import { AdminPage, describeError, LoadError } from "@/components/admin/admin-page";
import type { Notice } from "@/components/admin/bun-theory/order-parts";
import { MenuPhoto } from "@/components/admin/bun-theory/menu-photo";
import { useAdminQuery } from "@/components/admin/use-admin-query";
import { CatererBadge } from "@/components/admin/shop-package-editor";
import { PACKAGE_LIST, menuHref, newItemHref, useHouseKitchen } from "@/components/admin/shop-packages";

type Kitchen = { name: string; items: ShopPackageAdmin[] };

/**
 * Every kitchen on the Bakar & Roast menu in one place: ours first, then the caterers in menu
 * order. Each card renames its kitchen (every item follows) or opens its tab on the Menu page.
 */
export function ShopKitchensScreen() {
  const { run } = useAdmin();
  const q = useAdminQuery((t) => shopAdminListPackages(t), []);
  const { house, ready, setHouse } = useHouseKitchen();
  const [notice, setNotice] = useState<Notice>(null);
  // The kitchen being renamed and its name as typed.
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useAdminTopBar({ title: "Kitchens", back: PACKAGE_LIST });

  const all = ready ? q.data : undefined;
  const kitchens: Kitchen[] | undefined = all && [
    { name: house, items: all.filter((p) => p.caterer === house) },
    ...[...new Set(all.map((p) => p.caterer).filter((c) => c !== house))].map((name) => ({
      name,
      items: all.filter((p) => p.caterer === name),
    })),
  ];

  const startRename = (name: string) => {
    setEditing(name);
    setDraft(name);
    setError("");
    setNotice(null);
    requestAnimationFrame(() => (document.getElementById("kitchen-rename") as HTMLInputElement | null)?.select());
  };

  const save = async (from: string) => {
    const to = draft.trim();
    if (!to) return setError("Enter the new name.");
    if (to === from) return setEditing(null);
    const ours = from === house;
    const names = kitchens?.map((k) => k.name) ?? [];
    if (!ours && to === house) return setError(`${house} is our own kitchen. Pick another name.`);
    if (ours && names.includes(to)) return setError(`${to} is already another kitchen. Pick another name.`);
    setSaving(true);
    setError("");
    try {
      const fresh = await run((t) => shopAdminRenameKitchen(t, from, to));
      q.setData(() => fresh);
      if (ours) setHouse(to);
      setEditing(null);
      setNotice({
        tone: "ok",
        title: names.includes(to) ? `Moved everything from ${from} to ${to}.` : `Renamed ${from} to ${to}.`,
        help: "The order page shows the new name now. Past orders keep the name they were placed with.",
      });
    } catch (err) {
      if (!isSessionGone(err)) setError(describeError(err).title);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminPage
      eyebrow="Bakar & Roast"
      title="Kitchens"
      lead="Who cooks what. Each kitchen is a tab on the order page: ours comes first, then the caterers we sell for."
      actions={
        <>
          <Button size="sm" variant="ghost" href={PACKAGE_LIST}>
            <span className="inline-flex items-center gap-2">
              <ArrowLeft aria-hidden size={16} strokeWidth={1.75} />
              Back to the menu
            </span>
          </Button>
          <Button size="sm" href={newItemHref("ADDON", "new")}>
            <span className="inline-flex items-center gap-2">
              <Plus aria-hidden size={16} strokeWidth={2} />
              New kitchen
            </span>
          </Button>
        </>
      }
    >
      {notice && (
        <Banner tone={notice.tone} title={notice.title}>
          {notice.help}
        </Banner>
      )}

      {q.error ? (
        <LoadError onRetry={q.reload} />
      ) : kitchens === undefined ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
          {kitchens.map((k) => {
            const ours = k.name === house;
            const shown = k.items.filter((p) => p.active).length;
            const photos = k.items.map((p) => p.images[0]).filter(Boolean).slice(0, 4);
            const open = editing === k.name;
            return (
              <li
                key={k.name}
                className={cn(
                  "grid content-start gap-4 rounded-card border bg-ink-raised p-5 transition-colors",
                  open ? "border-ember" : "border-cream-faint",
                )}
              >
                <div className="flex items-start gap-3">
                  <CatererBadge name={k.name} ours={ours} size="lg" />
                  <div className="grid min-w-0 flex-1 gap-1">
                    <h2 className="m-0 break-words text-xl font-semibold text-cream">{k.name}</h2>
                    <p className="m-0 text-cream-muted">
                      {ours ? "Our own kitchen · first on the order page" : "Caterer we sell for"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex -space-x-3">
                    {(photos.length > 0 ? photos : [undefined]).map((url, i) => (
                      <div key={i} className="w-12 overflow-hidden rounded-[10px] border-2 border-ink-raised">
                        <MenuPhoto url={url} alt="" sizes="48px" className="h-12" />
                      </div>
                    ))}
                  </div>
                  <span className="text-cream">
                    <b className="tabular-nums">{k.items.length}</b> {k.items.length === 1 ? "item" : "items"}
                    {k.items.length > 0 && (
                      <span className="text-cream-muted"> · {shown === k.items.length ? "all shown" : `${shown} shown`}</span>
                    )}
                  </span>
                </div>

                {open ? (
                  <form
                    className="grid gap-3 border-t border-ink-line pt-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!saving) void save(k.name);
                    }}
                  >
                    <Field
                      id="kitchen-rename"
                      size="sm"
                      label="Kitchen name"
                      autoComplete="off"
                      maxLength={80}
                      help={
                        ours
                          ? "Every item from our kitchen follows. It still comes first on the order page."
                          : "Every item from this kitchen follows. Use another kitchen's name to merge the two."
                      }
                      value={draft}
                      error={error}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        setError("");
                      }}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" type="submit" loading={saving} loadingLabel="Saving">
                        Save name
                      </Button>
                      <Button size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2 border-t border-ink-line pt-4">
                    <Button size="sm" variant="ghost" onClick={() => startRename(k.name)} disabled={saving}>
                      <span className="inline-flex items-center gap-2">
                        <Pencil aria-hidden size={15} strokeWidth={1.75} />
                        Rename
                      </span>
                    </Button>
                    <Button size="sm" variant="ghost" href={menuHref(k.name)}>
                      <span className="inline-flex items-center gap-2">
                        See its items
                        <ArrowRight aria-hidden size={15} strokeWidth={1.75} />
                      </span>
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="m-0 text-cream-muted">
        A kitchen with no items left drops off this list. To add one, use{" "}
        <Link href={newItemHref("ADDON", "new")} className="font-semibold text-cream underline underline-offset-4 hover:text-ember">
          New kitchen
        </Link>{" "}
        and give it its first item.
      </p>
    </AdminPage>
  );
}
