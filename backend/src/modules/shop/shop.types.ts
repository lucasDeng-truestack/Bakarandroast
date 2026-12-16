import { ShopFulfilmentType, ShopItemKind, ShopOrderStatus, ShopPaymentChoice } from '@prisma/client';

/** GET /shop/config — the static parts the /order page needs before any order exists. */
export type ShopConfigPublic = {
  packages: {
    key: string;
    name: string;
    tagline: string;
    description: string;
    includes: string[];
    /** Photos, cover first. Empty until the owner adds some. */
    images: string[];
    /** Decimal string with two places, e.g. "88.00". */
    price: string;
    /** A package (the main spread) or an add-on ordered on its own. */
    kind: ShopItemKind;
    /** Who cooks it, one of `caterers`. */
    caterer: string;
  }[];
  /** Every caterer, in menu order. */
  caterers: string[];
  pickupArea: string;
  /** Inclusive YYYY-MM-DD bounds for the fulfilment date. */
  minDate: string;
  maxDate: string;
  /** Default serving window, on the hour. A day can override it (see availability). */
  defaultHours: { start: string; end: string };
  /** False while pre-orders have not opened yet; then `ordersOpenDate` is when they do. */
  ordersOpen: boolean;
  ordersOpenDate: string | null;
  /** The owner's terms and conditions, plain text, or null when none are set. */
  terms: string | null;
};

/** One package as the owner sees it in the admin, hidden ones included. */
export type ShopPackageAdmin = {
  id: string;
  name: string;
  tagline: string;
  description: string;
  includes: string[];
  images: string[];
  /** Decimal string with two places, e.g. "88.00". */
  price: string;
  active: boolean;
  sortOrder: number;
  kind: ShopItemKind;
  caterer: string;
  updatedAt: string;
};

/** Where the customer pays, set by the owner in the admin. Every field can be empty. */
export type ShopPaymentDetails = {
  bankName: string | null;
  accountName: string | null;
  accountNumber: string | null;
  /** DuitNow / bank QR image URL. */
  qrUrl: string | null;
};

/** GET /shop/contact — the business WhatsApp number the site links to. */
export type ShopContact = {
  /** Digits with country code, for wa.me links: "601175126433". */
  whatsappNumber: string;
  /** For reading: "+60 11-7512 6433". */
  whatsappDisplay: string;
  /** The registered business (SSM) for the footer, or null when neither name nor number is set. */
  business: { name: string | null; regNo: string | null; address: string | null } | null;
  /** Whether the owner has saved a privacy notice, so the footers know to link to /privacy. */
  hasPrivacyNotice: boolean;
};

/** The privacy notice page: the owner's text, or null when none is saved. */
export type ShopPrivacyNotice = {
  text: string | null;
  /** ISO time of the last change, or null. */
  updatedAt: string | null;
  business: ShopContact['business'];
};

/**
 * The saved order page: the order plus where to pay. `pickupAddress` is the full pickup address,
 * for a pickup order only, and only once the customer has said they paid (or the owner has
 * confirmed payment); until then it is null and the page shows `pickupArea`.
 */
export type ShopOrderPage = ShopOrderPublic & {
  payment: ShopPaymentDetails;
  pickupAddress: string | null;
  /**
   * Whether "Add more to this order" is open: the order (or the one it adds to) is not cancelled,
   * has been paid for or claimed, and its date is still outside the notice cut-off.
   */
  canAddMore: boolean;
};

/** One open fulfilment date with the exact time slots offered on it. */
export type ShopAvailabilityDay = {
  date: string;
  /** "HH:00-HH:00" windows, resolved from that day's serving hours. Never empty. */
  slots: string[];
};

/**
 * GET /shop/availability — the live, uncached picture the date/time picker needs: which dates
 * are open and, for each, the slots on offer. Closed or serve-nothing days are left out.
 */
export type ShopAvailabilityPublic = {
  minDate: string;
  maxDate: string;
  ordersOpen: boolean;
  ordersOpenDate: string | null;
  days: ShopAvailabilityDay[];
};

/** One owner-set day override, for the admin schedule screen. `note` is owner-only. */
export type ShopScheduleDay = {
  date: string;
  closed: boolean;
  note: string | null;
  serveStart: string | null;
  serveEnd: string | null;
};

/** GET /shop/admin/schedule — the live rules plus every upcoming owner-set day. */
export type ShopSchedule = {
  earliestDate: string;
  ordersOpenDate: string | null;
  minNoticeDays: number;
  windowDays: number;
  defaultHours: { start: string; end: string };
  /** Length of one time slot, in minutes. */
  slotMinutes: number;
  /** How many orders one time slot takes. */
  slotCapacity: number;
  minDate: string;
  maxDate: string;
  days: ShopScheduleDay[];
};

export type ShopOrderItemView = {
  packageKey: string;
  packageName: string;
  /** Who cooks it. Null on orders placed before caterers existed. */
  caterer: string | null;
  /** "What's included" lines and description, as they were when ordered. Empty on older orders of a deleted package. */
  includes: string[];
  description: string;
  unitPrice: string;
  quantity: number;
};

export type ShopReceiptView = {
  id: string;
  fileUrl: string;
  fileName: string | null;
  createdAt: string;
};

/** The public order page (keyed by accessToken). The single source of truth after checkout. */
export type ShopOrderPublic = {
  reference: string;
  accessToken: string;
  status: ShopOrderStatus;
  type: ShopFulfilmentType;
  address: {
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    postcode: string;
    country: 'Malaysia';
    notes: string | null;
  } | null;
  pickupArea: string | null;
  fulfilmentDate: string;
  timeSlot: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  items: ShopOrderItemView[];
  subtotal: string;
  total: string;
  paymentChoice: ShopPaymentChoice;
  amountDue: string;
  depositPaidAt: string | null;
  fullyPaidAt: string | null;
  /** When the customer said they have paid. The owner still confirms it. */
  customerPaidAt: string | null;
  /**
   * Until when the time slot is kept for this unpaid order (ISO). Null or past: not kept, so
   * someone else may take the slot before this customer taps "Payment made".
   */
  holdUntil: string | null;
  /** On an add-on order: the order it adds to. Null on an ordinary order. */
  addOnTo: { reference: string; accessToken: string } | null;
  /** On an ordinary order: the add-on orders placed onto it, cancelled ones included. */
  addOns: ShopAddOnView[];
  /** True once the order is saved to a customer account (whose is never shown). */
  inAccount: boolean;
  receipts: ShopReceiptView[];
  createdAt: string;
};

/** What POST /shop/orders returns: just enough to redirect to the order page. */
export type ShopOrderCreated = {
  reference: string;
  accessToken: string;
};

/** Admin list row. */
/** An add-on order, as listed on the order it adds to. */
export type ShopAddOnView = {
  reference: string;
  accessToken: string;
  status: ShopOrderStatus;
  total: string;
  /** The customer tapped "Payment made" on it. */
  customerPaid: boolean;
};

/** One day's times for the order editor. `used` at or above `capacity` means the time is full. */
export type ShopAdminSlots = {
  date: string;
  /** The day is closed on the schedule (the default hours are listed anyway). */
  closed: boolean;
  capacity: number;
  slots: { slot: string; used: number }[];
};

export type ShopOrderAdmin = ShopOrderPublic & {
  id: string;
  /** Money confirmed as received. Above `total` (after an edit) the difference is a refund to give. */
  amountReceived: string;
  adminNotes: string | null;
  /** When the owner marked it completed (picked up or delivered), or null. */
  completedAt: string | null;
  updatedAt: string;
};

/** One of a signed-in customer's orders, for their account page. Opens at /order/<accessToken>. */
export type ShopOrderMine = {
  reference: string;
  accessToken: string;
  status: ShopOrderStatus;
  type: ShopFulfilmentType;
  fulfilmentDate: string;
  timeSlot: string;
  total: string;
  /** "2 × Family Feast, 1 × Smoke Box" */
  summary: string;
  /** True once the customer has said they paid (or, on older orders, uploaded a receipt). */
  receiptUploaded: boolean;
  createdAt: string;
};

/**
 * Contact and delivery details to prefill checkout, taken only from orders this customer placed
 * while signed in (never from guest orders that merely carry the same email).
 */
export type ShopCustomerDetails = {
  name: string;
  phone: string;
  address: { line1: string; line2: string; city: string; state: string; postcode: string } | null;
};

/** GET /shop/me */
export type ShopMe = {
  email: string;
  details: ShopCustomerDetails | null;
  orders: ShopOrderMine[];
};
