/**
 * Server-side config for the Bakar & Roast /order flow. The packages themselves live in the
 * ShopPackage table and are edited by the owner in the admin (/admin/shop-packages). Prices are
 * authoritative on the server: the order total is always recomputed from the table, never trusted
 * from the client. Each order item snapshots the name and price so later edits never rewrite
 * past orders.
 */

/** Limits on one package, shared by the DTOs. */
export const SHOP_PACKAGE_MAX_IMAGES = 6;
export const SHOP_PACKAGE_MAX_INCLUDES = 20;
/** Packages the owner can keep, shown or hidden. Keeps the menu payload bounded. */
export const SHOP_PACKAGES_MAX = 50;

/** The business WhatsApp number used until the owner sets one in the admin. Digits, with country code. */
export const SHOP_WHATSAPP_DEFAULT = '601175126433';

/**
 * Who cooks what on the /order menu. Every package and add-on names its kitchen as free text, set
 * in the admin editor (pick one already used, or type a new one). Our own kitchen leads the menu;
 * the others follow in the order their first item appears.
 */
export const SHOP_CATERER_DEFAULT = 'Bakar & Roast'; // our kitchen's name until the owner renames it
export const SHOP_CATERER_MAX_LENGTH = 80;

/** Kitchens in menu order: ours (`house`) first, then each other one where its first item sits. */
export function catererOrder(items: { caterer: string }[], house: string = SHOP_CATERER_DEFAULT): string[] {
  const names = [...new Set(items.map((i) => i.caterer))];
  return [house, ...names.filter((n) => n !== house)];
}

/** The area shown for pickup when the owner has not saved the full pickup address. */
export const SHOP_PICKUP_AREA = 'Taman SEA, Petaling Jaya';

/**
 * Fallback availability rules, used only when no SystemSettings row exists yet. The owner edits
 * the live values (SystemSettings) and per-day overrides (ShopDay) through the admin.
 *  - `earliestDate`: official open date, the earliest a customer can be served.
 *  - `minNoticeDays`: buffer, no ordering within this many days of fulfilment.
 *  - `windowDays`: how far ahead a customer can order.
 *  - `serveStart` / `serveEnd`: default serving window, on the hour.
 *  - `ordersOpenDate`: pre-orders accepted only from this date on. Null = open now.
 */
export const SHOP_RULES_DEFAULT = {
  earliestDate: '2026-12-14',
  ordersOpenDate: null as string | null,
  minNoticeDays: 2,
  windowDays: 60,
  serveStart: '12:00',
  serveEnd: '20:00',
  slotMinutes: 60,
  slotCapacity: 1,
};

/** How long checkout keeps a time slot for an unpaid order, and how long "keep my time slot" adds. */
export const SHOP_HOLD_MINUTES = 15;

/** Most orders the owner can let one time slot take. */
export const SHOP_SLOT_CAPACITY_MAX = 50;

/** Slot lengths the owner can choose, in minutes. */
export const SHOP_SLOT_MINUTES = [30, 60, 90, 120] as const;

/** Hardest ceiling on the fulfilment window, to keep the availability payload bounded. */
export const SHOP_WINDOW_DAYS_MAX = 120;

/** Receipts a customer can upload to one order. */
export const SHOP_MAX_RECEIPTS = 5;
