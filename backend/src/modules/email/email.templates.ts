import { CateringBooking, ShopOrder, ShopOrderItem } from '@prisma/client';
import { SHOP_WHATSAPP_DEFAULT } from '../shop/shop.config';

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const C = {
  night: '#0B0908',
  cream: '#F4ECE1',
  ink: '#1B1A16',
  ember: '#E86A1C',
  muted: '#6B655C',
  line: '#E2D6C5',
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Subjects are headers: strip CR/LF so nothing can inject a new header line. */
function subjectSafe(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/** `@db.Date` is 00:00 UTC of the calendar day; format in UTC so it never shifts. */
/** "Sat 12 Dec" for subject lines. eventDate is a UTC calendar date. */
function shortEventDate(d: Date): string {
  return d
    .toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
    .replace(',', '');
}

export function formatEventDate(d: Date): string {
  return new Intl.DateTimeFormat('en-MY', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

function formatHoldUntil(d: Date): string {
  return new Intl.DateTimeFormat('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

/** Paragraph from trusted copy plus already-escaped fragments. */
function p(html: string): string {
  return `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${C.ink};">${html}</p>`;
}

function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td style="border-radius:999px;background:${C.ember};"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 28px;font-size:15px;font-weight:bold;color:${C.cream};text-decoration:none;border-radius:999px;">${escapeHtml(label)}</a></td></tr></table>`;
}

type Row = [label: string, value: string | null | undefined];

function summaryRows(b: CateringBooking): Row[] {
  return [
    ['Reference', b.reference],
    ['Date', formatEventDate(b.eventDate)],
    ['Delivery time', b.serviceTime],
    ['Package', b.packageName],
    ['Pax', String(b.guests)],
    ['Occasion', b.occasion],
    ['Total', b.quoteAmount != null ? `RM ${b.quoteAmount.toFixed(2)}` : null],
    [
      b.paymentChoice === 'FULL' ? 'To pay (in full)' : 'To pay now (half)',
      b.depositAmount != null ? `RM ${b.depositAmount.toFixed(2)}` : null,
    ],
    ['Delivery address', b.eventAddress],
  ];
}

function table(rows: Row[]): string {
  const body = rows
    .filter(([, v]) => v != null && v !== '')
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 12px 8px 0;font-size:13px;color:${C.muted};vertical-align:top;white-space:nowrap;border-bottom:1px solid ${C.line};">${escapeHtml(k)}</td><td style="padding:8px 0;font-size:14px;color:${C.ink};vertical-align:top;border-bottom:1px solid ${C.line};">${escapeHtml(v)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px;border-collapse:collapse;">${body}</table>`;
}

function tableText(rows: Row[]): string {
  return rows
    .filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

/**
 * The header of every email: the logo, served by the public site. Mail apps cannot load an image
 * from localhost, so without a real https site URL it stays as text. The alt text is the name,
 * styled by the cell around it, so it still reads right when a mail app blocks images.
 */
function brandMark(): string {
  const site = (process.env.PUBLIC_SITE_URL ?? '').trim().replace(/\/+$/, '');
  if (!/^https:\/\//i.test(site)) return 'BAKAR &amp; ROAST';
  return `<img src="${escapeHtml(site)}/images/logo-email.png" width="150" height="119" alt="BAKAR &amp; ROAST" style="display:block;border:0;outline:none;text-decoration:none;height:auto;max-width:150px;color:${C.cream};">`;
}

/** Which site an email is from. The Bun Theory gets its own name in the header and footer. */
export type EmailBrand = 'bakar-roast' | 'bun-theory';

/** Where the registered business line goes in an email's footer. Invisible if left as it is. */
const BUSINESS_MARK = '<!--business-->';

/**
 * Adds the registered business (SSM) under an email's footer: "NAME · Reg. No. X". The email
 * service calls it on every email just before sending; with nothing saved the email is unchanged.
 */
export function withBusinessLine(
  c: EmailContent,
  business: { name: string | null; regNo: string | null } | null,
): EmailContent {
  const line = [business?.name, business?.regNo ? `Reg. No. ${business.regNo}` : null]
    .filter(Boolean)
    .join(' · ');
  if (!line) return c;
  return {
    ...c,
    html: c.html.replace(BUSINESS_MARK, `<br>${escapeHtml(line)}`),
    text: `${c.text}\n${line}`,
  };
}

function layout(innerHtml: string, brand: EmailBrand = 'bakar-roast'): string {
  const bun = brand === 'bun-theory';
  return `<!doctype html><html><body style="margin:0;padding:0;background:${C.cream};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${C.cream};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;font-family:Arial,Helvetica,sans-serif;">
<tr><td style="background:${C.night};padding:20px 24px;font-size:18px;font-weight:bold;letter-spacing:3px;text-transform:uppercase;color:${C.cream};">${bun ? 'THE BUN THEORY' : brandMark()}</td></tr>
<tr><td style="background:${C.cream};padding:28px 24px 8px;">${innerHtml}</td></tr>
<tr><td style="padding:16px 24px 24px;border-top:1px solid ${C.line};font-size:12px;line-height:1.6;color:${C.muted};">${bun ? 'The Bun Theory by Bakar &amp; Roast' : 'Real Smoke, Bold Flavours.'}<br>Petaling Jaya, Kuala Lumpur${BUSINESS_MARK}</td></tr>
</table></td></tr></table></body></html>`;
}

const FOOTER_TEXT = '\n\nReal Smoke, Bold Flavours.\nPetaling Jaya, Kuala Lumpur';

interface Part {
  html: string;
  text: string;
}

/** Copy is trusted; every value interpolated must already be escaped by the caller. */
const para = (html: string, text: string): Part => ({ html: p(html), text });
const cta = (href: string, label: string): Part => ({
  html: button(href, label),
  text: `${label}: ${href}`,
});
const summary = (rows: Row[]): Part => ({
  html: table(rows),
  text: tableText(rows),
});

function build(subject: string, parts: Part[]): EmailContent;
function build(subject: string, brand: EmailBrand, parts: Part[]): EmailContent;
function build(subject: string, a: EmailBrand | Part[], b?: Part[]): EmailContent {
  const brand: EmailBrand = typeof a === 'string' ? a : 'bakar-roast';
  const parts = typeof a === 'string' ? (b ?? []) : a;
  const footer =
    brand === 'bun-theory'
      ? '\n\nThe Bun Theory by Bakar & Roast\nPetaling Jaya, Kuala Lumpur'
      : FOOTER_TEXT;
  return {
    subject: subjectSafe(subject),
    html: layout(parts.map((x) => x.html).join(''), brand),
    text: parts.map((x) => x.text).join('\n\n') + footer,
  };
}

function hi(b: CateringBooking): Part {
  return para(`Hi ${escapeHtml(b.customerName)},`, `Hi ${b.customerName},`);
}

/**
 * Catering has no customer booking page and no admin screen any more (the site sells through
 * /order). Customer emails point to WhatsApp, quoting the reference, and to /order; owner emails
 * point to the admin home.
 */
/**
 * WhatsApp links go through the site's /wa page, which sends the reader on to whatever business
 * number the owner has saved in the admin. Without a real site URL, the built-in number is used.
 */
// Read when an email is built, not when this file loads: the .env file is not loaded that early.
const whatsappBase = () => {
  const site = (process.env.PUBLIC_SITE_URL ?? '').trim().replace(/\/+$/, '');
  return /^https:\/\//i.test(site) ? `${site}/wa` : `https://wa.me/${SHOP_WHATSAPP_DEFAULT}`;
};
const whatsappLink = (b: CateringBooking) =>
  `${whatsappBase()}?text=${encodeURIComponent(`Hi Bakar & Roast, about my catering booking ${b.reference}.`)}`;
const orderLink = (site: string) => `${site}/order`;
const adminLink = (_site: string, _b: CateringBooking) =>
  `${(process.env.ADMIN_URL?.trim() || 'http://localhost:3300').replace(/\/+$/, '')}/admin`;

export function bookingReceivedEmail(
  b: CateringBooking,
  site: string,
): EmailContent {
  const hold = b.holdExpiresAt
    ? para(
        `We are holding your date until <strong>${escapeHtml(formatHoldUntil(b.holdExpiresAt))}</strong>.`,
        `We are holding your date until ${formatHoldUntil(b.holdExpiresAt)}.`,
      )
    : para(
        'We are holding your date for now.',
        'We are holding your date for now.',
      );
  return build(`We have your request, ${b.reference}`, [
    hi(b),
    para(
      'Thanks for choosing us. We have your catering request and we will call you soon to talk it through.',
      'Thanks for choosing us. We have your catering request and we will call you soon to talk it through.',
    ),
    hold,
    summary(summaryRows(b)),
    cta(whatsappLink(b), 'Message us on WhatsApp'),
  ]);
}

export function ownerNewRequestEmail(
  b: CateringBooking,
  site: string,
): EmailContent {
  const date = formatEventDate(b.eventDate);
  const rows: Row[] = [
    ...summaryRows(b),
    ['Customer', b.customerName],
    ['Phone', b.customerPhone],
    ['Email', b.customerEmail],
    ['Dietary', b.dietaryNotes],
    ['Notes', b.notes],
  ];
  const parts: Part[] = [
    para(
      `New catering request for <strong>${escapeHtml(date)}</strong>. The date is on hold until you approve or decline.`,
      `New catering request for ${date}. The date is on hold until you approve or decline.`,
    ),
  ];
  if (b.holdExpiresAt) {
    parts.push(
      para(
        `The hold ends ${escapeHtml(formatHoldUntil(b.holdExpiresAt))}.`,
        `The hold ends ${formatHoldUntil(b.holdExpiresAt)}.`,
      ),
    );
  }
  parts.push(summary(rows), cta(adminLink(site, b), 'Open booking'));
  return build(`New request for ${shortEventDate(b.eventDate)}`, parts);
}

/** Owner: the customer uploaded a payment receipt. */
export function ownerReceiptUploadedEmail(
  b: CateringBooking,
  site: string,
): EmailContent {
  const date = formatEventDate(b.eventDate);
  return build(`Receipt for ${b.reference}`, [
    para(
      `${escapeHtml(b.customerName)} uploaded a payment receipt for <strong>${escapeHtml(date)}</strong>, so the booking is confirmed. Check the money is in your bank and tick Payment received. If it is not there, or you cannot make it, cancel the booking.`,
      `${b.customerName} uploaded a payment receipt for ${date}, so the booking is confirmed. Check the money is in your bank and tick Payment received. If it is not there, or you cannot make it, cancel the booking.`,
    ),
    summary(summaryRows(b)),
    cta(adminLink(site, b), 'Open booking'),
  ]);
}

export function bookingApprovedEmail(
  b: CateringBooking,
  site: string,
): EmailContent {
  return build('Your date is confirmed', [
    hi(b),
    para(
      'Good news. Your date is confirmed. We will bring the fire.',
      'Good news. Your date is confirmed. We will bring the fire.',
    ),
    summary(summaryRows(b)),
    cta(whatsappLink(b), 'Message us on WhatsApp'),
  ]);
}

export function bookingDeclinedEmail(
  b: CateringBooking,
  site: string,
): EmailContent {
  const reason = b.declineReason?.trim();
  const parts: Part[] = [
    hi(b),
    para(
      'Thank you for asking us. We are sorry, but we cannot take this booking.',
      'Thank you for asking us. We are sorry, but we cannot take this booking.',
    ),
  ];
  if (reason) {
    parts.push(
      para(
        `<strong>Note from us:</strong> ${escapeHtml(reason)}`,
        `Note from us: ${reason}`,
      ),
    );
  }
  parts.push(
    para(
      'We would love to cook for you another time.',
      'We would love to cook for you another time.',
    ),
    summary(summaryRows(b)),
    cta(orderLink(site), 'Order online'),
  );
  return build('About your request', parts);
}

export function bookingCancelledEmail(
  b: CateringBooking,
  site: string,
): EmailContent {
  return build('Your booking is cancelled', [
    hi(b),
    para(
      'Your booking is cancelled and the date has been released.',
      'Your booking is cancelled and the date has been released.',
    ),
    summary(summaryRows(b)),
    cta(orderLink(site), 'Order online'),
  ]);
}

export function bookingExpiredEmail(
  b: CateringBooking,
  site: string,
): EmailContent {
  return build('We could not confirm in time', [
    hi(b),
    para(
      'We could not confirm your request in time, so the date has been released. We are sorry about that.',
      'We could not confirm your request in time, so the date has been released. We are sorry about that.',
    ),
    para(
      'If you still want us there, message us on WhatsApp, or order online.',
      'If you still want us there, message us on WhatsApp, or order online.',
    ),
    summary(summaryRows(b)),
    cta(orderLink(site), 'Order online'),
  ]);
}

export function ownerCustomerCancelledEmail(
  b: CateringBooking,
  site: string,
): EmailContent {
  const date = formatEventDate(b.eventDate);
  return build(`${b.reference} was cancelled`, [
    para(
      `${escapeHtml(b.customerName)} cancelled their booking. <strong>${escapeHtml(date)}</strong> is free again.`,
      `${b.customerName} cancelled their booking. ${date} is free again.`,
    ),
    summary([
      ...summaryRows(b),
      ['Phone', b.customerPhone],
      ['Email', b.customerEmail],
    ]),
    cta(adminLink(site, b), 'Open booking'),
  ]);
}

export function signInCodeEmail(otp: string, brand: EmailBrand = 'bakar-roast'): EmailContent {
  const code = escapeHtml(otp);
  const name = brand === 'bun-theory' ? 'Bun Theory' : 'Bakar & Roast';
  return build(`Your ${name} code: ${otp}`, brand, [
    para('Here is your code:', 'Here is your code:'),
    {
      html: `<p style="margin:0 0 24px;font-size:36px;font-weight:bold;letter-spacing:8px;color:${C.ink};">${code}</p>`,
      text: otp,
    },
    para(
      'This code expires in 5 minutes. If you did not ask for it, ignore this email.',
      'This code expires in 5 minutes. If you did not ask for it, ignore this email.',
    ),
  ]);
}

// ─── Bakar & Roast shop orders (owner alerts) ───────────────────────────────

/** `houseKitchen`: our own kitchen's name, whose items get no "(cooked by)" tag. */
/** `addOnTo`: on an add-on order, the reference of the order it adds to. */
export type ShopOrderWithItems = ShopOrder & {
  items: ShopOrderItem[];
  houseKitchen?: string;
  addOnTo?: string | null;
};

const shopAdminLink = () =>
  `${(process.env.ADMIN_URL?.trim() || 'http://localhost:3300').replace(/\/+$/, '')}/admin/shop-orders`;

/** "12:00-13:00" -> "12pm – 1pm". */
function slotText(slot: string): string {
  const t = (hhmm: string) => {
    const h = parseInt(hhmm.slice(0, 2), 10);
    const m = hhmm.slice(3, 5);
    return `${h % 12 === 0 ? 12 : h % 12}${m && m !== '00' ? `:${m}` : ''}${h < 12 ? 'am' : 'pm'}`;
  };
  const [a, z] = slot.split('-');
  return a && z ? `${t(a)} – ${t(z)}` : slot;
}

function shopRows(o: ShopOrderWithItems): Row[] {
  const items = o.items
    .map((i) => `${i.quantity} × ${i.packageName}${i.caterer && i.caterer !== (o.houseKitchen ?? 'Bakar & Roast') && i.caterer !== 'Bakar & Roast' ? ` (${i.caterer})` : ''}`)
    .join(', ');
  const address =
    o.type === 'DELIVERY'
      ? [o.addressLine1, o.addressLine2, [o.postcode, o.city].filter(Boolean).join(' '), o.state].filter(Boolean).join(', ')
      : null;
  return [
    ['Reference', o.reference],
    ['Add-on to', o.addOnTo],
    ['When', `${formatEventDate(o.fulfilmentDate)}, ${slotText(o.timeSlot)}`],
    ['How', o.type === 'DELIVERY' ? 'Delivery' : 'Pickup'],
    ['Address', address],
    ['Notes', o.deliveryNotes],
    ['Items', items],
    ['Total', `RM ${o.total.toFixed(2)}`],
    [o.paymentChoice === 'FULL' ? 'To pay (in full)' : 'To pay now (half)', `RM ${o.amountDue.toFixed(2)}`],
    ['Customer', o.customerName],
    ['Phone', o.customerPhone],
    ['Email', o.customerEmail],
  ];
}

/** Owner: a new order was placed on /order. It waits for payment. */
export function shopOwnerNewOrderEmail(o: ShopOrderWithItems): EmailContent {
  return build(`New order ${o.reference} for ${shortEventDate(o.fulfilmentDate)}`, [
    para(
      `<strong>${escapeHtml(o.customerName)}</strong> placed an order. It is waiting for payment. You will get another email when they tap Payment made.`,
      `${o.customerName} placed an order. It is waiting for payment. You will get another email when they tap Payment made.`,
    ),
    summary(shopRows(o)),
    cta(shopAdminLink(), 'Open orders'),
  ]);
}

/** Owner: the customer says they have paid. The owner checks the bank, then confirms. */
export function shopOwnerPaymentMadeEmail(o: ShopOrderWithItems): EmailContent {
  return build(`Payment made: ${o.reference}, please confirm`, [
    para(
      `<strong>${escapeHtml(o.customerName)}</strong> says they have paid <strong>RM ${escapeHtml(o.amountDue.toFixed(2))}</strong> for ${escapeHtml(o.reference)}. Check it is in your bank, then confirm the payment in the admin.`,
      `${o.customerName} says they have paid RM ${o.amountDue.toFixed(2)} for ${o.reference}. Check it is in your bank, then confirm the payment in the admin.`,
    ),
    summary(shopRows(o)),
    cta(shopAdminLink(), 'Confirm payment'),
  ]);
}

/**
 * Customer: the owner confirmed the money arrived (the deposit, or the whole amount). Links to the
 * order's thank-you page; pickup orders get the pickup address.
 */
export function shopPaymentConfirmedEmail(
  o: ShopOrderWithItems,
  site: string,
  stage: 'DEPOSIT' | 'FULL',
  pickupAddress: string | null,
): EmailContent {
  const items = o.items.map((i) => `${i.quantity} × ${i.packageName}`).join(', ');
  const paid = stage === 'FULL' ? o.total : o.amountDue;
  const balance = stage === 'FULL' ? null : o.total.minus(o.amountDue);
  const rows: Row[] = [
    ['Reference', o.reference],
    ['Add-on to', o.addOnTo],
    ['When', `${formatEventDate(o.fulfilmentDate)}, ${slotText(o.timeSlot)}`],
    ['How', o.type === 'DELIVERY' ? 'Delivery' : 'Pickup'],
    [o.type === 'DELIVERY' ? 'Deliver to' : 'Pick up at', o.type === 'DELIVERY'
      ? [o.addressLine1, o.addressLine2, [o.postcode, o.city].filter(Boolean).join(' '), o.state].filter(Boolean).join(', ')
      : pickupAddress],
    ['Items', items],
    ['Total', `RM ${o.total.toFixed(2)}`],
    [stage === 'FULL' ? 'Paid in full' : 'Deposit received', `RM ${paid.toFixed(2)}`],
    ['Balance', balance && balance.gt(0) ? `RM ${balance.toFixed(2)}` : null],
  ];
  const line =
    stage === 'FULL'
      ? 'We have received your payment in full. Your order is confirmed.'
      : 'We have received your deposit. Your order is confirmed.';
  const wa = `${whatsappBase()}?text=${encodeURIComponent(`Hi Bakar & Roast, about my order ${o.reference}.`)}`;
  return build(`Payment confirmed: order ${o.reference}`, [
    para(`Hi ${escapeHtml(o.customerName)},`, `Hi ${o.customerName},`),
    para(
      `${line} We will be in touch on WhatsApp before the day.`,
      `${line} We will be in touch on WhatsApp before the day.`,
    ),
    summary(rows),
    cta(`${site}/thank-you/${encodeURIComponent(o.accessToken)}`, 'View your order'),
    para(
      `Questions? <a href="${escapeHtml(wa)}">Message us on WhatsApp</a> with your reference.`,
      `Questions? Message us on WhatsApp with your reference: ${wa}`,
    ),
  ]);
}

/**
 * Customer: the owner changed the order (items, date and time, delivery or pickup, contact).
 * Shows the order as it is now, what was received, and any balance to pay or refund to come.
 */
export function shopOrderUpdatedEmail(
  before: ShopOrderWithItems,
  o: ShopOrderWithItems,
  site: string,
  pickupAddress: string | null,
): EmailContent {
  const list = (x: ShopOrderWithItems) => x.items.map((i) => `${i.quantity} × ${i.packageName}`).sort().join(', ');
  const addr = (x: ShopOrderWithItems) =>
    [x.addressLine1, x.addressLine2, [x.postcode, x.city].filter(Boolean).join(' '), x.state].filter(Boolean).join(', ');
  const changed: string[] = [];
  if (list(before) !== list(o)) changed.push('the items');
  if (+before.fulfilmentDate !== +o.fulfilmentDate || before.timeSlot !== o.timeSlot) changed.push('the date and time');
  if (before.type !== o.type) changed.push(o.type === 'DELIVERY' ? 'pickup to delivery' : 'delivery to pickup');
  else if (o.type === 'DELIVERY' && addr(before) !== addr(o)) changed.push('the delivery address');
  if (before.customerName !== o.customerName || before.customerPhone !== o.customerPhone || before.customerEmail !== o.customerEmail) {
    changed.push('your contact details');
  }
  const what = changed.length ? changed.join(', ') : 'some details';
  const confirmed = o.status === 'DEPOSIT_PAID' || o.status === 'PAID';
  const received = confirmed ? o.amountReceived : null;
  const balance = received ? o.total.minus(received) : null;
  const totalLine = before.total.equals(o.total)
    ? `RM ${o.total.toFixed(2)}`
    : `RM ${o.total.toFixed(2)} (was RM ${before.total.toFixed(2)})`;
  const rows: Row[] = [
    ['Reference', o.reference],
    ['Add-on to', o.addOnTo],
    ['When', `${formatEventDate(o.fulfilmentDate)}, ${slotText(o.timeSlot)}`],
    ['How', o.type === 'DELIVERY' ? 'Delivery' : 'Pickup'],
    [o.type === 'DELIVERY' ? 'Deliver to' : 'Pick up at', o.type === 'DELIVERY' ? addr(o) : confirmed ? pickupAddress : null],
    ['Items', o.items.map((i) => `${i.quantity} × ${i.packageName}`).join(', ')],
    ['Total', totalLine],
    ['Received', received ? `RM ${received.toFixed(2)}` : null],
    ['Balance to pay', balance && balance.gt(0) ? `RM ${balance.toFixed(2)}` : null],
    ['Refund to you', balance && balance.lt(0) ? `RM ${balance.neg().toFixed(2)}` : null],
  ];
  const money =
    balance && balance.lt(0)
      ? ' We will message you on WhatsApp to arrange your refund.'
      : balance && balance.gt(0) && !before.total.equals(o.total)
        ? ' We will message you on WhatsApp about the balance.'
        : !confirmed && !before.total.equals(o.total)
          ? ' We will message you on WhatsApp about the payment.'
          : '';
  const wa = `${whatsappBase()}?text=${encodeURIComponent(`Hi Bakar & Roast, about my order ${o.reference}.`)}`;
  return build(`Order updated: ${o.reference}`, [
    para(`Hi ${escapeHtml(o.customerName)},`, `Hi ${o.customerName},`),
    para(
      `We updated your order <strong>${escapeHtml(o.reference)}</strong>: ${escapeHtml(what)}. Here it is as it stands now.${money}`,
      `We updated your order ${o.reference}: ${what}. Here it is as it stands now.${money}`,
    ),
    summary(rows),
    cta(`${site}/thank-you/${encodeURIComponent(o.accessToken)}`, 'View your order'),
    para(
      `Not what you expected? <a href="${escapeHtml(wa)}">Message us on WhatsApp</a> with your reference.`,
      `Not what you expected? Message us on WhatsApp with your reference: ${wa}`,
    ),
  ]);
}

/**
 * Customer: the owner cancelled the order. Anyone who may have paid (the owner confirmed money,
 * or the customer tapped Payment made) is told a refund is arranged on WhatsApp.
 */
export function shopOrderCancelledEmail(o: ShopOrderWithItems, site: string): EmailContent {
  const items = o.items.map((i) => `${i.quantity} × ${i.packageName}`).join(', ');
  const mayHavePaid = o.depositPaidAt != null || o.fullyPaidAt != null || o.customerPaidAt != null;
  const wa = `${whatsappBase()}?text=${encodeURIComponent(`Hi Bakar & Roast, about my cancelled order ${o.reference}.`)}`;
  const refund = mayHavePaid
    ? 'If you have already paid, we will message you on WhatsApp to arrange your refund.'
    : 'No payment is needed for this order.';
  return build(`Order cancelled: ${o.reference}`, [
    para(`Hi ${escapeHtml(o.customerName)},`, `Hi ${o.customerName},`),
    para(
      `Your order <strong>${escapeHtml(o.reference)}</strong> has been cancelled. ${refund}`,
      `Your order ${o.reference} has been cancelled. ${refund}`,
    ),
    summary([
      ['Reference', o.reference],
      ['Add-on to', o.addOnTo],
      ['Was for', `${formatEventDate(o.fulfilmentDate)}, ${slotText(o.timeSlot)}`],
      ['Items', items],
      ['Total', `RM ${o.total.toFixed(2)}`],
    ]),
    para(
      `Questions? <a href="${escapeHtml(wa)}">Message us on WhatsApp</a> with your reference.`,
      `Questions? Message us on WhatsApp with your reference: ${wa}`,
    ),
    cta(orderLink(site), 'Order again'),
  ]);
}

/**
 * Customer: they tapped "Payment made". We have the order and are checking the payment; the
 * payment-confirmed email follows once the owner confirms. Sent to the email typed at checkout.
 */
export function shopOrderReceivedEmail(o: ShopOrderWithItems, site: string): EmailContent {
  const items = o.items.map((i) => `${i.quantity} × ${i.packageName}`).join(', ');
  const wa = `${whatsappBase()}?text=${encodeURIComponent(`Hi Bakar & Roast, here is my payment receipt for order ${o.reference}.`)}`;
  const due = `RM ${o.amountDue.toFixed(2)}`;
  return build(`We have your order ${o.reference}`, [
    para(`Hi ${escapeHtml(o.customerName)},`, `Hi ${o.customerName},`),
    para(
      `Thank you. We have your ${o.addOnTo ? `add-on to order <strong>${escapeHtml(o.addOnTo)}</strong>, reference` : 'order'} <strong>${escapeHtml(o.reference)}</strong>, and are checking your payment of <strong>${escapeHtml(due)}</strong>. We will email you again once it is confirmed.`,
      `Thank you. We have your ${o.addOnTo ? `add-on to order ${o.addOnTo}, reference` : 'order'} ${o.reference}, and are checking your payment of ${due}. We will email you again once it is confirmed.`,
    ),
    summary([
      ['Reference', o.reference],
      ['Add-on to', o.addOnTo],
      ['When', `${formatEventDate(o.fulfilmentDate)}, ${slotText(o.timeSlot)}`],
      ['How', o.type === 'DELIVERY' ? 'Delivery' : 'Pickup'],
      ['Items', items],
      ['Total', `RM ${o.total.toFixed(2)}`],
      [o.paymentChoice === 'FULL' ? 'Paid' : 'Paid now (half)', due],
    ]),
    para(
      `To help us confirm faster, <a href="${escapeHtml(wa)}">WhatsApp us your receipt</a> if you have not yet.`,
      `To help us confirm faster, WhatsApp us your receipt if you have not yet: ${wa}`,
    ),
    cta(`${site}/thank-you/${encodeURIComponent(o.accessToken)}`, 'View your order'),
  ]);
}
