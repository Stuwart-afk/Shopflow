import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { OperationsController } from './operations.controller.js';
import { OperationsService } from './operations.service.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({ imports: [PrismaModule, AuthModule], controllers: [OperationsController], providers: [OperationsService] })
export class OperationsModule {}
