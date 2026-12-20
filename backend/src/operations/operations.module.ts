import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { StaffService } from './staff.service.js';
import {
  OperationsController,
  StaffActivationController,
} from './operations.controller.js';
import { OperationsService } from './operations.service.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [OperationsController, StaffActivationController],
  providers: [OperationsService, StaffService],
})
export class OperationsModule {}
