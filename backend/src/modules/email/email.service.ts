import { Injectable, Logger } from '@nestjs/common';
import { CateringBooking } from '@prisma/client';
import { Resend } from 'resend';
import { PrismaService } from '../../prisma/prisma.service';
import {
  EmailContent,
  bookingApprovedEmail,
  bookingCancelledEmail,
  bookingDeclinedEmail,
  bookingExpiredEmail,
  bookingReceivedEmail,
  ownerCustomerCancelledEmail,
  ownerNewRequestEmail,
  ownerReceiptUploadedEmail,
  shopOwnerNewOrderEmail,
  shopOwnerPaymentMadeEmail,
  shopOrderCancelledEmail,
  shopOrderUpdatedEmail,
  shopOrderReceivedEmail,
  shopPaymentConfirmedEmail,
  signInCodeEmail,
  withBusinessLine,
  type EmailBrand,
  type EmailContent as Content,
  type ShopOrderWithItems,
} from './email.templates';

type Builder = (b: CateringBooking, site: string) => EmailContent;

/** Transactional emails (catering, sign-in codes) via Resend. Never throws to the caller. */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly resend: Resend | null;
  private readonly from: string;
  private readonly siteUrl: string;

  constructor(private readonly prisma: PrismaService) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    this.resend = apiKey ? new Resend(apiKey) : null;
    this.from =
      process.env.EMAIL_FROM?.trim() || 'Bakar & Roast <onboarding@resend.dev>';
    this.siteUrl = (
      process.env.PUBLIC_SITE_URL?.trim() || 'http://localhost:3200'
    ).replace(/\/+$/, '');
    if (!this.resend) {
      this.logger.log('Email disabled (RESEND_API_KEY not set)');
    }
  }

  bookingReceived(booking: CateringBooking): Promise<void> {
    return this.toCustomer('bookingReceived', booking, bookingReceivedEmail);
  }

  ownerNewRequest(booking: CateringBooking): Promise<void> {
    return this.toOwner('ownerNewRequest', booking, ownerNewRequestEmail);
  }

  ownerReceiptUploaded(booking: CateringBooking): Promise<void> {
    return this.toOwner('ownerReceiptUploaded', booking, ownerReceiptUploadedEmail);
  }

  bookingApproved(booking: CateringBooking): Promise<void> {
    return this.toCustomer('bookingApproved', booking, bookingApprovedEmail);
  }

  bookingDeclined(booking: CateringBooking): Promise<void> {
    return this.toCustomer('bookingDeclined', booking, bookingDeclinedEmail);
  }

  bookingCancelled(booking: CateringBooking): Promise<void> {
    return this.toCustomer('bookingCancelled', booking, bookingCancelledEmail);
  }

  bookingExpired(booking: CateringBooking): Promise<void> {
    return this.toCustomer('bookingExpired', booking, bookingExpiredEmail);
  }

  ownerCustomerCancelled(booking: CateringBooking): Promise<void> {
    return this.toOwner(
      'ownerCustomerCancelled',
      booking,
      ownerCustomerCancelledEmail,
    );
  }

  /** Shop owner alert: a new order on /order. Only sent when the owner saved an alert address. */
  shopOwnerNewOrder(order: ShopOrderWithItems): Promise<void> {
    return this.toShopOwner('shopOwnerNewOrder', order, shopOwnerNewOrderEmail(order));
  }

  /** Shop owner alert: the customer tapped "Payment made". */
  shopOwnerPaymentMade(order: ShopOrderWithItems): Promise<void> {
    return this.toShopOwner('shopOwnerPaymentMade', order, shopOwnerPaymentMadeEmail(order));
  }

  /** Customer: the owner confirmed their payment. Skipped when the order has no email. */
  async shopPaymentConfirmed(
    order: ShopOrderWithItems,
    stage: 'DEPOSIT' | 'FULL',
    pickupAddress: string | null,
  ): Promise<void> {
    const ctx = `[shopPaymentConfirmed ${order.reference}]`;
    try {
      const content = shopPaymentConfirmedEmail(order, this.siteUrl, stage, pickupAddress);
      await this.toShopCustomer(ctx, order, content);
    } catch (err) {
      this.logger.error(`Email failed ${ctx}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Customer: they tapped "Payment made". Goes to the email on the order, never the account's. */
  async shopOrderReceived(order: ShopOrderWithItems): Promise<void> {
    const ctx = `[shopOrderReceived ${order.reference}]`;
    try {
      await this.toShopCustomer(ctx, order, shopOrderReceivedEmail(order, this.siteUrl));
    } catch (err) {
      this.logger.error(`Email failed ${ctx}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Customer: the owner edited their order. Goes to the email now on the order. */
  async shopOrderUpdated(
    before: ShopOrderWithItems,
    after: ShopOrderWithItems,
    pickupAddress: string | null,
  ): Promise<void> {
    const ctx = `[shopOrderUpdated ${after.reference}]`;
    try {
      await this.toShopCustomer(ctx, after, shopOrderUpdatedEmail(before, after, this.siteUrl, pickupAddress));
    } catch (err) {
      this.logger.error(`Email failed ${ctx}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Customer: the owner cancelled their order. Skipped when the order has no email. */
  async shopOrderCancelled(order: ShopOrderWithItems): Promise<void> {
    const ctx = `[shopOrderCancelled ${order.reference}]`;
    try {
      await this.toShopCustomer(ctx, order, shopOrderCancelledEmail(order, this.siteUrl));
    } catch (err) {
      this.logger.error(`Email failed ${ctx}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** The registered business (SSM) from Settings, kept for a minute so a run of emails reads it once. */
  private business: { at: number; value: { name: string | null; regNo: string | null } | null } | null = null;

  /** The email with the registered business line under its footer. A failed lookup never stops an email. */
  private async signed<T extends { subject: string; html: string; text: string }>(content: T): Promise<T> {
    try {
      if (!this.business || Date.now() - this.business.at > 60_000) {
        const row = await this.prisma.systemSettings.findFirst({
          orderBy: { id: 'asc' },
          select: { shopBusinessName: true, shopBusinessRegNo: true },
        });
        const name = row?.shopBusinessName?.trim() || null;
        const regNo = row?.shopBusinessRegNo?.trim() || null;
        this.business = { at: Date.now(), value: name || regNo ? { name, regNo } : null };
      }
      return { ...content, ...withBusinessLine(content, this.business.value) };
    } catch {
      return content;
    }
  }

  private async toShopCustomer(ctx: string, order: ShopOrderWithItems, content: Content): Promise<void> {
    if (!this.resend) {
      this.logger.log(`Email skipped (not configured) ${ctx}`);
      return;
    }
    const to = order.customerEmail?.trim();
    if (!to) {
      this.logger.log(`Email skipped (no customer email) ${ctx}`);
      return;
    }
    const { error } = await this.resend.emails.send({ from: this.from, to, ...(await this.signed(content)) });
    if (error) this.logger.error(`Email failed ${ctx}: ${error.name} ${error.message}`);
  }

  private async toShopOwner(kind: string, order: ShopOrderWithItems, content: Content): Promise<void> {
    const ctx = `[${kind} ${order.reference}]`;
    try {
      if (!this.resend) {
        this.logger.log(`Email skipped (not configured) ${ctx}`);
        return;
      }
      const row = await this.prisma.systemSettings.findFirst({
        orderBy: { id: 'asc' },
        select: { cateringNotifyEmail: true },
      });
      const to = row?.cateringNotifyEmail?.trim();
      if (!to) {
        this.logger.log(`Email skipped (no order alert address saved) ${ctx}`);
        return;
      }
      const { error } = await this.resend.emails.send({ from: this.from, to, ...(await this.signed(content)) });
      if (error) this.logger.error(`Email failed ${ctx}: ${error.name} ${error.message}`);
    } catch (err) {
      this.logger.error(`Email failed ${ctx}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Better Auth email OTP. The code is only ever logged outside production with no Resend key. */
  /** `brand` is the site the customer is signing in on; it sets the name on the email. */
  async signInCode(
    email: string,
    otp: string,
    type: string,
    brand: EmailBrand = 'bakar-roast',
  ): Promise<void> {
    const ctx = `[signInCode ${type}]`;
    try {
      if (!this.resend) {
        if (process.env.NODE_ENV !== 'production') {
          this.logger.log(`Email skipped (not configured) ${ctx} dev code for ${email}: ${otp}`);
        } else {
          this.logger.log(`Email skipped (not configured) ${ctx}`);
        }
        return;
      }
      const { subject, html, text } = await this.signed(signInCodeEmail(otp, brand));
      const { error } = await this.resend.emails.send({
        // Same sending address; only the display name follows the site.
        from: brand === 'bun-theory' ? this.from.replace(/^[^<]*</, 'The Bun Theory <') : this.from,
        to: email,
        subject,
        html,
        text,
      });
      if (error) {
        this.logger.error(`Email failed ${ctx}: ${error.name} ${error.message}`);
      }
    } catch (err) {
      this.logger.error(
        `Email failed ${ctx}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private toCustomer(
    kind: string,
    booking: CateringBooking,
    build: Builder,
  ): Promise<void> {
    return this.send(kind, booking, async () => booking.customerEmail, build);
  }

  private toOwner(
    kind: string,
    booking: CateringBooking,
    build: Builder,
  ): Promise<void> {
    return this.send(
      kind,
      booking,
      async () => {
        const row = await this.prisma.systemSettings.findFirst({
          orderBy: { id: 'asc' },
          select: { cateringNotifyEmail: true },
        });
        const configured = row?.cateringNotifyEmail?.trim();
        if (configured) return configured;
        // Fresh deploys have no notify address yet: tell the owners rather than nobody.
        const owners = await this.prisma.user.findMany({
          where: { role: 'OWNER' },
          orderBy: { createdAt: 'asc' },
          take: 5,
          select: { email: true },
        });
        if (owners.length === 0) return null;
        this.logger.warn(
          `cateringNotifyEmail not set; sending ${kind} [${booking.reference}] to ${owners.length} OWNER account(s)`,
        );
        return owners.map((o) => o.email);
      },
      build,
    );
  }

  private async send(
    kind: string,
    booking: CateringBooking,
    resolveTo: () => Promise<string | string[] | null | undefined>,
    build: Builder,
  ): Promise<void> {
    const ctx = `[${kind} ${booking.reference}]`;
    try {
      if (!this.resend) {
        this.logger.log(`Email skipped (not configured) ${ctx}`);
        return;
      }
      const resolved = await resolveTo();
      const to = (Array.isArray(resolved) ? resolved : [resolved ?? ''])
        .map((x) => x.trim())
        .filter(Boolean);
      if (to.length === 0) {
        this.logger.log(`Email skipped (no recipient address) ${ctx}`);
        return;
      }
      const { subject, html, text } = await this.signed(build(booking, this.siteUrl));
      const { error } = await this.resend.emails.send({
        from: this.from,
        to,
        subject,
        html,
        text,
      });
      if (error) {
        this.logger.error(
          `Email failed ${ctx}: ${error.name} ${error.message}`,
        );
      }
    } catch (err) {
      this.logger.error(
        `Email failed ${ctx}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
