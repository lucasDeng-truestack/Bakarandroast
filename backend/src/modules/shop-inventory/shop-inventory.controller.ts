import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AdminAuthGuard } from '../../common/guards/admin-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AdjustShopInventoryDto,
  CreateShopInventoryItemDto,
  UpdateShopInventoryItemDto,
} from './dto/shop-inventory.dto';
import { ShopInventoryService } from './shop-inventory.service';

/** Who to put on a history line: the staff member's name, or their email. */
const staffName = (req: Request) => req.user?.displayName?.trim() || req.user?.email || null;

/** Bakar & Roast kitchen stock (/admin/shop-inventory). Any staff may read; OWNER/MANAGER write. */
@Controller('shop/admin/inventory')
@UseGuards(AdminAuthGuard)
export class ShopInventoryController {
  constructor(private readonly inventory: ShopInventoryService) {}

  @Get('items')
  list() {
    return this.inventory.list();
  }

  @Post('items')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  create(@Body() dto: CreateShopInventoryItemDto, @Req() req: Request) {
    return this.inventory.create(dto, staffName(req));
  }

  @Patch('items/:id')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  update(@Param('id') id: string, @Body() dto: UpdateShopInventoryItemDto) {
    return this.inventory.update(id, dto);
  }

  @Delete('items/:id')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  remove(@Param('id') id: string) {
    return this.inventory.remove(id);
  }

  /** Stock in, stock out, or set a counted number. */
  @Post('items/:id/adjust')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  adjust(@Param('id') id: string, @Body() dto: AdjustShopInventoryDto, @Req() req: Request) {
    return this.inventory.adjust(id, dto, staffName(req));
  }

  @Get('items/:id/movements')
  movements(@Param('id') id: string) {
    return this.inventory.movements(id);
  }
}
