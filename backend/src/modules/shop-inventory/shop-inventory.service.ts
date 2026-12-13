import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ShopInventoryItem, ShopInventoryMovement } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AdjustShopInventoryDto,
  CreateShopInventoryItemDto,
  INVENTORY_MAX_QUANTITY,
  UpdateShopInventoryItemDto,
} from './dto/shop-inventory.dto';
import { ShopInventoryItemView, ShopInventoryMovementView } from './shop-inventory.types';

const ITEMS_MAX = 200;
const MOVEMENTS_SHOWN = 50;

const toItem = (i: ShopInventoryItem): ShopInventoryItemView => {
  const quantity = i.quantity.toNumber();
  const lowStockAt = i.lowStockAt?.toNumber() ?? null;
  return {
    id: i.id,
    name: i.name,
    unit: i.unit,
    quantity,
    lowStockAt,
    isLow: lowStockAt !== null && quantity <= lowStockAt,
    note: i.note,
    updatedAt: i.updatedAt.toISOString(),
  };
};

const toMovement = (m: ShopInventoryMovement): ShopInventoryMovementView => ({
  id: m.id,
  kind: m.kind as ShopInventoryMovementView['kind'],
  delta: m.delta.toNumber(),
  balance: m.balance.toNumber(),
  note: m.note,
  byName: m.byName,
  createdAt: m.createdAt.toISOString(),
});

/**
 * Bakar & Roast kitchen stock, counted by hand. Standalone on purpose: nothing here reads or
 * changes orders or the menu (the Weekend Grill POS has its own stock in pos-inventory).
 */
@Injectable()
export class ShopInventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<ShopInventoryItemView[]> {
    const rows = await this.prisma.shopInventoryItem.findMany({
      orderBy: [{ name: 'asc' }, { createdAt: 'asc' }],
      take: ITEMS_MAX,
    });
    return rows.map(toItem);
  }

  async create(dto: CreateShopInventoryItemDto, byName: string | null): Promise<ShopInventoryItemView> {
    if ((await this.prisma.shopInventoryItem.count()) >= ITEMS_MAX) {
      throw new ConflictException({
        code: 'INVENTORY_FULL',
        message: `The stock list holds up to ${ITEMS_MAX} items. Delete one you no longer keep.`,
      });
    }
    const quantity = new Prisma.Decimal(dto.quantity ?? 0);
    const item = await this.prisma.shopInventoryItem.create({
      data: {
        name: dto.name,
        unit: dto.unit ?? '',
        quantity,
        lowStockAt: dto.lowStockAt ?? null,
        note: dto.note ?? '',
        // The opening count is the first line of the item's history.
        ...(quantity.isZero()
          ? {}
          : { movements: { create: { kind: 'COUNT', delta: quantity, balance: quantity, note: 'Opening count', byName } } }),
      },
    });
    return toItem(item);
  }

  async update(id: string, dto: UpdateShopInventoryItemDto): Promise<ShopInventoryItemView> {
    await this.find(id);
    const item = await this.prisma.shopInventoryItem.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
        ...(dto.lowStockAt !== undefined ? { lowStockAt: dto.lowStockAt } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
      },
    });
    return toItem(item);
  }

  async remove(id: string): Promise<{ ok: true }> {
    await this.find(id);
    await this.prisma.shopInventoryItem.delete({ where: { id } });
    return { ok: true };
  }

  /** Stock in, stock out or a recount, saved with a history line in one transaction. */
  async adjust(id: string, dto: AdjustShopInventoryDto, byName: string | null): Promise<ShopInventoryItemView> {
    const item = await this.prisma.$transaction(async (tx) => {
      // Lock the row, so two people adjusting at once each see the other's change.
      await tx.$queryRaw`SELECT id FROM "ShopInventoryItem" WHERE id = ${id} FOR UPDATE`;
      const existing = await tx.shopInventoryItem.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Stock item not found');

      const amount = new Prisma.Decimal(dto.amount);
      if (dto.kind !== 'COUNT' && amount.isZero()) {
        throw new BadRequestException('Enter an amount above zero.');
      }
      const balance =
        dto.kind === 'COUNT' ? amount : dto.kind === 'IN' ? existing.quantity.add(amount) : existing.quantity.sub(amount);
      if (balance.isNegative()) {
        throw new BadRequestException({
          code: 'NOT_ENOUGH_STOCK',
          message: `Only ${existing.quantity.toNumber()} ${existing.unit} of ${existing.name} in stock.`.replace(/\s+/g, ' '),
        });
      }
      if (balance.greaterThan(INVENTORY_MAX_QUANTITY)) {
        throw new BadRequestException(`A count can be at most ${INVENTORY_MAX_QUANTITY}.`);
      }
      const delta = balance.sub(existing.quantity);
      // A recount that matches the count changes nothing and leaves no history line.
      if (delta.isZero()) return existing;

      await tx.shopInventoryMovement.create({
        data: { itemId: id, kind: dto.kind, delta, balance, note: dto.note ?? '', byName },
      });
      return tx.shopInventoryItem.update({ where: { id }, data: { quantity: balance } });
    });
    return toItem(item);
  }

  /** The item's latest changes, newest first. */
  async movements(id: string): Promise<ShopInventoryMovementView[]> {
    await this.find(id);
    const rows = await this.prisma.shopInventoryMovement.findMany({
      where: { itemId: id },
      orderBy: { createdAt: 'desc' },
      take: MOVEMENTS_SHOWN,
    });
    return rows.map(toMovement);
  }

  private async find(id: string): Promise<ShopInventoryItem> {
    const item = await this.prisma.shopInventoryItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Stock item not found');
    return item;
  }
}
