import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { RepairJobController } from './repair-job.controller.js';
import { RepairJobService } from './repair-job.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [RepairJobController, ChatController],
  providers: [RepairJobService, ChatService],
})
export class RepairJobModule {}
