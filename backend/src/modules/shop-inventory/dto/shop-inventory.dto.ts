import { Transform } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const INVENTORY_MAX_QUANTITY = 100000;

/** A new stock item. `quantity` is the opening count (default 0). */
export class CreateShopInventoryItemDto {
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Give the item a name.' })
  @MaxLength(60)
  name: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(12)
  unit?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(INVENTORY_MAX_QUANTITY)
  quantity?: number;

  /** Flag the item as running low at or below this count. Null = never. */
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(INVENTORY_MAX_QUANTITY)
  lowStockAt?: number | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  note?: string;
}

/** Edit an item's details. The count itself only changes through an adjustment. */
export class UpdateShopInventoryItemDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Give the item a name.' })
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(12)
  unit?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(INVENTORY_MAX_QUANTITY)
  lowStockAt?: number | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  note?: string;
}

/**
 * Change a count: IN adds `amount`, OUT takes it away, COUNT sets the count to `amount`
 * (after counting by hand). `amount` is never negative.
 */
export class AdjustShopInventoryDto {
  @IsIn(['IN', 'OUT', 'COUNT'])
  kind: 'IN' | 'OUT' | 'COUNT';

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(INVENTORY_MAX_QUANTITY)
  amount: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  note?: string;
}
