import { Controller, Req, MessageEvent, Sse, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Observable } from 'rxjs';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../auth/enums/role.enum.js';
import { RealtimeService } from './realtime.service.js';

@Controller('realtime')
@SkipThrottle()
@UseGuards(JwtAuthGuard, RolesGuard)
export class RealtimeController {
  constructor(private readonly realtime: RealtimeService) {}

  @Sse('stream')
  @Roles(
    Role.ADMIN,
    Role.SERVICE_ADVISOR,
    Role.MECHANIC,
    Role.VEHICLE_INSPECTOR,
    Role.CUSTOMER,
  )
  stream(
    @Req() req: { user: { userId: string; role: string } },
  ): Observable<MessageEvent> {
    return this.realtime.stream(req.user);
  }
}
