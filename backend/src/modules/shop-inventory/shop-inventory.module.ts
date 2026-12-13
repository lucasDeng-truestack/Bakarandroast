import { Module } from '@nestjs/common';
import { ShopInventoryController } from './shop-inventory.controller';
import { ShopInventoryService } from './shop-inventory.service';

@Module({
  controllers: [ShopInventoryController],
  providers: [ShopInventoryService],
})
export class ShopInventoryModule {}
