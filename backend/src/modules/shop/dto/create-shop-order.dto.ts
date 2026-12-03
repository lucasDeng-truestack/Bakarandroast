import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ShopOrderItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  packageKey: string;

  @IsInt()
  @Min(1)
  @Max(50)
  quantity: number;
}

/** Public order request from the Bakar & Roast /order flow. */
export class CreateShopOrderDto {
  @IsIn(['PICKUP', 'DELIVERY'])
  type: 'PICKUP' | 'DELIVERY';

  // Delivery address: required only when type is DELIVERY. Country is always Malaysia (not sent).
  @ValidateIf((o: CreateShopOrderDto) => o.type === 'DELIVERY')
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  addressLine1?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(160)
  addressLine2?: string;

  @ValidateIf((o: CreateShopOrderDto) => o.type === 'DELIVERY')
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  city?: string;

  @ValidateIf((o: CreateShopOrderDto) => o.type === 'DELIVERY')
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  state?: string;

  @ValidateIf((o: CreateShopOrderDto) => o.type === 'DELIVERY')
  @Transform(trim)
  @Matches(/^\d{5}$/, { message: 'Enter a 5-digit postcode.' })
  postcode?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  deliveryNotes?: string;

  /** Malaysia-local fulfilment date, YYYY-MM-DD. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fulfilmentDate: string;

  /** Time window, "HH:mm-HH:mm". Validated against the allowed slot list in the service. */
  @Matches(/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/)
  timeSlot: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ShopOrderItemDto)
  items: ShopOrderItemDto[];

  /** Pay half now (DEPOSIT) or everything (FULL). */
  @IsOptional()
  @IsIn(['DEPOSIT', 'FULL'])
  paymentChoice?: 'DEPOSIT' | 'FULL';

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  customerName: string;

  @Transform(trim)
  @Matches(/^\+?(?:[\s-]*\d){7,15}[\s-]*$/, {
    message: 'Please enter a valid phone number.',
  })
  customerPhone: string;

  /**
   * Required: order, payment and cancellation emails go here (never to the sign-in account).
   * An add-on uses its original order's email instead (older orders may have none), so it is
   * not checked then.
   */
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @ValidateIf((o: CreateShopOrderDto) => !o.addToToken)
  @IsEmail({}, { message: 'Please enter a valid email.' })
  @MaxLength(160)
  customerEmail: string;

  /**
   * The total the customer was shown, "279.00". When sent and it differs from the live total
   * (the owner changed a price after the page loaded), the order is refused with PRICE_CHANGED.
   */
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,9}(\.\d{1,2})?$/)
  expectedTotal?: string;

  /** Client-generated UUID so a double-tap or retry returns the same order. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  idempotencyKey?: string;

  /**
   * Add-on: the link token of the order to add to. Date, time, pickup or delivery, address and
   * contact are then copied from that order on the server; the ones sent here are ignored.
   */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  addToToken?: string;

  /** Honeypot: real customers never fill this. Non-empty means reject. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}
