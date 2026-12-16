import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminAuthGuard } from '../../common/guards/admin-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ShopService } from './shop.service';
import {
  CancelShopOrderDto,
  MarkShopPaymentDto,
  SetShopDayDto,
  ShopDateRangeDto,
  ShopOrderQueryDto,
  ShopRangeHoursDto,
  ShopSlotsQueryDto,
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

/** Bakar & Roast shop admin: orders and payments, the schedule, and the packages on the menu. */
@Controller('shop/admin')
@UseGuards(AdminAuthGuard)
export class ShopAdminController {
  constructor(private readonly shop: ShopService) {}

  @Get('orders')
  list(@Query() q: ShopOrderQueryDto) {
    return this.shop.listOrders(q);
  }

  /** The times of one day, with how many orders use each, for the order editor. */
  @Get('slots')
  slots(@Query() q: ShopSlotsQueryDto) {
    return this.shop.adminSlots(q.date);
  }

  @Get('orders/:id')
  get(@Param('id') id: string) {
    return this.shop.getAdminOrder(id);
  }

  /** Edit an order: items, date and time, delivery or pickup, contact. */
  @Patch('orders/:id')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  update(@Param('id') id: string, @Body() dto: UpdateShopOrderDto) {
    return this.shop.updateOrder(id, dto);
  }

  /** The owner gave back the money an edit left over. */
  @Post('orders/:id/refunded')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  refunded(@Param('id') id: string) {
    return this.shop.markRefunded(id);
  }

  /** Confirm a real payment landed (deposit or full) before the order proceeds. */
  @Post('orders/:id/payment')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  markPayment(@Param('id') id: string, @Body() dto: MarkShopPaymentDto) {
    return this.shop.markPayment(id, dto);
  }

  /** Picked up or delivered: moves a paid order from Confirmed to Completed. */
  @Post('orders/:id/complete')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  complete(@Param('id') id: string) {
    return this.shop.setCompleted(id, true);
  }

  /** Undo "completed": back under Confirmed (if its day has not passed). */
  @Post('orders/:id/uncomplete')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  uncomplete(@Param('id') id: string) {
    return this.shop.setCompleted(id, false);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  cancel(@Param('id') id: string, @Body() dto: CancelShopOrderDto) {
    return this.shop.cancel(id, dto);
  }

  // ─── Schedule (availability rules live in SystemSettings via /settings/shop) ──

  /** The live rules plus every upcoming owner-set day. */
  @Get('schedule')
  schedule() {
    return this.shop.schedule();
  }

  /** Close every date from..to (a break, a day off). */
  @Post('days/close')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  closeRange(@Body() dto: ShopDateRangeDto) {
    return this.shop.closeRange(dto);
  }

  /** Open every date from..to again. */
  @Post('days/open')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  openRange(@Body() dto: ShopDateRangeDto) {
    return this.shop.openRange(dto);
  }

  /** Serving hours for every date in a range. */
  @Post('days/hours')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  rangeHours(@Body() dto: ShopRangeHoursDto) {
    return this.shop.setRangeHours(dto);
  }

  /** One day's closure and serving hours. */
  @Patch('days/:date')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  setDay(@Param('date') date: string, @Body() dto: SetShopDayDto) {
    return this.shop.setDay(date, dto);
  }

  // ─── Packages (what /order sells) ────────────────────────────────────────────

  /** Every package, hidden ones included. */
  @Get('packages')
  packages() {
    return this.shop.listPackages();
  }

  @Post('packages')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  createPackage(@Body() dto: CreateShopPackageDto) {
    return this.shop.createPackage(dto);
  }

  /** Move several items to another kitchen. Declared before packages/:id on purpose. */
  @Post('packages/move')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  movePackages(@Body() dto: MoveShopPackagesDto) {
    return this.shop.movePackages(dto);
  }

  /** Delete several items at once. Declared before packages/:id on purpose. */
  @Post('packages/delete')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  deletePackages(@Body() dto: ShopPackageIdsDto) {
    return this.shop.deletePackages(dto);
  }

  /** Our own kitchen's name: it leads the menu and can be renamed like any other. */
  @Get('kitchens/house')
  async houseKitchen() {
    return { name: await this.shop.houseKitchen() };
  }

  /** Rename a kitchen on all its menu items. Declared before packages/:id on purpose. */
  @Post('kitchens/rename')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  renameKitchen(@Body() dto: RenameShopKitchenDto) {
    return this.shop.renameKitchen(dto);
  }

  /** The menu order, as a list of every package id. Declared before :id on purpose. */
  @Post('packages/reorder')
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  reorderPackages(@Body() dto: ReorderShopPackagesDto) {
    return this.shop.reorderPackages(dto);
  }

  @Patch('packages/:id')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  updatePackage(@Param('id') id: string, @Body() dto: UpdateShopPackageDto) {
    return this.shop.updatePackage(id, dto);
  }

  @Delete('packages/:id')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER')
  deletePackage(@Param('id') id: string) {
    return this.shop.deletePackage(id);
  }
}
