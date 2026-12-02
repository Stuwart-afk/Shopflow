import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ServiceController } from './service.controller.js';
import { ServiceCatalogService } from './service.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [ServiceController],
  providers: [ServiceCatalogService],
  exports: [ServiceCatalogService],
})
export class ServiceModule {}
