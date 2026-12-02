import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { OperationsController } from './operations.controller.js';
import { OperationsService } from './operations.service.js';

@Module({ imports: [PrismaModule], controllers: [OperationsController], providers: [OperationsService] })
export class OperationsModule {}
