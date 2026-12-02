import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { UploadsModule } from '../uploads/uploads.module';
import { ShopController } from './shop.controller';
import { ShopAdminController } from './shop-admin.controller';
import { ShopService } from './shop.service';

@Module({
  imports: [UploadsModule, EmailModule],
  controllers: [ShopController, ShopAdminController],
  providers: [ShopService],
})
export class ShopModule {}
