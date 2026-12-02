"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Package, Plus, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { ApiError } from "@/lib/api";
import {
  shopAdminCreatePackage,
  shopAdminDeletePackage,
  shopAdminListPackages,
  shopAdminUpdatePackage,
  SHOP_CATERER_DEFAULT,
  type ShopItemKind,
  type ShopPackageAdmin,
  type ShopPackageInput,
} from "@/lib/shop-api";
import { moneyCents, sanitizeMoneyText } from "@/lib/bun-theory";
import { formatRM } from "@/lib/admin";
import { isSessionGone } from "@/lib/admin-session";
import { cn } from "@/lib/utils";
import { Banner, EmptyState, ErrorMark, Skeleton } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, TextareaField } from "@/components/ui/field";
import { SelectMenu } from "@/components/ui/select-menu";
import { Toggle } from "@/components/ui/toggle";
import { useAdmin, useAdminTopBar } from "@/components/admin/admin-context";
import { ADMIN_TITLE, AdminActionBar, describeError, LoadError } from "@/components/admin/admin-page";
import { iconBtn, OrderArrows, PhotoPicker, useUpload } from "@/components/admin/list-tools";
import { useAdminQuery } from "@/components/admin/use-admin-query";
import { Block } from "@/components/admin/bun-theory/order-parts";
import { useLeaveGuard } from "@/components/admin/bun-theory/menu-editor";
import { MenuPhoto } from "@/components/admin/bun-theory/menu-photo";
import { PACKAGE_LIST, menuHref, useHouseKitchen } from "@/components/admin/shop-packages";

// Mirrors the backend limits (shop.config.ts and shop-package.dto.ts).
const MAX_PHOTOS = 6;
const MAX_INCLUDES = 20;
const MAX_INCLUDE_LENGTH = 120;

/** The form as typed. "What's included" is one item per line. */
type Draft = {
  name: string;
  price: string;
  tagline: string;
  description: string;
  includes: string;
  images: string[];
  active: boolean;
  kind: ShopItemKind;
  caterer: string;
};

type Errors = { name?: string; price?: string; includes?: string; caterer?: string };

const toDraft = (p?: ShopPackageAdmin, kind: ShopItemKind = "PACKAGE", house = SHOP_CATERER_DEFAULT): Draft => ({
  name: p?.name ?? "",
  price: p ? p.price.replace(/\.00$/, "") : "",
  tagline: p?.tagline ?? "",
  description: p?.description ?? "",
  includes: p?.includes.join("\n") ?? "",
  images: p?.images ?? [],
  active: p?.active ?? true,
  kind: p?.kind ?? kind,
  caterer: p?.caterer ?? house,
});

const includeLines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/** The draft as Save would send it, or the field errors. */
function validate(d: Draft): { errors: Errors; input: ShopPackageInput | null } {
  const errors: Errors = {};
  const name = d.name.trim();
  if (!name) errors.name = d.kind === "ADDON" ? "Give the item a name." : "Give the package a name.";
  if (!d.caterer.trim()) errors.caterer = "Enter who cooks it.";
  else if (d.caterer.trim().length > 80) errors.caterer = "Keep the kitchen name under 80 characters.";
  const cents = moneyCents(d.price);
  if (cents === null) errors.price = "Enter the price in ringgit, like 88 or 88.50.";
  else if (cents <= 0) errors.price = "The price must be more than RM 0.";
  else if (cents > 99999999) errors.price = "That price is too high.";
  // A single item has no "what's included" list.
  const includes = d.kind === "ADDON" ? [] : includeLines(d.includes);
  if (includes.length > MAX_INCLUDES) errors.includes = `List up to ${MAX_INCLUDES} items.`;
  else if (includes.some((l) => l.length > MAX_INCLUDE_LENGTH)) errors.includes = `Keep each line under ${MAX_INCLUDE_LENGTH} characters.`;
  if (Object.keys(errors).length > 0 || cents === null) return { errors, input: null };
  return {
    errors,
    input: {
      name,
      price: (cents / 100).toFixed(2),
      tagline: d.tagline.trim(),
      description: d.description.trim(),
      includes,
      images: d.images,
      active: d.active,
      kind: d.kind,
      caterer: d.caterer.trim(),
    },
  };
}

/** Two drafts are the same when Save would send the same thing. */
const comparable = (d: Draft) =>
  JSON.stringify({
    ...d,
    name: d.name.trim(),
    price: moneyCents(d.price),
    tagline: d.tagline.trim(),
    description: d.description.trim(),
    includes: includeLines(d.includes),
  });

/** `/admin/shop-packages/new` (no id) or `/admin/shop-packages/[id]`. Finds the package in the list. */
export function ShopPackageEditorScreen({ id }: { id?: string }) {
  const q = useAdminQuery((t) => shopAdminListPackages(t), []);
  const { house, ready: houseReady } = useHouseKitchen();
  const pkg = id ? q.data?.find((p) => p.id === id) : undefined;
  const missing = !!id && q.data !== undefined && !pkg;
  useAdminTopBar({ title: id ? (pkg?.name ?? "Menu item") : "New menu item", back: PACKAGE_LIST });

  if (q.data === undefined || !houseReady) {
    return q.error ? (
      <LoadError onRetry={q.reload} />
    ) : (
      <div aria-busy="true" className="grid gap-5">
        <Skeleton className="h-12 w-2/3 max-w-md" />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Skeleton className="h-96" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }
  if (missing) {
    return (
      <div className="grid animate-fade-in gap-5">
        <h1 className={cn(ADMIN_TITLE, "max-lg:sr-only")}>Menu item</h1>
        <EmptyState
          title="We could not find that item."
          action={
            <Button size="sm" variant="cream" href={PACKAGE_LIST}>
              Back to the menu
            </Button>
          }
        >
          It may have been deleted.
        </EmptyState>
      </div>
    );
  }
  // Every kitchen already on the menu, with how many items each cooks. Ours always leads.
  const counts = new Map<string, number>([[house, 0]]);
  for (const p of q.data) counts.set(p.caterer, (counts.get(p.caterer) ?? 0) + 1);
  const kitchens = [...counts].map(([name, count]) => ({ name, count }));
  return <Editor key={pkg?.id ?? "new"} pkg={pkg} kitchens={kitchens} house={house} />;
}

/** The two kinds of menu item, as a pair of buttons. */
const CATERER_TONE = ["bg-[rgb(200_80_30)]", "bg-[rgb(40_110_70)]", "bg-[rgb(190_90_130)]", "bg-[rgb(60_100_170)]", "bg-[rgb(150_110_40)]", "bg-[rgb(110_80_160)]"];

/** A round initials mark for a kitchen, its colour fixed by its name. */
export function CatererBadge({ name, ours, size = "md" }: { name: string; ours?: boolean; size?: "md" | "lg" }) {
  const i = ours ? 0 : 1 + ([...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % (CATERER_TONE.length - 1));
  // "Cakes by Quinnery" -> the kitchen's own name, "Quinnery".
  const initials = (name.split(/\s+by\s+/i).pop() ?? name)
    .split(/[\s&]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
  return (
    <span
      aria-hidden
      className={cn(
        "grid flex-none place-items-center rounded-full font-bold text-white",
        size === "lg" ? "size-12 text-[17px]" : "size-8 text-[13px]",
        CATERER_TONE[i % CATERER_TONE.length],
      )}
    >
      {initials}
    </span>
  );
}

function KindSwitch({ value, onChange }: { value: ShopItemKind; onChange: (k: ShopItemKind) => void }) {
  const options = [
    { k: "PACKAGE" as const, label: "Package", sub: "A set spread, with a list of what is included.", Icon: Package },
    { k: "ADDON" as const, label: "Single item", sub: "One dish, side or cake. Customers can order it on its own or with a package.", Icon: Plus },
  ];
  return (
    <div role="radiogroup" aria-label="What is this?" className="grid gap-2 sm:grid-cols-2">
      {options.map(({ k, label, sub, Icon }) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          className={cn(
            "grid gap-1 rounded-card-sm border px-4 py-3 text-left transition-colors",
            value === k ? "border-ember bg-ember/10" : "border-cream-faint hover:border-cream",
          )}
        >
          <span className="flex items-center gap-2 font-semibold text-cream">
            <Icon aria-hidden size={16} className="text-ember" />
            {label}
          </span>
          <span className="type-small text-cream-muted">{sub}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Create or edit one package. Explicit Save: validate, show field errors, then send. Photos
 * upload as they are picked and are saved with the package; the first one is the cover.
 */
const NEW_KITCHEN = "__new__";

function Editor({
  pkg,
  kitchens,
  house,
}: {
  pkg?: ShopPackageAdmin;
  kitchens: { name: string; count: number }[];
  house: string;
}) {
  const { run } = useAdmin();
  const { upload, uploading } = useUpload();
  // "Single item" in the Add menu opens /new?kind=ADDON.
  // "Add an item" on a kitchen's tab opens /new?kind=ADDON&kitchen=<name>; "Add a kitchen" uses kitchen=new.
  const params = useSearchParams();
  const startKind: ShopItemKind = params?.get("kind") === "ADDON" ? "ADDON" : "PACKAGE";
  const startKitchen = pkg ? null : params?.get("kitchen");
  const [base, setBase] = useState(() => {
    const draft = toDraft(pkg, startKind, house);
    if (startKitchen === "new") return { ...draft, caterer: "" };
    return startKitchen && kitchens.some((k) => k.name === startKitchen) ? { ...draft, caterer: startKitchen } : draft;
  });
  const [d, setD] = useState(base);
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<{ title: string; help?: string } | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<{ title: string; help?: string } | null>(null);
  const dirty = comparable(d) !== comparable(base);
  const { leaveTo, setLeaveTo, leave } = useLeaveGuard(dirty);
  const name = pkg?.name ?? "this new item";
  // Typing a kitchen that is not on the menu yet.
  const [newKitchen, setNewKitchen] = useState(startKitchen === "new");

  const set = (patch: Partial<Draft>) => {
    setD((cur) => ({ ...cur, ...patch }));
    setNotice(null);
    // An edited field drops its own error; the rest wait for the next Save.
    const cleared = (["name", "price", "includes", "caterer"] as const).filter((k) => k in patch && errors[k]);
    if (cleared.length) setErrors((cur) => ({ ...cur, ...Object.fromEntries(cleared.map((k) => [k, undefined])) }));
  };

  const onPhoto = async (file: File) => {
    setUploadError("");
    const res = await upload(file);
    if ("error" in res) setUploadError(res.error);
    else {
      setD((cur) => (cur.images.length >= MAX_PHOTOS ? cur : { ...cur, images: [...cur.images, res.url] }));
      setNotice(null);
    }
  };
  const removePhoto = (i: number) => set({ images: d.images.filter((_, k) => k !== i) });
  const movePhoto = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= d.images.length) return;
    const images = [...d.images];
    [images[i], images[j]] = [images[j], images[i]];
    set({ images });
  };

  const save = async () => {
    if (uploading) {
      setNotice({ title: "A photo is still uploading.", help: "Save again when it shows below." });
      return;
    }
    const { errors: errs, input } = validate(d);
    setErrors(errs);
    if (!input) {
      setNotice({ title: "Check the fields marked below.", help: "Nothing was saved yet." });
      const first = errs.caterer ? "pkg-caterer" : errs.name ? "pkg-name" : errs.price ? "pkg-price" : errs.includes ? "pkg-includes" : null;
      if (first) document.getElementById(first)?.focus();
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const saved = pkg
        ? await run((t) => shopAdminUpdatePackage(t, pkg.id, input))
        : await run((t) => shopAdminCreatePackage(t, input));
      setBase(toDraft(saved));
      setD(toDraft(saved));
      leave(menuHref(saved.caterer, { done: pkg ? "saved" : "added", name: saved.name }));
    } catch (err) {
      setSaving(false);
      if (isSessionGone(err)) return;
      if (err instanceof ApiError && err.status === 404) {
        setNotice({ title: "This item was deleted somewhere else.", help: "Go back to the list to see the latest." });
      } else setNotice(describeError(err));
    }
  };

  const remove = async () => {
    if (!pkg) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await run((t) => shopAdminDeletePackage(t, pkg.id));
      leave(menuHref(pkg.caterer, { done: "deleted", name: pkg.name }));
    } catch (err) {
      setDeleting(false);
      if (isSessionGone(err)) return;
      if (err instanceof ApiError && err.status === 404) leave(menuHref(pkg.caterer));
      else setDeleteError(describeError(err));
    }
  };

  const back = menuHref(base.caterer || house);
  const discard = () => (dirty ? setLeaveTo(back) : leave(back));

  const actions = (bar: boolean) => (
    <>
      <Button
        size="sm"
        variant="ember"
        loading={saving}
        loadingLabel="Saving"
        onClick={() => {
          if (!saving) void save();
        }}
        className={cn(bar && "h-[52px] flex-[2] px-3")}
      >
        {d.kind === "ADDON" ? "Save item" : "Save package"}
      </Button>
      <Button size="sm" variant="ghost" onClick={discard} disabled={saving} className={cn(bar && "h-[52px] flex-1 px-3")}>
        Discard changes
      </Button>
    </>
  );

  const full = d.images.length >= MAX_PHOTOS;

  return (
    <div className="grid animate-fade-in content-start gap-5">
      <Link
        href={back}
        className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-cream-muted no-underline hover:text-cream max-lg:hidden"
      >
        <ArrowLeft aria-hidden size={16} strokeWidth={1.75} />
        Back to the menu
      </Link>
      <h1 className={cn(ADMIN_TITLE, "max-lg:sr-only [overflow-wrap:anywhere]")}>{pkg ? `Edit ${pkg.name}` : "New menu item"}</h1>

      {notice && (
        <Banner tone="error" title={notice.title}>
          {notice.help}
        </Banner>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-4">
          <Block title="What is it?">
            <KindSwitch value={d.kind} onChange={(kind) => set({ kind })} />
            <SelectMenu
              label="Cooked by"
              help="The order page groups the menu by who cooks it."
              value={newKitchen ? NEW_KITCHEN : d.caterer}
              onChange={(v) => {
                if (v === NEW_KITCHEN) {
                  setNewKitchen(true);
                  set({ caterer: "" });
                  requestAnimationFrame(() => document.getElementById("pkg-caterer")?.focus());
                } else {
                  setNewKitchen(false);
                  set({ caterer: v });
                }
              }}
              options={[
                ...kitchens.map((k) => ({
                  value: k.name,
                  label: k.name,
                  hint:
                    k.name === house
                      ? "Our own kitchen"
                      : `${k.count} ${k.count === 1 ? "item" : "items"} on the menu`,
                  badge: <CatererBadge name={k.name} ours={k.name === house} />,
                })),
                {
                  value: NEW_KITCHEN,
                  label: "Add a new kitchen",
                  hint: "A caterer or bakery we sell for",
                  badge: (
                    <span aria-hidden className="grid size-8 flex-none place-items-center rounded-full border border-dashed border-cream-muted text-cream-muted">
                      <Plus size={16} />
                    </span>
                  ),
                },
              ]}
              className="max-w-[420px]"
            />
            {newKitchen && (
              <Field
                id="pkg-caterer"
                size="sm"
                label="Kitchen name"
                placeholder="Cakes by Quinnery"
                autoComplete="off"
                maxLength={80}
                help="Shown as a heading on the order page. Once saved, it is in this list for other items."
                value={d.caterer}
                error={errors.caterer}
                onChange={(e) => set({ caterer: e.target.value })}
                className="max-w-[420px]"
              />
            )}
          </Block>

          <Block title="Details">
            <Field
              id="pkg-name"
              size="sm"
              label="Name"
              placeholder={d.kind === "ADDON" ? "Chestnut Stuffing" : "Family Feast"}
              autoComplete="off"
              maxLength={60}
              value={d.name}
              error={errors.name}
              onChange={(e) => set({ name: e.target.value })}
            />
            <Field
              id="pkg-price"
              size="sm"
              label="Price (RM)"
              inputMode="decimal"
              autoComplete="off"
              placeholder="128"
              value={d.price}
              error={errors.price}
              onChange={(e) => set({ price: sanitizeMoneyText(e.target.value) })}
              className="max-w-[220px]"
            />
            <Field
              size="sm"
              label="Short line"
              optional
              placeholder={d.kind === "ADDON" ? "500 g" : "For the family"}
              autoComplete="off"
              maxLength={80}
              help="Shown under the name on the order page."
              value={d.tagline}
              onChange={(e) => set({ tagline: e.target.value })}
            />
            <TextareaField
              size="sm"
              label="Description"
              optional
              placeholder="What this is and who it suits"
              help="Line breaks show on the order page as you type them."
              rows={5}
              maxLength={1500}
              value={d.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Block>

          {d.kind !== "ADDON" && (
          <Block title="What's included">
            <TextareaField
              id="pkg-includes"
              size="sm"
              label="Items"
              optional
              placeholder={"1 whole smoked chicken\n6 beef skewers\nGarlic rice for 4"}
              rows={6}
              help="One item per line. Customers see this as a list."
              value={d.includes}
              error={errors.includes}
              onChange={(e) => set({ includes: e.target.value })}
            />
          </Block>
          )}
        </div>

        <div className="grid min-w-0 content-start gap-4">
          <Block title="Photos">
            {d.images.length === 0 ? (
              <MenuPhoto url={null} alt="" note="No photo yet. The order page shows a plain frame." sizes="340px" className="aspect-[4/3] rounded-card-sm p-4" />
            ) : (
              <ol className="m-0 grid list-none gap-3 p-0">
                {d.images.map((url, i) => (
                  <li key={url} className="grid gap-2">
                    <div className="relative">
                      <MenuPhoto
                        url={url}
                        alt={`Photo ${i + 1} of ${d.name.trim() || "this item"}`}
                        sizes="(min-width: 1024px) 340px, 100vw"
                        className="aspect-[4/3] rounded-card-sm"
                      />
                      {i === 0 && (
                        <span className="absolute left-2 top-2 rounded-full bg-ink px-2.5 py-1 text-xs font-semibold text-cream">Cover</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <OrderArrows name={`photo ${i + 1}`} first={i === 0} last={i === d.images.length - 1} onMove={(dir) => movePhoto(i, dir)} />
                      <button type="button" className={iconBtn} aria-label={`Remove photo ${i + 1}`} onClick={() => removePhoto(i)}>
                        <X aria-hidden size={16} strokeWidth={1.75} />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {!full && (
              <div>
                <PhotoPicker onFile={(f) => void onPhoto(f)} uploading={uploading} describedBy="pkg-photo-help">
                  {d.images.length ? "Add another photo" : "Upload a photo"}
                </PhotoPicker>
              </div>
            )}
            {uploadError ? (
              <p id="pkg-photo-help" className="type-small m-0 flex items-center gap-2 text-cream">
                <ErrorMark />
                {uploadError}
              </p>
            ) : (
              <p id="pkg-photo-help" className="type-small m-0 text-cream-muted">
                {full
                  ? `That is the most photos an item can have (${MAX_PHOTOS}). Remove one to add another.`
                  : `JPG, PNG or WebP up to 5 MB, up to ${MAX_PHOTOS} photos. The first is the cover. Saves with the item.`}
              </p>
            )}
          </Block>

          <Block title="On the order page">
            <Toggle
              label="Show on the order page"
              onText="Shown"
              offText="Hidden"
              checked={d.active}
              onChange={(e) => set({ active: e.target.checked })}
            />
            <p className="type-small m-0 text-cream-muted">Hidden items stay here but customers cannot see or order them.</p>
          </Block>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-2 max-lg:hidden">{actions(false)}</div>
        {pkg && (
          <button
            type="button"
            onClick={() => {
              setDeleteError(null);
              setConfirmDelete(true);
            }}
            className="inline-flex min-h-11 items-center font-semibold text-cream-muted underline hover:text-cream"
          >
            Delete this item
          </button>
        )}
      </div>

      <AdminActionBar>{actions(true)}</AdminActionBar>

      <Dialog
        open={leaveTo !== null}
        onClose={() => setLeaveTo(null)}
        title="Discard your changes?"
        description={`What you changed on ${name} will be lost.`}
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        onConfirm={() => {
          if (leaveTo) leave(leaveTo);
        }}
      />
      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this item?"
        confirmLabel="Delete item"
        cancelLabel="Keep it"
        confirmLoading={deleting}
        confirmLoadingLabel="Deleting"
        onConfirm={() => void remove()}
      >
        <div className="grid gap-2 text-cream-muted">
          {pkg && (
            <p className="m-0">
              {pkg.name} ({formatRM(moneyCents(pkg.price) ?? 0)}) is removed from the order page for good. To take it off for a
              while, hide it.
            </p>
          )}
          <p className="m-0">Orders already placed keep it and are not changed.</p>
        </div>
        {deleteError && (
          <Banner tone="error" title={deleteError.title}>
            {deleteError.help}
          </Banner>
        )}
      </Dialog>
    </div>
  );
}
