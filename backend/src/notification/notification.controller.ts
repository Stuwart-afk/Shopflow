import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { NotificationService } from './notification.service.js';

class RegisterPushTokenDto {
  @IsString()
  @MaxLength(255)
  token: string;
}

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  @Get('me')
  listMine(@Req() req: any) {
    return this.notifications.listMine(req.user.userId);
  }

  @Post('read-all')
  markAllRead(@Req() req: any) {
    return this.notifications.markAllRead(req.user.userId);
  }

  @Post(':id/read')
  markRead(@Req() req: any, @Param('id') id: string) {
    return this.notifications.markRead(req.user.userId, id);
  }

  @Post('push-token')
  registerPushToken(
    @Req() req: any,
    @Body() dto: RegisterPushTokenDto,
  ) {
    return this.notifications.registerPushToken(req.user.userId, dto.token);
  }
}
