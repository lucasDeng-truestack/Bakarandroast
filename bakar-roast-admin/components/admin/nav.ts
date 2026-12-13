import {
  Boxes,
  CalendarClock,
  ChefHat,
  House,
  LayoutDashboard,
  MessageSquareQuote,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  Store,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

/**
 * Which count a menu item shows: Bun Theory orders not yet delivered, or Bakar & Roast orders
 * whose customer says they have paid (the owner still has to confirm them).
 */
export type AdminNavBadge = "orders" | "shopToConfirm";

export type AdminNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: AdminNavBadge;
  /** Phone top bar title when the menu label alone is unclear (two groups have Orders). */
  title?: string;
  /** A link to another app (the POS). Opens in a new tab and is never the current page. */
  external?: boolean;
};

export type AdminNavGroup = {
  /** Stable id: the open or closed state is remembered under it. */
  id: string;
  group: string;
  /** The brand's public website, shown as a small link beside the group name. */
  site?: string;
  items: AdminNavItem[];
};

/** The Weekend Grill POS is its own app. Set NEXT_PUBLIC_POS_URL in production. */
const POS_URL = (process.env.NEXT_PUBLIC_POS_URL || "http://localhost:3011").replace(/\/+$/, "");

/** The two public websites, opened in a new tab. Set NEXT_PUBLIC_SITE_URL and NEXT_PUBLIC_BUN_THEORY_URL in production. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3200").replace(/\/+$/, "");
export const BUN_THEORY_URL = (process.env.NEXT_PUBLIC_BUN_THEORY_URL || "http://localhost:3000").replace(/\/+$/, "");

/** Home: what needs doing today, across the brands. Always the first link. */
export const ADMIN_HOME: AdminNavItem = { label: "Home", href: "/admin", icon: House };

/** Settings (payment, each brand's settings, Team): always the last link. */
export const ADMIN_SETTINGS: AdminNavItem = { label: "Settings", href: "/admin/settings", icon: Settings };

/**
 * The admin sections, one group per brand. A group folds shut in the menu, so only the brand
 * you are working in shows its links. Every staff login sees the same menu (roles come later).
 */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    id: "bakar-roast",
    group: "Bakar & Roast",
    site: SITE_URL,
    items: [
      { label: "Orders", href: "/admin/shop-orders", icon: ShoppingBag, badge: "shopToConfirm", title: "Orders" },
      { label: "Menu", href: "/admin/shop-packages", icon: Package, title: "Menu" },
      { label: "Schedule", href: "/admin/shop-schedule", icon: CalendarClock, title: "Schedule" },
      { label: "Stock", href: "/admin/shop-inventory", icon: Boxes, title: "Stock" },
    ],
  },
  {
    id: "bun-theory",
    group: "The Bun Theory",
    site: BUN_THEORY_URL,
    items: [
      { label: "Overview", href: "/admin/bun-theory", icon: LayoutDashboard, title: "The Bun Theory" },
      { label: "Live board", href: "/admin/bun-theory/board", icon: ChefHat },
      { label: "Orders", href: "/admin/bun-theory/orders", icon: ShoppingBag, badge: "orders", title: "Bun Theory orders" },
      { label: "Receipts", href: "/admin/bun-theory/receipts", icon: Receipt },
      { label: "Batches", href: "/admin/bun-theory/batches", icon: CalendarClock },
      { label: "Menu", href: "/admin/bun-theory/menu", icon: UtensilsCrossed, title: "Bun Theory menu" },
      { label: "Feedback", href: "/admin/bun-theory/feedback", icon: MessageSquareQuote },
    ],
  },
  {
    id: "weekend-grill",
    group: "Weekend Grill",
    items: [{ label: "Open POS", href: POS_URL, icon: Store, external: true }],
  },
];

/** The phone tab bar: these three, then More (the full menu as a drawer). */
export const TAB_ITEMS: AdminNavItem[] = [ADMIN_HOME, ADMIN_NAV[0].items[0], ADMIN_NAV[0].items[1]];

/** Section roots that must match exactly, so a parent does not light up on its children's pages. */
const EXACT = new Set(["/admin", "/admin/bun-theory"]);

export const isCurrent = (pathname: string, href: string) =>
  EXACT.has(href) ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

const ALL_ITEMS = [ADMIN_HOME, ...ADMIN_NAV.flatMap((g) => g.items), ADMIN_SETTINGS];

export const currentItem = (pathname: string) => ALL_ITEMS.find((i) => !i.external && isCurrent(pathname, i.href));

/** The brand group the current page belongs to, if any (Home and Settings belong to none). */
export const currentGroup = (pathname: string) =>
  ADMIN_NAV.find((g) => g.items.some((i) => !i.external && isCurrent(pathname, i.href)));
