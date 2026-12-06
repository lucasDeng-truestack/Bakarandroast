import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async getSettings() {
    let settings = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
    });
    if (!settings) {
      settings = await this.prisma.systemSettings.create({
        data: { maxOrdersPerDay: 15, orderingEnabled: true },
      });
    }
    return settings;
  }

  /** Safe for unauthenticated GET /settings (no admin-only fields). */
  async getPublicSettings() {
    const s = await this.getSettings();
    return {
      id: s.id,
      maxOrdersPerDay: s.maxOrdersPerDay,
      orderingEnabled: s.orderingEnabled,
      minimumDeliveryAmount:
        s.minimumDeliveryAmount != null ? Number(s.minimumDeliveryAmount) : null,
      companyName: s.companyName,
      companyLogoUrl: s.companyLogoUrl,
      paymentQrUrl: s.paymentQrUrl,
      // ─── Outlet / fees / tax (storefront fulfillment header + checkout) ───
      outletName: s.outletName,
      outletAddress: s.outletAddress,
      outletHours: s.outletHours,
      prepTimeMinutes: s.prepTimeMinutes,
      deliveryFee: s.deliveryFee != null ? Number(s.deliveryFee) : null,
      processingFee: s.processingFee != null ? Number(s.processingFee) : null,
      taxRatePercent: Number(s.taxRatePercent),
      deliveryRadiusNote: s.deliveryRadiusNote,
      // Bakar & Roast booking rules, printed in customer copy. The notify email stays private.
      cateringMinNoticeDays: s.cateringMinNoticeDays,
      cateringBookingWindowMonths: s.cateringBookingWindowMonths,
      cateringHoldExpiryDays: s.cateringHoldExpiryDays,
      cateringCancelCutoffDays: s.cateringCancelCutoffDays,
      cateringDailySets: s.cateringDailySets,
      // Payment details shown to customers on their booking page.
      cateringBankName: s.cateringBankName,
      cateringBankAccountName: s.cateringBankAccountName,
      cateringBankAccountNumber: s.cateringBankAccountNumber,
      cateringPaymentQrUrl: s.cateringPaymentQrUrl,
      cateringDeliveryStart: s.cateringDeliveryStart,
      cateringDeliveryEnd: s.cateringDeliveryEnd,
      updatedAt: s.updatedAt,
    };
  }

  async updateMaxOrders(maxOrdersPerDay: number) {
    let settings = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
    });
    if (!settings) {
      settings = await this.prisma.systemSettings.create({
        data: { maxOrdersPerDay, orderingEnabled: true },
      });
    } else {
      settings = await this.prisma.systemSettings.update({
        where: { id: settings.id },
        data: { maxOrdersPerDay },
      });
    }
    return settings;
  }

  async toggleOrdering(orderingEnabled: boolean) {
    let settings = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
    });
    if (!settings) {
      settings = await this.prisma.systemSettings.create({
        data: { maxOrdersPerDay: 15, orderingEnabled },
      });
    } else {
      settings = await this.prisma.systemSettings.update({
        where: { id: settings.id },
        data: { orderingEnabled },
      });
    }
    return settings;
  }

  async updateMinimumDelivery(minimumDeliveryAmount: number | null) {
    let settings = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
    });
    if (!settings) {
      settings = await this.prisma.systemSettings.create({
        data: {
          maxOrdersPerDay: 15,
          orderingEnabled: true,
          minimumDeliveryAmount,
        },
      });
    } else {
      settings = await this.prisma.systemSettings.update({
        where: { id: settings.id },
        data: { minimumDeliveryAmount },
      });
    }
    return settings;
  }

  /** Single-outlet config (name/address/hours, prep ETA, fees, tax, radius note). */
  async updateOutlet(dto: {
    outletName?: string;
    outletAddress?: string;
    outletHours?: Record<string, unknown> | null;
    prepTimeMinutes?: number | null;
    deliveryFee?: number | null;
    processingFee?: number | null;
    taxRatePercent?: number;
    deliveryRadiusNote?: string;
  }) {
    const data: Prisma.SystemSettingsUpdateInput = {};
    const trimOrNull = (v?: string) => {
      if (v === undefined) return undefined;
      const t = v.trim();
      return t === '' ? null : t;
    };

    if (dto.outletName !== undefined) data.outletName = trimOrNull(dto.outletName);
    if (dto.outletAddress !== undefined)
      data.outletAddress = trimOrNull(dto.outletAddress);
    if (dto.outletHours !== undefined)
      data.outletHours =
        (dto.outletHours as Prisma.InputJsonValue) ?? Prisma.JsonNull;
    if (dto.prepTimeMinutes !== undefined)
      data.prepTimeMinutes = dto.prepTimeMinutes;
    if (dto.deliveryFee !== undefined) data.deliveryFee = dto.deliveryFee;
    if (dto.processingFee !== undefined) data.processingFee = dto.processingFee;
    if (dto.taxRatePercent !== undefined)
      data.taxRatePercent = dto.taxRatePercent;
    if (dto.deliveryRadiusNote !== undefined)
      data.deliveryRadiusNote = trimOrNull(dto.deliveryRadiusNote);

    const existing = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
    });
    const id =
      existing?.id ??
      (
        await this.prisma.systemSettings.create({
          data: { maxOrdersPerDay: 15, orderingEnabled: true },
        })
      ).id;
    return this.prisma.systemSettings.update({ where: { id }, data });
  }

  /** Catering booking rules. Empty cateringNotifyEmail clears it to null. */
  async updateCatering(dto: {
    cateringMinNoticeDays?: number;
    cateringBookingWindowMonths?: number;
    cateringHoldExpiryDays?: number;
    cateringCancelCutoffDays?: number;
    cateringNotifyEmail?: string | null;
    cateringDailySets?: number;
    cateringDailyLimitOn?: boolean;
    cateringBankName?: string | null;
    cateringBankAccountName?: string | null;
    cateringBankAccountNumber?: string | null;
    cateringPaymentQrUrl?: string | null;
    cateringDeliveryStart?: string;
    cateringDeliveryEnd?: string;
  }) {
    // Valid as both create and update input, so the no-row path stays simple.
    const data: Prisma.SystemSettingsUpdateInput &
      Prisma.SystemSettingsCreateInput = {};
    if (dto.cateringMinNoticeDays != null)
      data.cateringMinNoticeDays = dto.cateringMinNoticeDays;
    if (dto.cateringBookingWindowMonths != null)
      data.cateringBookingWindowMonths = dto.cateringBookingWindowMonths;
    if (dto.cateringHoldExpiryDays != null)
      data.cateringHoldExpiryDays = dto.cateringHoldExpiryDays;
    if (dto.cateringCancelCutoffDays != null)
      data.cateringCancelCutoffDays = dto.cateringCancelCutoffDays;
    if (dto.cateringNotifyEmail !== undefined) {
      const v = (dto.cateringNotifyEmail ?? '').trim().toLowerCase();
      data.cateringNotifyEmail = v === '' ? null : v;
    }
    if (dto.cateringDailySets != null)
      data.cateringDailySets = dto.cateringDailySets;
    if (dto.cateringDailyLimitOn != null)
      data.cateringDailyLimitOn = dto.cateringDailyLimitOn;
    // Payment details: empty string clears to null.
    const text = (v: string | null | undefined) => {
      const t = (v ?? '').trim();
      return t === '' ? null : t;
    };
    if (dto.cateringBankName !== undefined)
      data.cateringBankName = text(dto.cateringBankName);
    if (dto.cateringBankAccountName !== undefined)
      data.cateringBankAccountName = text(dto.cateringBankAccountName);
    if (dto.cateringBankAccountNumber !== undefined)
      data.cateringBankAccountNumber = text(dto.cateringBankAccountNumber);
    if (dto.cateringPaymentQrUrl !== undefined)
      data.cateringPaymentQrUrl = text(dto.cateringPaymentQrUrl);
    if (dto.cateringDeliveryStart != null || dto.cateringDeliveryEnd != null) {
      const current = await this.prisma.systemSettings.findFirst({ orderBy: { id: 'asc' } });
      const start = dto.cateringDeliveryStart ?? current?.cateringDeliveryStart ?? '10:00';
      const end = dto.cateringDeliveryEnd ?? current?.cateringDeliveryEnd ?? '21:00';
      if (start >= end) {
        throw new BadRequestException({
          code: 'INVALID_RULES',
          message: 'Deliveries must end after they start.',
        });
      }
      data.cateringDeliveryStart = start;
      data.cateringDeliveryEnd = end;
    }
    if (Object.keys(data).length === 0) return this.getSettings();

    const settings = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
    });
    // Merged with the stored row (schema defaults 7 / 6 when none) so a partial
    // update cannot leave minDate after maxDate.
    const notice =
      dto.cateringMinNoticeDays ?? settings?.cateringMinNoticeDays ?? 7;
    const windowMonths =
      dto.cateringBookingWindowMonths ??
      settings?.cateringBookingWindowMonths ??
      6;
    if (notice >= windowMonths * 28) {
      throw new BadRequestException({
        code: 'INVALID_RULES',
        message: 'Minimum notice must be shorter than the booking window.',
      });
    }
    if (!settings) {
      return this.prisma.systemSettings.create({
        data: { maxOrdersPerDay: 15, orderingEnabled: true, ...data },
      });
    }
    return this.prisma.systemSettings.update({
      where: { id: settings.id },
      data,
    });
  }

  /**
   * Bakar & Roast shop (/order) availability rules. Empty shopOrdersOpenDate clears it (open now).
   * Validated as a whole so a partial update cannot leave the window empty or hours inverted.
   */
  async updateShop(dto: {
    shopEarliestDate?: string;
    shopOrdersOpenDate?: string;
    shopMinNoticeDays?: number;
    shopWindowDays?: number;
    shopServeStart?: string;
    shopServeEnd?: string;
    shopSlotMinutes?: number;
    shopSlotCapacity?: number;
    shopWhatsappNumber?: string;
    shopBankName?: string;
    shopBankAccountName?: string;
    shopBankAccountNumber?: string;
    shopPaymentQrUrl?: string;
    shopPickupAddress?: string;
    shopTerms?: string;
    shopBusinessName?: string;
    shopBusinessRegNo?: string;
    shopBusinessAddress?: string;
    shopPrivacyNotice?: string;
    shopNotifyEmail?: string;
  }) {
    const data: Prisma.SystemSettingsUpdateInput &
      Prisma.SystemSettingsCreateInput = {};
    // Contact and payment details. An empty string clears the field.
    const text = (v: string) => v.trim() || null;
    if (dto.shopWhatsappNumber != null) {
      data.shopWhatsappNumber = whatsappDigits(dto.shopWhatsappNumber);
    }
    if (dto.shopBankName != null) data.cateringBankName = text(dto.shopBankName);
    if (dto.shopBankAccountName != null) data.cateringBankAccountName = text(dto.shopBankAccountName);
    if (dto.shopBankAccountNumber != null) data.cateringBankAccountNumber = text(dto.shopBankAccountNumber);
    if (dto.shopPaymentQrUrl != null) data.cateringPaymentQrUrl = text(dto.shopPaymentQrUrl);
    if (dto.shopPickupAddress != null) data.shopPickupAddress = text(dto.shopPickupAddress);
    if (dto.shopBusinessName != null) data.shopBusinessName = text(dto.shopBusinessName);
    if (dto.shopBusinessRegNo != null) data.shopBusinessRegNo = text(dto.shopBusinessRegNo);
    if (dto.shopBusinessAddress != null) data.shopBusinessAddress = text(dto.shopBusinessAddress);
    if (dto.shopPrivacyNotice != null) {
      data.shopPrivacyNotice = text(dto.shopPrivacyNotice.replace(/\r\n/g, '\n'));
    }
    if (dto.shopTerms != null) data.shopTerms = text(dto.shopTerms.replace(/\r\n/g, '\n'));
    // Shared with the (retired) catering alerts: one inbox for owner emails.
    if (dto.shopNotifyEmail != null) data.cateringNotifyEmail = text(dto.shopNotifyEmail)?.toLowerCase() ?? null;
    if (dto.shopEarliestDate != null) data.shopEarliestDate = dto.shopEarliestDate;
    if (dto.shopOrdersOpenDate !== undefined) {
      const v = (dto.shopOrdersOpenDate ?? '').trim();
      data.shopOrdersOpenDate = v === '' ? null : v;
    }
    if (dto.shopMinNoticeDays != null) data.shopMinNoticeDays = dto.shopMinNoticeDays;
    if (dto.shopWindowDays != null) data.shopWindowDays = dto.shopWindowDays;
    if (dto.shopServeStart != null) data.shopServeStart = dto.shopServeStart;
    if (dto.shopServeEnd != null) data.shopServeEnd = dto.shopServeEnd;
    if (dto.shopSlotMinutes != null) data.shopSlotMinutes = dto.shopSlotMinutes;
    if (dto.shopSlotCapacity != null) data.shopSlotCapacity = dto.shopSlotCapacity;
    if (Object.keys(data).length === 0) return this.getSettings();

    const settings = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
    });
    // "Last updated" on the privacy page moves only when the wording really changed (the admin
    // form sends every field on each save).
    if (data.shopPrivacyNotice !== undefined && data.shopPrivacyNotice !== (settings?.shopPrivacyNotice ?? null)) {
      data.shopPrivacyUpdatedAt = new Date();
    }
    // Merge with the stored row (schema defaults when none) so a partial update stays coherent.
    const notice = dto.shopMinNoticeDays ?? settings?.shopMinNoticeDays ?? 2;
    const windowDays = dto.shopWindowDays ?? settings?.shopWindowDays ?? 60;
    if (notice >= windowDays) {
      throw new BadRequestException({
        code: 'INVALID_RULES',
        message: 'The notice buffer must be shorter than the ordering window.',
      });
    }
    const start = dto.shopServeStart ?? settings?.shopServeStart ?? '12:00';
    const end = dto.shopServeEnd ?? settings?.shopServeEnd ?? '20:00';
    if (start >= end) {
      throw new BadRequestException({
        code: 'INVALID_RULES',
        message: 'Serving must end after it starts.',
      });
    }
    const mins = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10);
    const slot = dto.shopSlotMinutes ?? settings?.shopSlotMinutes ?? 60;
    if (mins(end) - mins(start) < slot) {
      throw new BadRequestException({
        code: 'INVALID_RULES',
        message: 'The serving hours are shorter than one time slot.',
      });
    }
    if (!settings) {
      return this.prisma.systemSettings.create({
        data: { maxOrdersPerDay: 15, orderingEnabled: true, ...data },
      });
    }
    return this.prisma.systemSettings.update({
      where: { id: settings.id },
      data,
    });
  }

  async updateBranding(dto: {
    companyName?: string;
    companyLogoUrl?: string;
    paymentQrUrl?: string;
  }) {
    if (
      dto.companyName === undefined &&
      dto.companyLogoUrl === undefined &&
      dto.paymentQrUrl === undefined
    ) {
      return this.getSettings();
    }
    const data: Prisma.SystemSettingsUpdateInput = {};
    if (dto.companyName !== undefined) {
      const v = dto.companyName.trim();
      data.companyName = v === '' ? null : v;
    }
    if (dto.companyLogoUrl !== undefined) {
      const v = dto.companyLogoUrl.trim();
      data.companyLogoUrl = v === '' ? null : v;
    }
    if (dto.paymentQrUrl !== undefined) {
      const v = dto.paymentQrUrl.trim();
      data.paymentQrUrl = v === '' ? null : v;
    }
    let settings = await this.prisma.systemSettings.findFirst({
      orderBy: { id: 'asc' },
    });
    if (!settings) {
      const createData: Prisma.SystemSettingsCreateInput = {
        maxOrdersPerDay: 15,
        orderingEnabled: true,
      };
      if (data.companyName !== undefined) {
        createData.companyName = data.companyName as string | null;
      }
      if (data.companyLogoUrl !== undefined) {
        createData.companyLogoUrl = data.companyLogoUrl as string | null;
      }
      if (data.paymentQrUrl !== undefined) {
        createData.paymentQrUrl = data.paymentQrUrl as string | null;
      }
      settings = await this.prisma.systemSettings.create({
        data: createData,
      });
    } else {
      settings = await this.prisma.systemSettings.update({
        where: { id: settings.id },
        data,
      });
    }
    return settings;
  }
}

/**
 * A WhatsApp number as the owner typed it -> digits with the country code, or null when empty.
 * A Malaysian number typed locally ("011-7512 6433") gets its leading 0 swapped for 60.
 */
function whatsappDigits(raw: string): string | null {
  if (raw.trim() === '') return null;
  const international = raw.trim().startsWith('+');
  let digits = raw.replace(/\D/g, '');
  if (!international && /^0[1-9]/.test(digits)) digits = `60${digits.slice(1)}`;
  // Without a +, only a Malaysian number is accepted (typed with its 0 or with 60). Anything
  // else, like a number missing its leading 0, would silently become another country's.
  const ok = international ? true : digits.startsWith('60');
  if (!ok || digits.length < 9 || digits.length > 15) {
    throw new BadRequestException({
      code: 'INVALID_PHONE',
      message: 'Enter the WhatsApp number in full, like 011-7512 6433.',
    });
  }
  return digits;
}
