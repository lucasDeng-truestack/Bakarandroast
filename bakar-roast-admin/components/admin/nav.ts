import {
  CalendarClock,
  ChefHat,
  Globe,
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

/** Which count a menu item shows: Bun Theory orders not yet delivered. */
export type AdminNavBadge = "orders";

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

/** The Weekend Grill POS is its own app. Set NEXT_PUBLIC_POS_URL in production. */
const POS_URL = (process.env.NEXT_PUBLIC_POS_URL || "http://localhost:3011").replace(/\/+$/, "");

/** The two public websites, opened in a new tab. Set NEXT_PUBLIC_SITE_URL and NEXT_PUBLIC_BUN_THEORY_URL in production. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3200").replace(/\/+$/, "");
export const BUN_THEORY_URL = (process.env.NEXT_PUBLIC_BUN_THEORY_URL || "http://localhost:3000").replace(/\/+$/, "");

/** The admin sections, in groups. Every staff login sees the same menu (roles come later). */
export const ADMIN_NAV: { group: string; items: AdminNavItem[] }[] = [
  {
    group: "Bakar & Roast",
    items: [
      { label: "Orders", href: "/admin/shop-orders", icon: ShoppingBag, title: "Shop orders" },
      { label: "Schedule", href: "/admin/shop-schedule", icon: CalendarClock, title: "Shop schedule" },
      { label: "Menu", href: "/admin/shop-packages", icon: Package, title: "Shop menu" },
      { label: "Open website", href: SITE_URL, icon: Globe, external: true },
    ],
  },
  {
    group: "The Bun Theory",
    items: [
      { label: "Overview", href: "/admin/bun-theory", icon: LayoutDashboard, title: "The Bun Theory" },
      { label: "Live board", href: "/admin/bun-theory/board", icon: ChefHat },
      { label: "Orders", href: "/admin/bun-theory/orders", icon: ShoppingBag, badge: "orders" },
      { label: "Receipts", href: "/admin/bun-theory/receipts", icon: Receipt },
      { label: "Batches", href: "/admin/bun-theory/batches", icon: CalendarClock },
      { label: "Menu", href: "/admin/bun-theory/menu", icon: UtensilsCrossed },
      { label: "Feedback", href: "/admin/bun-theory/feedback", icon: MessageSquareQuote },
      { label: "Open website", href: BUN_THEORY_URL, icon: Globe, external: true },
    ],
  },
  {
    group: "Weekend Grill",
    items: [{ label: "Open POS", href: POS_URL, icon: Store, external: true }],
  },
  {
    // Payment, each brand's settings and Team: one page, a tab per brand.
    group: "All brands",
    items: [{ label: "Settings", href: "/admin/settings", icon: Settings }],
  },
];

/** The phone tab bar: these three, then More (the full menu as a drawer). */
export const TAB_HREFS = ["/admin/shop-orders", "/admin/shop-schedule", "/admin/bun-theory/orders"];

/** Section roots that must match exactly, so a parent does not light up on its children's pages. */
const EXACT = new Set(["/admin/bun-theory"]);

export const isCurrent = (pathname: string, href: string) =>
  EXACT.has(href) ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

export const currentItem = (pathname: string) =>
  ADMIN_NAV.flatMap((g) => g.items).find((i) => isCurrent(pathname, i.href));
