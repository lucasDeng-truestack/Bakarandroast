import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes, randomInt } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { nameCustomerFromOrder } from '../../common/customer-name';
import { addDays, fromDateOnly, klToday, toDateOnly } from '../catering/catering.dates';
import {
  SHOP_CATERER_DEFAULT,
  SHOP_HOLD_MINUTES,
  catererOrder,
  SHOP_MAX_RECEIPTS,
  SHOP_PACKAGES_MAX,
  SHOP_PICKUP_AREA,
  SHOP_WHATSAPP_DEFAULT,
  SHOP_RULES_DEFAULT,
  SHOP_WINDOW_DAYS_MAX,
} from './shop.config';
import { CreateShopOrderDto } from './dto/create-shop-order.dto';
import {
  CancelShopOrderDto,
  ChangeShopOrderTimeDto,
  MarkShopPaymentDto,
  SetShopDayDto,
  ShopDateRangeDto,
  ShopOrderQueryDto,
  ShopRangeHoursDto,
  UpdateShopOrderDto,
} from './dto/shop-admin.dto';
import {
  CreateShopPackageDto,
  MoveShopPackagesDto,
  RenameShopKitchenDto,
  ShopPackageIdsDto,
  ReorderShopPackagesDto,
  UpdateShopPackageDto,
} from './dto/shop-package.dto';
import {
  toShopOrderAdmin,
  toShopOrderPublic,
  type ShopOrderRow,
} from './shop.mappers';
import {
  ShopAvailabilityDay,
  ShopAvailabilityPublic,
  ShopConfigPublic,
  ShopContact,
  ShopPrivacyNotice,
  ShopMe,
  ShopAdminSlots,
  ShopOrderAdmin,
  ShopOrderCreated,
  ShopOrderPage,
  ShopOrderPublic,
  ShopPaymentDetails,
  ShopPackageAdmin,
  ShopSchedule,
  ShopScheduleDay,
} from './shop.types';

/** No 0/O/1/I so references read cleanly over the phone. */
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** The live availability rules, read from SystemSettings (or defaults when no row exists). */
type ShopRules = {
  earliestDate: string;
  ordersOpenDate: string | null;
  minNoticeDays: number;
  windowDays: number;
  serveStart: string;
  serveEnd: string;
  slotMinutes: number;
  slotCapacity: number;
};

function newReference(): string {
  let s = 'BR-';
  for (let i = 0; i < 6; i++) s += REF_ALPHABET[randomInt(REF_ALPHABET.length)];
  return s;
}

/** Minutes since midnight from "HH:mm". */
const minutesOf = (hhmm: string): number =>
  parseInt(hhmm.slice(0, 2), 10) * 60 + parseInt(hhmm.slice(3, 5), 10);

const clockOf = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * Back-to-back windows "HH:mm-HH:mm" of `slotMinutes` each, from start. A last piece shorter than
 * a slot is dropped. Empty when no whole slot fits.
 */
function slotsBetween(start: string, end: string, slotMinutes: number): string[] {
  const out: string[] = [];
  const last = minutesOf(end);
  for (let t = minutesOf(start); t + slotMinutes <= last; t += slotMinutes) {
    out.push(`${clockOf(t)}-${clockOf(t + slotMinutes)}`);
  }
  return out;
}

function dueFor(total: Prisma.Decimal, choice: 'DEPOSIT' | 'FULL'): Prisma.Decimal {
  return choice === 'FULL'
    ? total
    : total.div(2).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * The orders using a time slot: the customer tapped "Payment made", the owner confirmed money, or
 * an unpaid order is still inside its hold. A cancelled order never uses one.
 */
const usesSlot = (now: Date): Prisma.ShopOrderWhereInput => ({
  // An add-on shares the time of the order it adds to, so it never counts on its own.
  parentId: null,
  status: { not: 'CANCELLED' },
  OR: [
    { customerPaidAt: { not: null } },
    { status: { in: ['DEPOSIT_PAID', 'PAID'] } },
    { holdUntil: { gt: now } },
  ],
});

const holdFrom = (now: Date): Date => new Date(now.getTime() + SHOP_HOLD_MINUTES * 60_000);

const SLOT_TAKEN = {
  code: 'SLOT_TAKEN',
  message: 'That time was just taken. Please pick another time.',
};

/** Digits only, keeping a leading + if present. */
function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  return raw.trim().startsWith('+') ? `+${digits}` : digits;
}

/** "601175126433" -> "+60 11-7512 6433". Numbers of another shape are shown as "+digits". */
function displayPhone(digits: string): string {
  const m = /^60(\d{2})(\d{3,4})(\d{4})$/.exec(digits);
  return m ? `+60 ${m[1]}-${m[2]} ${m[3]}` : `+${digits}`;
}

const include = {
  items: true,
  receipts: true,
  parent: { select: { reference: true, accessToken: true } },
  // Only add-ons the customer said they paid for, or that were paid: one started and left
  // unpaid is not shown (like an unclaimed order), so nobody pays the wrong one.
  addOns: {
    where: {
      OR: [
        { customerPaidAt: { not: null } },
        { depositPaidAt: { not: null } },
        { status: { in: ['DEPOSIT_PAID', 'PAID'] } },
      ],
    },
    select: { reference: true, accessToken: true, status: true, total: true, customerPaidAt: true },
    orderBy: { createdAt: 'asc' },
    take: 50,
  },
} satisfies Prisma.ShopOrderInclude;

/** Paid for, or the customer said they paid: what an order needs before more can be added. */
const paidOrClaimed = (o: { status: string; customerPaidAt: Date | null }) =>
  o.customerPaidAt != null || o.status === 'DEPOSIT_PAID' || o.status === 'PAID';

@Injectable()
export class ShopService {
  private readonly logger = new Logger(ShopService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
  ) {}

  /** Our own kitchen's name (SystemSettings.shopHouseKitchen). */
  async houseKitchen(): Promise<string> {
    const row = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
      select: { shopHouseKitchen: true },
    });
    return row?.shopHouseKitchen ?? SHOP_CATERER_DEFAULT;
  }

  /** The live availability rules. Falls back to defaults when no SystemSettings row exists. */
  private async rules(): Promise<ShopRules> {
    const row = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
      select: {
        shopEarliestDate: true,
        shopOrdersOpenDate: true,
        shopMinNoticeDays: true,
        shopWindowDays: true,
        shopServeStart: true,
        shopServeEnd: true,
        shopSlotMinutes: true,
        shopSlotCapacity: true,
      },
    });
    if (!row) return { ...SHOP_RULES_DEFAULT };
    return {
      earliestDate: row.shopEarliestDate,
      ordersOpenDate: row.shopOrdersOpenDate,
      minNoticeDays: row.shopMinNoticeDays,
      // Hard ceiling so the availability payload stays bounded whatever is stored.
      windowDays: Math.min(row.shopWindowDays, SHOP_WINDOW_DAYS_MAX),
      serveStart: row.shopServeStart,
      serveEnd: row.shopServeEnd,
      slotMinutes: row.shopSlotMinutes,
      slotCapacity: Math.max(1, row.shopSlotCapacity),
    };
  }

  /**
   * Lock one date and time until the transaction ends, so counting who uses the slot and taking
   * it is one step: two customers can never both get its last place.
   */
  private async lockSlot(tx: Prisma.TransactionClient, date: string, slot: string): Promise<void> {
    const key = `shop-slot:${date}:${slot}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`;
  }

  /** Whether a slot has no place left, not counting `exceptId` (the order asking for it). */
  private async slotFull(
    tx: Prisma.TransactionClient,
    date: string,
    slot: string,
    capacity: number,
    now: Date,
    exceptId?: string,
  ): Promise<boolean> {
    const used = await tx.shopOrder.count({
      where: {
        fulfilmentDate: toDateOnly(date),
        timeSlot: slot,
        ...(exceptId ? { id: { not: exceptId } } : {}),
        ...usesSlot(now),
      },
    });
    return used >= capacity;
  }

  /** A date and time a customer may pick: inside the window, on an open day, an offered slot. */
  private async checkWhen(date: string, slot: string, rules: ShopRules): Promise<void> {
    const { minDate, maxDate } = this.window(rules);
    if (date < minDate || date > maxDate) {
      throw new BadRequestException({
        code: 'DATE_OUT_OF_RANGE',
        message: `Please pick a date between ${minDate} and ${maxDate}.`,
      });
    }
    const slots = await this.slotsForDate(date, rules);
    if (!slots) {
      throw new BadRequestException({
        code: 'DATE_CLOSED',
        message: 'We are not taking orders for that date. Please pick another day.',
      });
    }
    if (!slots.includes(slot)) {
      throw new BadRequestException({
        code: 'SLOT_UNAVAILABLE',
        message: 'That time is not available for the date you picked. Please pick another.',
      });
    }
  }

  /**
   * Fulfilment-date bounds. The earliest selectable date is the later of the official open date
   * and today + the notice buffer; the latest is today + the window. `maxDate` can fall before
   * `minDate` (a long buffer, a short window): callers treat that as "nothing open".
   */
  private window(rules: ShopRules): { minDate: string; maxDate: string } {
    const today = klToday();
    const buffered = addDays(today, rules.minNoticeDays);
    const minDate = buffered > rules.earliestDate ? buffered : rules.earliestDate;
    return { minDate, maxDate: addDays(today, rules.windowDays) };
  }

  /** Whether pre-orders have opened (today on or after the open date; null date = open now). */
  private ordersOpen(rules: ShopRules): boolean {
    return rules.ordersOpenDate == null || klToday() >= rules.ordersOpenDate;
  }

  /** Slots offered on one date, or null when that date takes no orders (closed or serves nothing). */
  private async slotsForDate(
    date: string,
    rules: ShopRules,
  ): Promise<string[] | null> {
    const row = await this.prisma.shopDay.findUnique({ where: { date: toDateOnly(date) } });
    if (row?.closed) return null;
    const slots =
      row && (row.serveStart || row.serveEnd)
        ? slotsBetween(row.serveStart ?? rules.serveStart, row.serveEnd ?? rules.serveEnd, rules.slotMinutes)
        : slotsBetween(rules.serveStart, rules.serveEnd, rules.slotMinutes);
    return slots.length > 0 ? slots : null;
  }

  async config(): Promise<ShopConfigPublic> {
    const rules = await this.rules();
    const { minDate, maxDate } = this.window(rules);
    // Only what the owner has switched on, in the owner's order.
    const packages = await this.prisma.shopPackage.findMany({
      where: { active: true },
      orderBy: PACKAGE_ORDER,
      take: SHOP_PACKAGES_MAX,
    });
    const settings = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
      select: { shopTerms: true },
    });
    return {
      packages: packages.map((p) => ({
        key: p.id,
        name: p.name,
        tagline: p.tagline,
        description: p.description,
        includes: p.includes,
        images: p.images,
        price: p.price.toFixed(2),
        kind: p.kind,
        caterer: p.caterer,
      })),
      caterers: catererOrder(packages, await this.houseKitchen()),
      pickupArea: SHOP_PICKUP_AREA,
      minDate,
      maxDate,
      defaultHours: { start: rules.serveStart, end: rules.serveEnd },
      ordersOpen: this.ordersOpen(rules),
      ordersOpenDate: rules.ordersOpenDate,
      terms: settings?.shopTerms?.trim() || null,
    };
  }

  /** The live picture the date/time picker needs: open dates and the slots on each. Uncached. */
  async availability(): Promise<ShopAvailabilityPublic> {
    const rules = await this.rules();
    const { minDate, maxDate } = this.window(rules);
    const head = {
      minDate,
      maxDate,
      ordersOpen: this.ordersOpen(rules),
      ordersOpenDate: rules.ordersOpenDate,
    };
    if (maxDate < minDate) return { ...head, days: [] };

    const overrides = await this.prisma.shopDay.findMany({
      where: { date: { gte: toDateOnly(minDate), lte: toDateOnly(maxDate) } },
      take: SHOP_WINDOW_DAYS_MAX + 1,
    });
    const dayMap = new Map(overrides.map((d) => [fromDateOnly(d.date), d]));
    const defaultSlots = slotsBetween(rules.serveStart, rules.serveEnd, rules.slotMinutes);
    // Slots with no place left are not offered: paid, claimed, or held by someone at checkout.
    const used = await this.prisma.shopOrder.groupBy({
      by: ['fulfilmentDate', 'timeSlot'],
      where: { fulfilmentDate: { gte: toDateOnly(minDate), lte: toDateOnly(maxDate) }, ...usesSlot(new Date()) },
      _count: { _all: true },
    });
    const usedBy = new Map(used.map((u) => [`${fromDateOnly(u.fulfilmentDate)}|${u.timeSlot}`, u._count._all]));

    const days: ShopAvailabilityDay[] = [];
    for (let d = minDate; d <= maxDate; d = addDays(d, 1)) {
      const o = dayMap.get(d);
      if (o?.closed) continue;
      const slots = (
        o && (o.serveStart || o.serveEnd)
          ? slotsBetween(o.serveStart ?? rules.serveStart, o.serveEnd ?? rules.serveEnd, rules.slotMinutes)
          : defaultSlots
      ).filter((s) => (usedBy.get(`${d}|${s}`) ?? 0) < rules.slotCapacity);
      if (slots.length === 0) continue; // serves nothing that day, or every slot is taken
      days.push({ date: d, slots });
    }
    return { ...head, days };
  }

  /** `userId` is the signed-in customer, or null for a guest. */
  async createOrder(dto: CreateShopOrderDto, userId: string | null = null): Promise<ShopOrderCreated> {
    if (typeof dto.website === 'string' && dto.website.trim() !== '') {
      throw new BadRequestException('Invalid request.');
    }

    // Idempotency: a repeat with the same key returns the order already created.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.shopOrder.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) {
        return { reference: existing.reference, accessToken: existing.accessToken };
      }
    }

    const rules = await this.rules();
    // An add-on takes everything but its items and payment choice from the order it adds to.
    const root = dto.addToToken ? await this.addOnRoot(dto.addToToken, rules) : null;
    if (!root) {
      if (!this.ordersOpen(rules)) {
        throw new BadRequestException({
          code: 'ORDERS_NOT_OPEN',
          message: `Ordering opens on ${rules.ordersOpenDate}. Please come back then.`,
        });
      }
      await this.checkWhen(dto.fulfilmentDate, dto.timeSlot, rules);
    }
    const fulfilmentDate = root ? fromDateOnly(root.fulfilmentDate) : dto.fulfilmentDate;
    const timeSlot = root ? root.timeSlot : dto.timeSlot;

    // Collapse duplicate package keys into one line with summed quantity.
    const quantities = new Map<string, number>();
    for (const item of dto.items) {
      quantities.set(item.packageKey, (quantities.get(item.packageKey) ?? 0) + item.quantity);
    }

    // Price is always read from the packages table, never trusted from the client. A package
    // the owner has hidden or deleted since the customer loaded the menu is refused.
    const found = await this.prisma.shopPackage.findMany({
      where: { id: { in: [...quantities.keys()] }, active: true },
    });
    const byId = new Map(found.map((p) => [p.id, p]));
    if (byId.size !== quantities.size) {
      throw new BadRequestException({
        code: 'PACKAGE_UNAVAILABLE',
        message:
          'One of the packages is no longer on the menu. Please refresh the page and check your order.',
      });
    }

    let subtotal = new Prisma.Decimal(0);
    const itemRows = [...quantities.entries()].map(([key, quantity]) => {
      const pkg = byId.get(key)!;
      const unitPrice = pkg.price;
      subtotal = subtotal.add(unitPrice.mul(quantity));
      return {
        packageKey: key,
        packageName: pkg.name,
        caterer: pkg.caterer,
        // Copied so the kitchen's "To prepare" list still shows the contents after a menu edit.
        includes: pkg.includes,
        description: pkg.description,
        unitPrice,
        quantity,
      };
    });

    // No delivery fee line for now (arranged over WhatsApp), so total equals subtotal.
    const total = subtotal;
    if (dto.expectedTotal !== undefined && !new Prisma.Decimal(dto.expectedTotal).equals(total)) {
      throw new BadRequestException({
        code: 'PRICE_CHANGED',
        message: `A price changed while you were ordering. The total is now RM ${total.toFixed(2)}.`,
      });
    }
    const paymentChoice = dto.paymentChoice ?? 'DEPOSIT';
    const amountDue = dueFor(total, paymentChoice);

    const isDelivery = (root?.type ?? dto.type) === 'DELIVERY';

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        // Count and take the slot under its lock, and keep it for SHOP_HOLD_MINUTES while the
        // customer pays. A full slot is refused before anything is saved.
        const created = await this.prisma.$transaction(async (tx) => {
          await this.lockSlot(tx, fulfilmentDate, timeSlot);
          const now = new Date();
          // A double submit waits on the lock behind its twin: answer with that order, not with
          // "taken" because of its hold.
          if (dto.idempotencyKey) {
            const twin = await tx.shopOrder.findUnique({
              where: { idempotencyKey: dto.idempotencyKey },
              include: { items: true },
            });
            if (twin) return twin;
          }
          if (!root && (await this.slotFull(tx, fulfilmentDate, timeSlot, rules.slotCapacity, now))) {
            throw new ConflictException(SLOT_TAKEN);
          }
          const where = root
            ? {
                type: root.type,
                addressLine1: root.addressLine1,
                addressLine2: root.addressLine2,
                city: root.city,
                state: root.state,
                postcode: root.postcode,
                deliveryNotes: root.deliveryNotes,
                customerName: root.customerName,
                customerPhone: root.customerPhone,
                customerEmail: root.customerEmail,
              }
            : {
                type: dto.type,
                addressLine1: isDelivery ? dto.addressLine1! : null,
                addressLine2: isDelivery ? dto.addressLine2?.trim() || null : null,
                city: isDelivery ? dto.city! : null,
                state: isDelivery ? dto.state! : null,
                postcode: isDelivery ? dto.postcode! : null,
                deliveryNotes: dto.deliveryNotes?.trim() || null,
                customerName: dto.customerName.trim(),
                customerPhone: normalisePhone(dto.customerPhone),
                customerEmail: dto.customerEmail.trim().toLowerCase(),
              };
          return tx.shopOrder.create({
            data: {
              reference: newReference(),
              accessToken: randomBytes(24).toString('base64url'),
              idempotencyKey: dto.idempotencyKey ?? null,
              ...where,
              fulfilmentDate: toDateOnly(fulfilmentDate),
              timeSlot,
              // An add-on belongs to whoever owns the order it adds to, never to the caller's sign-in.
              userId: root ? root.userId : (userId ?? null),
              parentId: root?.id ?? null,
              subtotal,
              total,
              paymentChoice,
              amountDue,
              // An add-on needs no hold: its time is the order's it adds to.
              holdUntil: root ? null : holdFrom(now),
              items: { create: itemRows },
            },
            include: { items: true },
          });
        });
        if (userId && !root) await nameCustomerFromOrder(this.prisma, userId, created.customerName);
        // No email yet: the owner and the customer hear about the order once the customer taps
        // "Payment made" (markCustomerPaid). Until then it is only an unpaid draft at its link.
        return { reference: created.reference, accessToken: created.accessToken };
      } catch (e) {
        // Reference / accessToken collision: retry with fresh identifiers.
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002'
        ) {
          const target = (e.meta?.target as string[] | undefined) ?? [];
          if (target.some((t) => t.includes('idempotencyKey'))) {
            // Raced with an identical submit: return that order instead of erroring.
            const existing = await this.prisma.shopOrder.findUnique({
              where: { idempotencyKey: dto.idempotencyKey! },
            });
            if (existing) {
              return { reference: existing.reference, accessToken: existing.accessToken };
            }
          }
          if (target.some((t) => t.includes('reference') || t.includes('accessToken'))) {
            continue;
          }
        }
        throw e;
      }
    }
    throw new ConflictException('Could not place the order. Please try again.');
  }

  private async findByToken(accessToken: string): Promise<ShopOrderRow> {
    const order = await this.prisma.shopOrder.findUnique({
      where: { accessToken },
      include,
    });
    if (!order) throw new NotFoundException('Order not found.');
    return order;
  }

  async getPublicOrder(accessToken: string): Promise<ShopOrderPage> {
    const [order, settings, rules] = await Promise.all([
      this.findByToken(accessToken),
      this.paymentSettings(),
      this.rules(),
    ]);
    // On an add-on, the order it adds to decides (its date is the same; cancelling it cancels this).
    const root = order.parentId
      ? await this.prisma.shopOrder.findUnique({ where: { id: order.parentId } })
      : order;
    // The full pickup address is shared once the customer says they have paid (or it is paid).
    const showAddress =
      order.type === 'PICKUP' && (order.customerPaidAt != null || order.status === 'DEPOSIT_PAID' || order.status === 'PAID');
    return {
      ...toShopOrderPublic(order),
      payment: settings.payment,
      pickupAddress: showAddress ? settings.pickupAddress : null,
      canAddMore: root ? this.addMoreProblem(root, rules) === null : false,
    };
  }

  /** Where customers pay (the bank details and QR the owner saved) and the pickup address. */
  private async paymentSettings(): Promise<{ payment: ShopPaymentDetails; pickupAddress: string | null }> {
    const row = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
      select: {
        cateringBankName: true,
        cateringBankAccountName: true,
        cateringBankAccountNumber: true,
        cateringPaymentQrUrl: true,
        shopPickupAddress: true,
      },
    });
    return {
      payment: {
        bankName: row?.cateringBankName ?? null,
        accountName: row?.cateringBankAccountName ?? null,
        accountNumber: row?.cateringBankAccountNumber ?? null,
        qrUrl: row?.cateringPaymentQrUrl ?? null,
      },
      pickupAddress: row?.shopPickupAddress?.trim() || null,
    };
  }

  /** The business WhatsApp number the site links to. */
  async contact(): Promise<ShopContact> {
    const row = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
      select: {
        shopWhatsappNumber: true,
        shopBusinessName: true,
        shopBusinessRegNo: true,
        shopBusinessAddress: true,
        shopPrivacyNotice: true,
      },
    });
    const whatsappNumber = row?.shopWhatsappNumber || SHOP_WHATSAPP_DEFAULT;
    const name = row?.shopBusinessName?.trim() || null;
    const regNo = row?.shopBusinessRegNo?.trim() || null;
    return {
      whatsappNumber,
      whatsappDisplay: displayPhone(whatsappNumber),
      business: name || regNo ? { name, regNo, address: row?.shopBusinessAddress?.trim() || null } : null,
      hasPrivacyNotice: !!row?.shopPrivacyNotice?.trim(),
    };
  }

  /** The privacy notice page: the owner's text and who the business is. */
  async privacyNotice(): Promise<ShopPrivacyNotice> {
    const row = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
      select: { shopPrivacyNotice: true, shopPrivacyUpdatedAt: true },
    });
    const text = row?.shopPrivacyNotice?.trim() || null;
    return {
      text,
      updatedAt: text ? (row?.shopPrivacyUpdatedAt?.toISOString() ?? null) : null,
      business: (await this.contact()).business,
    };
  }

  /**
   * The customer says they have paid (by transfer, or with the receipt sent on WhatsApp). Recorded
   * once; tapping again changes nothing. It never marks the order paid: the owner confirms that.
   */
  async markCustomerPaid(accessToken: string): Promise<ShopOrderPage> {
    const order = await this.findByToken(accessToken);
    if (order.status === 'CANCELLED') {
      throw new ConflictException('This order was cancelled.');
    }
    if (!order.customerPaidAt && order.status === 'AWAITING_PAYMENT') {
      const rules = await this.rules();
      const date = fromDateOnly(order.fulfilmentDate);
      const count = await this.prisma.$transaction(async (tx) => {
        await this.lockSlot(tx, date, order.timeSlot);
        const now = new Date();
        // Read again under the lock: the hold, or the time itself, may have changed since.
        const cur = await tx.shopOrder.findUnique({ where: { id: order.id } });
        if (!cur || fromDateOnly(cur.fulfilmentDate) !== date || cur.timeSlot !== order.timeSlot) {
          throw new ConflictException({ code: 'TRY_AGAIN', message: 'Your order just changed. Please try again.' });
        }
        // An add-on goes with its order: once that is cancelled, the add-on cannot be claimed.
        if (cur.parentId) {
          const parent = await tx.shopOrder.findUnique({ where: { id: cur.parentId }, select: { status: true } });
          if (!parent || parent.status === 'CANCELLED') {
            throw new ConflictException({
              code: 'ADDON_CANCELLED',
              message: 'The order this adds to was cancelled, so this cannot go ahead. Message us if that is not right.',
            });
          }
        }
        // Past its hold, the slot is only theirs if nobody else has taken its last place.
        const holding = (cur.holdUntil != null && cur.holdUntil > now) || cur.parentId != null;
        if (!holding && (await this.slotFull(tx, date, cur.timeSlot, rules.slotCapacity, now, cur.id))) {
          throw new ConflictException({
            code: 'SLOT_TAKEN',
            message: 'Your time was taken while you were paying. Pick another time below. Your payment is safe.',
          });
        }
        const { count } = await tx.shopOrder.updateMany({
          where: { id: cur.id, customerPaidAt: null, status: 'AWAITING_PAYMENT' },
          data: { customerPaidAt: now },
        });
        return count;
      });
      // Only the tap that recorded it sends the emails, so a double tap sends one of each: the
      // owner's "check your bank" alert and the customer's "we have your order".
      if (count === 1) {
        const addOnTo = order.parent?.reference ?? null;
        void this.houseKitchen().then((houseKitchen) =>
          this.email.shopOwnerPaymentMade({ ...order, items: order.items ?? [], houseKitchen, addOnTo }),
        );
        void this.email.shopOrderReceived({ ...order, items: order.items ?? [], addOnTo });
      }
    }
    return this.getPublicOrder(accessToken);
  }

  /**
   * Why more cannot be added to an order now, or null when it can: not cancelled, paid for or
   * claimed, and its date still outside the notice cut-off (the same one new orders have).
   */
  private addMoreProblem(
    o: { status: string; customerPaidAt: Date | null; fulfilmentDate: Date },
    rules: ShopRules,
  ): { code: string; message: string } | null {
    if (o.status === 'CANCELLED') {
      return { code: 'ADDON_CANCELLED', message: 'This order was cancelled, so nothing can be added to it.' };
    }
    if (!paidOrClaimed(o)) {
      return { code: 'ADDON_NOT_PAID', message: 'Finish paying for this order first, then add more.' };
    }
    if (fromDateOnly(o.fulfilmentDate) < this.window(rules).minDate) {
      return {
        code: 'ADDON_TOO_LATE',
        message: 'It is too close to the day to add more online. Message us on WhatsApp and we will help.',
      };
    }
    return null;
  }

  /** The order an add-on attaches to: the one whose link was used, or the order that one adds to. */
  private async addOnRoot(token: string, rules: ShopRules) {
    const linked = await this.prisma.shopOrder.findUnique({ where: { accessToken: token } });
    if (!linked) {
      throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'We could not find that order.' });
    }
    const root = linked.parentId
      ? ((await this.prisma.shopOrder.findUnique({ where: { id: linked.parentId } })) ?? linked)
      : linked;
    const problem = this.addMoreProblem(root, rules);
    if (problem) throw new ConflictException(problem);
    return root;
  }

  /**
   * "Keep my time slot": an unpaid order whose hold has run out takes its slot again for another
   * SHOP_HOLD_MINUTES, if the slot still has a place. A hold still running is left as it is, so a
   * slot cannot be kept forever by tapping.
   */
  async keepSlot(accessToken: string): Promise<ShopOrderPage> {
    const order = await this.findByToken(accessToken);
    if (order.status !== 'AWAITING_PAYMENT' || order.customerPaidAt || order.parentId) {
      return this.getPublicOrder(accessToken);
    }
    const rules = await this.rules();
    const date = fromDateOnly(order.fulfilmentDate);
    await this.checkWhen(date, order.timeSlot, rules);
    await this.prisma.$transaction(async (tx) => {
      await this.lockSlot(tx, date, order.timeSlot);
      const now = new Date();
      const cur = await tx.shopOrder.findUnique({ where: { id: order.id } });
      if (!cur || cur.customerPaidAt || (cur.holdUntil && cur.holdUntil > now)) return;
      if (fromDateOnly(cur.fulfilmentDate) !== date || cur.timeSlot !== order.timeSlot) return;
      if (await this.slotFull(tx, date, cur.timeSlot, rules.slotCapacity, now, cur.id)) {
        throw new ConflictException(SLOT_TAKEN);
      }
      await tx.shopOrder.update({ where: { id: cur.id }, data: { holdUntil: holdFrom(now) } });
    });
    return this.getPublicOrder(accessToken);
  }

  /**
   * Move an unpaid order to another date and time, once its hold has run out (its slot was
   * taken). The new slot is checked like checkout's and kept for SHOP_HOLD_MINUTES. Items and
   * price do not change.
   */
  async changeTime(accessToken: string, dto: ChangeShopOrderTimeDto): Promise<ShopOrderPage> {
    const order = await this.findByToken(accessToken);
    if (order.status !== 'AWAITING_PAYMENT' || order.customerPaidAt || order.parentId) {
      throw new ConflictException({
        code: 'ORDER_LOCKED',
        message: 'This order can no longer be changed here. Message us if you need a different time.',
      });
    }
    const rules = await this.rules();
    await this.checkWhen(dto.fulfilmentDate, dto.timeSlot, rules);
    await this.prisma.$transaction(async (tx) => {
      await this.lockSlot(tx, dto.fulfilmentDate, dto.timeSlot);
      const now = new Date();
      // Only once the hold has run out (the slot was lost), so moving back and forth can never
      // keep a slot without paying.
      const cur = await tx.shopOrder.findUnique({ where: { id: order.id } });
      if (cur?.holdUntil && cur.holdUntil > now) {
        throw new ConflictException({
          code: 'HOLD_RUNNING',
          message: 'Your time is still kept for you. Pay and tap Payment made.',
        });
      }
      if (await this.slotFull(tx, dto.fulfilmentDate, dto.timeSlot, rules.slotCapacity, now, order.id)) {
        throw new ConflictException(SLOT_TAKEN);
      }
      const { count } = await tx.shopOrder.updateMany({
        where: { id: order.id, customerPaidAt: null, status: 'AWAITING_PAYMENT' },
        data: { fulfilmentDate: toDateOnly(dto.fulfilmentDate), timeSlot: dto.timeSlot, holdUntil: holdFrom(now) },
      });
      if (count === 0) {
        throw new ConflictException({
          code: 'ORDER_LOCKED',
          message: 'This order can no longer be changed here. Message us if you need a different time.',
        });
      }
    });
    return this.getPublicOrder(accessToken);
  }

  /**
   * "Find my order": the reference ("BR-D8MXUT", "br d8mxut" or "D8MXUT") plus the phone number on
   * the order opens it. Phones match on their last digits, so "016-558 4792" finds
   * "+60165584792". A wrong reference and a wrong phone get the same answer.
   */
  async findOrder(reference: string, phone: string): Promise<{ accessToken: string }> {
    const notFound = new NotFoundException({
      code: 'ORDER_NOT_FOUND',
      message: 'We could not find an order with that reference and phone number.',
    });
    const code = reference.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^BR(?=[A-Z0-9]{6}$)/, '');
    const typed = phone.replace(/\D/g, '').replace(/^0+/, '');
    if (code.length !== 6 || typed.length < 8) throw notFound;
    const order = await this.prisma.shopOrder.findUnique({
      where: { reference: `BR-${code}` },
      select: { accessToken: true, customerPhone: true },
    });
    if (!order || !order.customerPhone.replace(/\D/g, '').endsWith(typed)) throw notFound;
    return { accessToken: order.accessToken };
  }

  /**
   * Save an order to the signed-in customer's account. The order's link is the proof of ownership
   * (the same key that pays for it and uploads receipts). An order already saved to another
   * account stays where it is.
   */
  async claim(accessToken: string, user: { id: string }): Promise<ShopOrderPage> {
    const order = await this.findByToken(accessToken);
    if (order.userId && order.userId !== user.id) {
      throw new ConflictException({
        code: 'ORDER_IN_OTHER_ACCOUNT',
        message: 'This order is already saved to another account.',
      });
    }
    if (!order.userId) {
      await this.prisma.shopOrder.updateMany({ where: { id: order.id, userId: null }, data: { userId: user.id } });
      await nameCustomerFromOrder(this.prisma, user.id, order.customerName);
    }
    return this.getPublicOrder(accessToken);
  }

  async assertCanAddReceipt(accessToken: string): Promise<void> {
    const order = await this.findByToken(accessToken);
    if (order.status === 'CANCELLED') {
      throw new ConflictException('This order was cancelled.');
    }
    if ((order.receipts?.length ?? 0) >= SHOP_MAX_RECEIPTS) {
      throw new ConflictException(
        `You can upload up to ${SHOP_MAX_RECEIPTS} receipts. Message us if you need to send more.`,
      );
    }
  }

  async addReceipt(
    accessToken: string,
    file: { url: string; originalName?: string },
  ): Promise<ShopOrderPage> {
    const order = await this.findByToken(accessToken);
    await this.prisma.shopReceipt.create({
      data: { orderId: order.id, fileUrl: file.url, fileName: file.originalName ?? null },
    });
    return this.getPublicOrder(accessToken);
  }

  // ─── Admin ──────────────────────────────────────────────────────────────────

  async listOrders(q: ShopOrderQueryDto): Promise<ShopOrderAdmin[]> {
    if (q.status === 'CONFIRMED') {
      // What to prepare: paid (deposit or full), not completed and not yet past, in cooking order.
      const confirmed = await this.prisma.shopOrder.findMany({
        where: {
          status: { in: ['DEPOSIT_PAID', 'PAID'] },
          completedAt: null,
          fulfilmentDate: { gte: toDateOnly(klToday()) },
        },
        include,
        orderBy: [{ fulfilmentDate: 'asc' }, { timeSlot: 'asc' }, { createdAt: 'asc' }],
        take: 500,
      });
      return confirmed.map(toShopOrderAdmin);
    }
    if (q.status === 'COMPLETED') {
      // Done: marked completed by the owner, or paid and its day has gone by. Latest day first.
      const done = await this.prisma.shopOrder.findMany({
        where: {
          status: { in: ['DEPOSIT_PAID', 'PAID'] },
          OR: [{ completedAt: { not: null } }, { fulfilmentDate: { lt: toDateOnly(klToday()) } }],
        },
        include,
        orderBy: [{ fulfilmentDate: 'desc' }, { timeSlot: 'asc' }, { createdAt: 'asc' }],
        take: 300,
      });
      return done.map(toShopOrderAdmin);
    }
    const status = q.status && q.status !== 'ALL' ? q.status : undefined;
    const orders = await this.prisma.shopOrder.findMany({
      where: status ? { status } : undefined,
      include,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return orders.map(toShopOrderAdmin);
  }

  async getAdminOrder(id: string): Promise<ShopOrderAdmin> {
    const order = await this.prisma.shopOrder.findUnique({ where: { id }, include });
    if (!order) throw new NotFoundException('Order not found.');
    return toShopOrderAdmin(order);
  }

  async markPayment(id: string, dto: MarkShopPaymentDto): Promise<ShopOrderAdmin> {
    const order = await this.prisma.shopOrder.findUnique({
      where: { id },
      include: { items: true, parent: { select: { reference: true } } },
    });
    if (!order) throw new NotFoundException('Order not found.');
    if (order.status === 'CANCELLED') {
      throw new ConflictException('This order was cancelled.');
    }
    const now = new Date();
    // An edit can leave the first payment larger than the new total: that order is paid, with the
    // difference to give back (amountReceived above total).
    const overpaid = dto.stage === 'DEPOSIT' && order.amountDue.gt(order.total);
    const data: Prisma.ShopOrderUpdateManyMutationInput =
      dto.stage === 'FULL' || overpaid
        ? {
            status: 'PAID',
            fullyPaidAt: now,
            depositPaidAt: order.depositPaidAt ?? now,
            amountReceived: overpaid ? order.amountDue : order.total,
          }
        : {
            status: 'DEPOSIT_PAID',
            depositPaidAt: order.depositPaidAt ?? now,
            amountReceived: order.amountDue,
          };
    const target = dto.stage === 'FULL' || overpaid ? 'PAID' : 'DEPOSIT_PAID';
    // Guarded on the status, so only the tap that changes it emails the customer (a double tap
    // sends one). Moving a fully paid order back to deposit is a correction: no email.
    const { count } = await this.prisma.shopOrder.updateMany({
      where: { id, status: { notIn: ['CANCELLED', target] } },
      data,
    });
    if (count === 1 && !(target === 'DEPOSIT_PAID' && order.status === 'PAID')) {
      void this.paymentSettings().then(({ pickupAddress }) =>
        this.email.shopPaymentConfirmed(
          { ...order, addOnTo: order.parent?.reference ?? null },
          overpaid ? 'FULL' : dto.stage,
          order.type === 'PICKUP' ? pickupAddress : null,
        ),
      );
    }
    return this.getAdminOrder(id);
  }

  /**
   * The owner edits an order: its items, its date and time, delivery or pickup, the contact.
   *
   * Money: what was received (`amountReceived`) never changes here. A line already on the order
   * keeps the price it was sold at; a new line takes today's menu price. When the total changes on
   * a paid order, the status follows the money: received covers the new total = paid (anything
   * above it is a refund to give by hand, cleared with `markRefunded`); received below it = part
   * paid, with the rest as the balance. An order the customer only says they paid keeps the amount
   * they said they sent. An add-on takes everything but its items from its original, and an
   * original's new date, time, address and contact are copied onto its add-ons.
   */
  async updateOrder(id: string, dto: UpdateShopOrderDto): Promise<ShopOrderAdmin> {
    const rules = await this.rules();
    const first = await this.prisma.shopOrder.findUnique({ where: { id } });
    if (!first) throw new NotFoundException('Order not found.');
    const date = dto.fulfilmentDate ?? fromDateOnly(first.fulfilmentDate);
    const slot = dto.timeSlot ?? first.timeSlot;
    const moving = date !== fromDateOnly(first.fulfilmentDate) || slot !== first.timeSlot;
    if (moving) {
      if (fromDateOnly(toDateOnly(date)) !== date || date < klToday()) {
        throw new BadRequestException({
          code: 'DATE_PAST',
          message: 'Pick a date from today on.',
        });
      }
      if (!dto.force) {
        const offered = await this.slotsForDate(date, rules);
        if (!offered || !offered.includes(slot)) {
          throw new ConflictException({
            code: 'SLOT_NOT_OFFERED',
            message: offered
              ? 'That time is outside the serving hours of that day.'
              : 'That day is closed on the schedule.',
          });
        }
      }
    }

    const sent = await this.prisma.$transaction(async (tx) => {
      // The slot lock first, then the order's row: the same order as a customer changing time.
      if (moving) await this.lockSlot(tx, date, slot);
      await tx.$queryRaw`SELECT id FROM "ShopOrder" WHERE id = ${id} FOR UPDATE`;
      const order = await tx.shopOrder.findUnique({
        where: { id },
        include: { items: true, parent: { select: { reference: true } } },
      });
      if (!order) throw new NotFoundException('Order not found.');
      if (order.status === 'CANCELLED') {
        throw new ConflictException({ code: 'ORDER_CANCELLED', message: 'This order was cancelled.' });
      }
      if (order.completedAt) {
        throw new ConflictException({
          code: 'ORDER_COMPLETED',
          message: 'This order is marked completed. Undo that first, then edit it.',
        });
      }
      const isAddOn = order.parentId != null;
      const data: Prisma.ShopOrderUncheckedUpdateInput = {};
      const shared: Prisma.ShopOrderUncheckedUpdateManyInput = {};
      const set = <K extends keyof typeof shared>(key: K, value: (typeof shared)[K], was: unknown) => {
        if (value === was || (value instanceof Date && was instanceof Date && +value === +was)) return;
        shared[key] = value;
      };

      if (isAddOn) {
        const other = Object.entries(dto).some(([k, v]) => k !== 'items' && k !== 'force' && v !== undefined);
        if (other) {
          throw new BadRequestException({
            code: 'ADDON_ITEMS_ONLY',
            message: 'An add-on follows its original order. Change the date, address or contact there.',
          });
        }
      } else {
        // Re-checked on the locked row: the order may have moved since the first read.
        if (date !== fromDateOnly(order.fulfilmentDate) || slot !== order.timeSlot) {
          if (!dto.force && (await this.slotFull(tx, date, slot, rules.slotCapacity, new Date(), id))) {
            throw new ConflictException({
              code: 'SLOT_FULL',
              message: 'That time is already full. Save again to book it anyway.',
            });
          }
          set('fulfilmentDate', toDateOnly(date), order.fulfilmentDate);
          set('timeSlot', slot, order.timeSlot);
        }
        const type = dto.type ?? order.type;
        set('type', type, order.type);
        if (type === 'DELIVERY') {
          const line1 = dto.addressLine1 ?? order.addressLine1;
          const city = dto.city ?? order.city;
          const state = dto.state ?? order.state;
          const postcode = dto.postcode ?? order.postcode;
          if (!line1 || !city || !state || !postcode) {
            throw new BadRequestException({
              code: 'ADDRESS_REQUIRED',
              message: 'A delivery needs the address, city, state and postcode.',
            });
          }
          set('addressLine1', line1, order.addressLine1);
          set('addressLine2', dto.addressLine2 !== undefined ? dto.addressLine2 || null : order.addressLine2, order.addressLine2);
          set('city', city, order.city);
          set('state', state, order.state);
          set('postcode', postcode, order.postcode);
        } else {
          set('addressLine1', null, order.addressLine1);
          set('addressLine2', null, order.addressLine2);
          set('city', null, order.city);
          set('state', null, order.state);
          set('postcode', null, order.postcode);
        }
        if (dto.deliveryNotes !== undefined) set('deliveryNotes', dto.deliveryNotes || null, order.deliveryNotes);
        if (dto.customerName !== undefined) set('customerName', dto.customerName, order.customerName);
        if (dto.customerPhone !== undefined) set('customerPhone', normalisePhone(dto.customerPhone), order.customerPhone);
        if (dto.customerEmail !== undefined) set('customerEmail', dto.customerEmail, order.customerEmail);
      }

      // Items: lines already on the order keep the price, name and contents they were sold with.
      let itemRows: Prisma.ShopOrderItemCreateManyOrderInput[] | null = null;
      if (dto.items) {
        const quantities = new Map<string, number>();
        for (const i of dto.items) quantities.set(i.packageKey, (quantities.get(i.packageKey) ?? 0) + i.quantity);
        if ([...quantities.values()].some((q) => q > 50)) {
          throw new BadRequestException('At most 50 of one item.');
        }
        const kept = new Map(order.items.map((i) => [i.packageKey, i]));
        const fresh = [...quantities.keys()].filter((k) => !kept.has(k));
        const found = fresh.length
          ? await tx.shopPackage.findMany({ where: { id: { in: fresh } } })
          : [];
        if (found.length !== fresh.length) {
          throw new BadRequestException({
            code: 'PACKAGE_UNAVAILABLE',
            message: 'One of the items is no longer on the menu. Close this and open it again.',
          });
        }
        const byId = new Map(found.map((p) => [p.id, p]));
        const same =
          quantities.size === order.items.length &&
          order.items.every((i) => quantities.get(i.packageKey) === i.quantity);
        if (!same) {
          itemRows = [...quantities.entries()].map(([key, quantity]) => {
            const old = kept.get(key);
            if (old) {
              return {
                packageKey: key,
                packageName: old.packageName,
                caterer: old.caterer,
                includes: old.includes,
                description: old.description,
                unitPrice: old.unitPrice,
                quantity,
              };
            }
            const pkg = byId.get(key)!;
            return {
              packageKey: key,
              packageName: pkg.name,
              caterer: pkg.caterer,
              includes: pkg.includes,
              description: pkg.description,
              unitPrice: pkg.price,
              quantity,
            };
          });
        }
      }

      if (itemRows) {
        const total = itemRows.reduce(
          (sum, r) => sum.add(new Prisma.Decimal(r.unitPrice as Prisma.Decimal).mul(r.quantity)),
          new Prisma.Decimal(0),
        );
        data.subtotal = total;
        data.total = total;
        if (!total.equals(order.total)) {
          const received = order.amountReceived;
          if (order.status === 'AWAITING_PAYMENT') {
            // Once the customer tapped "Payment made" the amount is what they say they sent.
            if (!order.customerPaidAt) data.amountDue = dueFor(total, order.paymentChoice);
          } else if (received.gte(total)) {
            data.status = 'PAID';
            data.fullyPaidAt = order.fullyPaidAt ?? new Date();
          } else {
            data.status = 'DEPOSIT_PAID';
            data.amountDue = received;
            data.fullyPaidAt = null;
          }
        }
      }

      if (!itemRows && Object.keys(shared).length === 0) return null;
      if (itemRows) {
        await tx.shopOrderItem.deleteMany({ where: { orderId: id } });
        await tx.shopOrderItem.createMany({ data: itemRows.map((r) => ({ ...r, orderId: id })) });
      }
      const after = await tx.shopOrder.update({
        where: { id },
        data: { ...data, ...shared },
        include: { items: true },
      });
      // Add-ons share the original's day, time, address and contact.
      if (!isAddOn && Object.keys(shared).length > 0) {
        await tx.shopOrder.updateMany({ where: { parentId: id }, data: shared });
      }
      return { before: order, after: { ...after, addOnTo: order.parent?.reference ?? null } };
    });

    // Only an order the customer knows as theirs (claimed or paid) is emailed about the change.
    if (sent && paidOrClaimed(sent.after)) {
      void this.paymentSettings().then(({ pickupAddress }) =>
        this.email.shopOrderUpdated(
          sent.before,
          sent.after,
          sent.after.type === 'PICKUP' ? pickupAddress : null,
        ),
      );
    }
    return this.getAdminOrder(id);
  }

  /** The owner gave back what an edit left over: the order is square again. */
  async markRefunded(id: string): Promise<ShopOrderAdmin> {
    const order = await this.prisma.shopOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Order not found.');
    if (order.status !== 'PAID' || !order.amountReceived.gt(order.total)) {
      throw new ConflictException({ code: 'NO_REFUND_DUE', message: 'This order has no refund to give.' });
    }
    await this.prisma.shopOrder.updateMany({
      where: { id, status: 'PAID', total: order.total, amountReceived: order.amountReceived },
      data: { amountReceived: order.total },
    });
    return this.getAdminOrder(id);
  }

  /** Every time of one day for the order editor, with how many orders already use each. */
  async adminSlots(date: string): Promise<ShopAdminSlots> {
    const rules = await this.rules();
    if (fromDateOnly(toDateOnly(date)) !== date) throw new BadRequestException('Invalid date.');
    const offered = await this.slotsForDate(date, rules);
    const used = await this.prisma.shopOrder.groupBy({
      by: ['timeSlot'],
      where: { fulfilmentDate: toDateOnly(date), ...usesSlot(new Date()) },
      _count: { _all: true },
    });
    const count = new Map(used.map((u) => [u.timeSlot, u._count._all]));
    return {
      date,
      closed: offered == null,
      capacity: rules.slotCapacity,
      slots: (offered ?? slotsBetween(rules.serveStart, rules.serveEnd, rules.slotMinutes)).map((slot) => ({
        slot,
        used: count.get(slot) ?? 0,
      })),
    };
  }

  /**
   * Mark a paid order completed (picked up or delivered), or move it back to Confirmed. Its
   * paid add-ons follow it, since they are handed over together. A balance still owed stays on
   * the card, so the owner can still see it under Completed.
   */
  async setCompleted(id: string, done: boolean): Promise<ShopOrderAdmin> {
    const order = await this.prisma.shopOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Order not found.');
    if (order.status !== 'DEPOSIT_PAID' && order.status !== 'PAID') {
      throw new ConflictException({
        code: 'NOT_CONFIRMED',
        message: 'Only a confirmed (paid) order can be marked completed.',
      });
    }
    const completedAt = done ? new Date() : null;
    await this.prisma.shopOrder.updateMany({
      where: {
        OR: [{ id }, { parentId: id }],
        status: { in: ['DEPOSIT_PAID', 'PAID'] },
        ...(done ? { completedAt: null } : {}),
      },
      data: { completedAt },
    });
    return this.getAdminOrder(id);
  }

  async cancel(id: string, dto: CancelShopOrderDto): Promise<ShopOrderAdmin> {
    const order = await this.prisma.shopOrder.findUnique({
      where: { id },
      include: { items: true, parent: { select: { reference: true } } },
    });
    if (!order) throw new NotFoundException('Order not found.');
    // Only the tap that cancels it emails the customer; cancelling again changes nothing.
    const { count } = await this.prisma.shopOrder.updateMany({
      where: { id, status: { not: 'CANCELLED' } },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        adminNotes: dto.reason?.trim() || order.adminNotes,
      },
    });
    if (count === 1) {
      void this.email.shopOrderCancelled({ ...order, addOnTo: order.parent?.reference ?? null });
    }
    // Its add-ons go with it: they share its date and time. Run on every cancel (not only the
    // first), so a cascade cut short, or an add-on made in the meantime, is finished next time.
    // Only add-ons the customer claimed or paid for are emailed; an unpaid one was never theirs.
    const addOns = await this.prisma.shopOrder.findMany({
      where: { parentId: id, status: { not: 'CANCELLED' } },
      include: { items: true },
    });
    for (const a of addOns) {
      const done = await this.prisma.shopOrder.updateMany({
        where: { id: a.id, status: { not: 'CANCELLED' } },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      if (done.count === 1 && (a.customerPaidAt || a.status !== 'AWAITING_PAYMENT')) {
        void this.email.shopOrderCancelled({ ...a, addOnTo: order.reference });
      }
    }
    return this.getAdminOrder(id);
  }

  // ─── Admin: schedule (availability rules and per-day overrides) ───────────────

  /** The live rules plus every owner-set day from today on, for the schedule screen. */
  async schedule(): Promise<ShopSchedule> {
    const rules = await this.rules();
    const { minDate, maxDate } = this.window(rules);
    const rows = await this.prisma.shopDay.findMany({
      where: { date: { gte: toDateOnly(klToday()) } },
      orderBy: { date: 'asc' },
      take: 400,
    });
    return {
      earliestDate: rules.earliestDate,
      ordersOpenDate: rules.ordersOpenDate,
      minNoticeDays: rules.minNoticeDays,
      windowDays: rules.windowDays,
      defaultHours: { start: rules.serveStart, end: rules.serveEnd },
      slotMinutes: rules.slotMinutes,
      slotCapacity: rules.slotCapacity,
      minDate,
      maxDate,
      // Skip rows that carry no override (an open day at default hours), e.g. left by reopening
      // a day or clearing a range's hours — they say nothing to the owner.
      days: rows
        .filter((r) => r.closed || r.serveStart != null || r.serveEnd != null)
        .map(toScheduleDay),
    };
  }

  /**
   * One day's override: close it, or set its serving hours. A field left out stays as it is;
   * null on a serving time goes back to the default. Clearing closed + both times removes the row.
   */
  async setDay(dateParam: string, dto: SetShopDayDto): Promise<ShopScheduleDay> {
    const date = toDateOnly(dateParam);
    const [rules, current] = await Promise.all([
      this.rules(),
      this.prisma.shopDay.findUnique({ where: { date } }),
    ]);
    const closed = dto.closed !== undefined ? dto.closed : (current?.closed ?? false);
    const serveStart =
      dto.serveStart !== undefined ? dto.serveStart : (current?.serveStart ?? null);
    const serveEnd = dto.serveEnd !== undefined ? dto.serveEnd : (current?.serveEnd ?? null);
    this.assertServesSomething(serveStart, serveEnd, rules);
    const note =
      dto.note !== undefined ? dto.note?.trim() || null : (current?.note ?? null);

    // An all-default, open day carries no information: drop the row.
    if (!closed && !serveStart && !serveEnd && !note) {
      await this.prisma.shopDay.deleteMany({ where: { date } });
      return { date: dateParam, closed: false, note: null, serveStart: null, serveEnd: null };
    }
    const data = { closed, serveStart, serveEnd, note };
    const row = await this.prisma.shopDay.upsert({
      where: { date },
      create: { date, ...data },
      update: data,
    });
    return toScheduleDay(row);
  }

  /** Close every date from..to inclusive (a break, a day off). */
  async closeRange(dto: ShopDateRangeDto): Promise<{ closed: number }> {
    if (dto.from < klToday()) {
      throw new BadRequestException('You cannot close dates in the past.');
    }
    const dates = this.datesBetween(dto.from, dto.to);
    const note = dto.reason?.trim() || null;
    await this.prisma.$transaction(
      dates.map((d) =>
        this.prisma.shopDay.upsert({
          where: { date: toDateOnly(d) },
          create: { date: toDateOnly(d), closed: true, note },
          update: { closed: true, note },
        }),
      ),
    );
    return { closed: dates.length };
  }

  /** Open every date from..to again (lifts a closure; keeps any custom hours). */
  async openRange(dto: ShopDateRangeDto): Promise<{ opened: number }> {
    this.datesBetween(dto.from, dto.to);
    const res = await this.prisma.shopDay.updateMany({
      where: {
        date: { gte: toDateOnly(dto.from), lte: toDateOnly(dto.to) },
        closed: true,
      },
      data: { closed: false, note: null },
    });
    return { opened: res.count };
  }

  /** Serving hours for every date in a range; null start and end go back to the default hours. */
  async setRangeHours(dto: ShopRangeHoursDto): Promise<{ updated: number }> {
    const dates = this.datesBetween(dto.from, dto.to);
    const rules = await this.rules();
    const start = dto.start ?? null;
    const end = dto.end ?? null;
    this.assertServesSomething(start, end, rules);
    await this.prisma.$transaction(
      dates.map((d) =>
        this.prisma.shopDay.upsert({
          where: { date: toDateOnly(d) },
          create: { date: toDateOnly(d), serveStart: start, serveEnd: end },
          update: { serveStart: start, serveEnd: end },
        }),
      ),
    );
    return { updated: dates.length };
  }

  /**
   * A serving window must leave at least one slot. Start-only is allowed (end falls back
   * to the default); the resolved window is what has to hold.
   */
  private assertServesSomething(
    start: string | null,
    end: string | null,
    rules: ShopRules,
  ): void {
    if (start == null && end == null) return;
    const resolved = slotsBetween(start ?? rules.serveStart, end ?? rules.serveEnd, rules.slotMinutes);
    if (resolved.length === 0) {
      throw new BadRequestException({
        code: 'INVALID_HOURS',
        message: 'Serving must end late enough to fit at least one time slot.',
      });
    }
  }

  // ─── Customer account ───────────────────────────────────────────────────────

  /**
   * A signed-in customer's orders and the details to prefill their next checkout. Only orders
   * placed while signed in count. A guest order is never matched by its email: that email is
   * typed by the customer and unchecked, so a typo would hand a stranger the order's link, and
   * with it the name, phone and address on it.
   */
  async mine(user: { id: string; email: string }): Promise<ShopMe> {
    const email = user.email.trim().toLowerCase();
    const [rows, lastOwn, lastDelivery] = await Promise.all([
      this.prisma.shopOrder.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { items: true, _count: { select: { receipts: true } } },
      }),
      this.prisma.shopOrder.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.shopOrder.findFirst({
        where: { userId: user.id, type: 'DELIVERY' },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return {
      email,
      details: lastOwn
        ? {
            name: lastOwn.customerName,
            phone: lastOwn.customerPhone,
            address: lastDelivery
              ? {
                  line1: lastDelivery.addressLine1 ?? '',
                  line2: lastDelivery.addressLine2 ?? '',
                  city: lastDelivery.city ?? '',
                  state: lastDelivery.state ?? '',
                  postcode: lastDelivery.postcode ?? '',
                }
              : null,
          }
        : null,
      orders: rows.map((o) => ({
        reference: o.reference,
        accessToken: o.accessToken,
        status: o.status,
        type: o.type,
        fulfilmentDate: fromDateOnly(o.fulfilmentDate),
        timeSlot: o.timeSlot,
        total: o.total.toFixed(2),
        summary: o.items.map((i) => `${i.quantity} × ${i.packageName}`).join(', '),
        receiptUploaded: o._count.receipts > 0 || o.customerPaidAt != null,
        createdAt: o.createdAt.toISOString(),
      })),
    };
  }

  // ─── Packages (the /order menu) ─────────────────────────────────────────────

  /** Every package, hidden ones included, in menu order. */
  async listPackages(): Promise<ShopPackageAdmin[]> {
    const rows = await this.prisma.shopPackage.findMany({
      orderBy: PACKAGE_ORDER,
      take: SHOP_PACKAGES_MAX,
    });
    return rows.map(toPackageAdmin);
  }

  async createPackage(dto: CreateShopPackageDto): Promise<ShopPackageAdmin> {
    const price = packagePrice(dto.price);
    const [count, last] = await Promise.all([
      this.prisma.shopPackage.count(),
      this.prisma.shopPackage.findFirst({ orderBy: { sortOrder: 'desc' } }),
    ]);
    if (count >= SHOP_PACKAGES_MAX) {
      throw new BadRequestException({
        code: 'TOO_MANY_PACKAGES',
        message: `You can keep up to ${SHOP_PACKAGES_MAX} packages. Delete one you no longer sell first.`,
      });
    }
    const row = await this.prisma.shopPackage.create({
      data: {
        name: dto.name,
        tagline: dto.tagline ?? '',
        description: dto.description ?? '',
        includes: dto.includes ?? [],
        images: dto.images ?? [],
        price,
        active: dto.active ?? true,
        kind: dto.kind ?? 'PACKAGE',
        caterer: dto.caterer ?? (await this.houseKitchen()),
        sortOrder: (last?.sortOrder ?? -1) + 1,
      },
    });
    return toPackageAdmin(row);
  }

  async updatePackage(id: string, dto: UpdateShopPackageDto): Promise<ShopPackageAdmin> {
    const data: Prisma.ShopPackageUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.tagline !== undefined) data.tagline = dto.tagline;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.includes !== undefined) data.includes = dto.includes;
    if (dto.images !== undefined) data.images = dto.images;
    if (dto.price !== undefined) data.price = packagePrice(dto.price);
    if (dto.active !== undefined) data.active = dto.active;
    if (dto.kind !== undefined) data.kind = dto.kind;
    if (dto.caterer !== undefined) data.caterer = dto.caterer;
    try {
      return toPackageAdmin(await this.prisma.shopPackage.update({ where: { id }, data }));
    } catch (err) {
      if (isNotFound(err)) throw new NotFoundException('Package not found.');
      throw err;
    }
  }

  /** Past orders keep their own copy of the name and price, so they are not touched. */
  async deletePackage(id: string): Promise<{ deleted: true }> {
    try {
      await this.prisma.shopPackage.delete({ where: { id } });
    } catch (err) {
      if (isNotFound(err)) throw new NotFoundException('Package not found.');
      throw err;
    }
    return { deleted: true };
  }

  /** Move the picked items to another kitchen. Ids that no longer exist are skipped. */
  async movePackages(dto: MoveShopPackagesDto): Promise<ShopPackageAdmin[]> {
    await this.prisma.shopPackage.updateMany({
      where: { id: { in: dto.ids } },
      data: { caterer: dto.caterer },
    });
    return this.listPackages();
  }

  /** Delete the picked items. Past orders keep their own copy of each one. */
  async deletePackages(dto: ShopPackageIdsDto): Promise<ShopPackageAdmin[]> {
    await this.prisma.shopPackage.deleteMany({ where: { id: { in: dto.ids } } });
    return this.listPackages();
  }

  /** Set the menu order from a list of ids. Ids that no longer exist are skipped. */
  async reorderPackages(dto: ReorderShopPackagesDto): Promise<ShopPackageAdmin[]> {
    await this.prisma.$transaction(
      dto.ids.map((id, i) =>
        this.prisma.shopPackage.updateMany({ where: { id }, data: { sortOrder: i } }),
      ),
    );
    return this.listPackages();
  }

  /**
   * Rename a kitchen on every menu item that names it (a partner renamed to another partner's name
   * merges the two). Renaming our own kitchen also saves its new name in settings, so it still
   * leads the menu. Past orders keep the name they were placed with.
   */
  async renameKitchen(dto: RenameShopKitchenDto): Promise<ShopPackageAdmin[]> {
    const house = await this.houseKitchen();
    if (dto.from === house) {
      if (dto.to === house) return this.listPackages();
      const taken = await this.prisma.shopPackage.count({ where: { caterer: dto.to } });
      if (taken > 0) {
        throw new BadRequestException(`${dto.to} is already another kitchen on the menu. Pick another name.`);
      }
      const [, saved] = await this.prisma.$transaction([
        this.prisma.shopPackage.updateMany({ where: { caterer: house }, data: { caterer: dto.to } }),
        this.prisma.systemSettings.updateMany({ data: { shopHouseKitchen: dto.to } }),
      ]);
      if (saved.count === 0) await this.prisma.systemSettings.create({ data: { shopHouseKitchen: dto.to } });
      return this.listPackages();
    }
    if (dto.to === house) {
      throw new BadRequestException(`${house} is our own kitchen. Pick another name.`);
    }
    const { count } = await this.prisma.shopPackage.updateMany({
      where: { caterer: dto.from },
      data: { caterer: dto.to },
    });
    if (count === 0) throw new NotFoundException('No menu item uses that kitchen any more.');
    return this.listPackages();
  }

  /** Every date from..to inclusive, at most 366 days. */
  private datesBetween(from: string, to: string): string[] {
    toDateOnly(from);
    toDateOnly(to);
    if (from > to) {
      throw new BadRequestException('The end date must be on or after the start date.');
    }
    if (to > addDays(from, 365)) {
      throw new BadRequestException('Pick a range of one year or less.');
    }
    const out: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
    return out;
  }
}

/** Menu order: the owner's order, then oldest first for ties. */
const PACKAGE_ORDER: Prisma.ShopPackageOrderByWithRelationInput[] = [
  { sortOrder: 'asc' },
  { createdAt: 'asc' },
];

const isNotFound = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';

/** A validated price string -> Decimal. Must be above zero. */
function packagePrice(raw: string): Prisma.Decimal {
  const price = new Prisma.Decimal(raw);
  if (price.lte(0)) {
    throw new BadRequestException({
      code: 'INVALID_PRICE',
      message: 'The price must be more than RM 0.',
    });
  }
  return price;
}

function toPackageAdmin(row: {
  id: string;
  name: string;
  tagline: string;
  description: string;
  includes: string[];
  images: string[];
  price: Prisma.Decimal;
  active: boolean;
  sortOrder: number;
  kind: ShopPackageAdmin['kind'];
  caterer: string;
  updatedAt: Date;
}): ShopPackageAdmin {
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    includes: row.includes,
    images: row.images,
    price: row.price.toFixed(2),
    active: row.active,
    sortOrder: row.sortOrder,
    kind: row.kind,
    caterer: row.caterer,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** A ShopDay row -> the admin schedule view. */
function toScheduleDay(row: {
  date: Date;
  closed: boolean;
  note: string | null;
  serveStart: string | null;
  serveEnd: string | null;
}): ShopScheduleDay {
  return {
    date: fromDateOnly(row.date),
    closed: row.closed,
    note: row.note,
    serveStart: row.serveStart,
    serveEnd: row.serveEnd,
  };
}
