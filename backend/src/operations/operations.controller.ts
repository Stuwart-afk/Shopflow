import {
  Query,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../auth/enums/role.enum.js';
import { OperationsService } from './operations.service.js';
import {
  CalendarDto,
  ClosedDayDto,
  OperatingHourDto,
} from './dto/settings.dto.js';
import { StaffService } from './staff.service.js';
import { Throttle } from '@nestjs/throttler';
import {
  CreateStaffAccountDto,
  UpdateUserDto,
  InvitationDto,
  ActivateStaffDto,
} from './dto/admin.dto.js';

@Controller('auth')
export class StaffActivationController {
  constructor(private staff: StaffService) {}
  @Post('activate-staff')
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  activate(@Body() dto: ActivateStaffDto) {
    return this.staff.activate(dto);
  }
}
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class OperationsController {
  constructor(
    private readonly operations: OperationsService,
    private staff: StaffService,
  ) {}
  @Get('reports/summary')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  summary() {
    return this.operations.summary();
  }
  @Get('staff/workspace')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  staffWorkspace(
    @Query('view') view?: string,
    @Query('number') number?: string,
  ) {
    return this.operations.staffWorkspace(view, number);
  }
  @Get('service-history/me')
  @Roles(Role.CUSTOMER)
  history(@Req() req: any) {
    return this.operations.history(req.user.userId);
  }
  @Get('booking-settings')
  @Roles(Role.CUSTOMER, Role.SERVICE_ADVISOR, Role.ADMIN)
  bookingSettings() {
    return this.operations.bookingSettings();
  }
  @Get('audit-logs')
  @Roles(Role.ADMIN)
  auditLogs(@Query() q: Record<string, string>) {
    return this.operations.auditLogs(q);
  }
  @Get('admin/analytics')
  @Roles(Role.ADMIN)
  analytics(@Query() q: Record<string, string>) {
    return this.operations.analytics(q);
  }
  @Get('admin/requests')
  @Roles(Role.ADMIN)
  requests() {
    return this.operations.requests();
  }
  @Get('admin/users')
  @Roles(Role.ADMIN)
  users() {
    return this.staff.list();
  }
  @Throttle({ default: { ttl: 60000, limit: 12 } })
  @Post('admin/users')
  @Roles(Role.ADMIN)
  createStaff(@Req() req: any, @Body() dto: CreateStaffAccountDto) {
    return this.staff.invite(req.user.userId, dto);
  }
  @Get('admin/users/:id/photo')
  @Roles(Role.ADMIN)
  photo(@Param('id') id: string) {
    return this.staff.photo(id);
  }
  @Post('admin/users/:id/invitation')
  @Roles(Role.ADMIN)
  @Throttle({ default: { ttl: 60000, limit: 12 } })
  invitation(
    @Param('id') id: string,
    @Body() dto: InvitationDto,
    @Req() req: any,
  ) {
    return this.staff.invite(req.user.userId, dto, id);
  }
  @Throttle({ default: { ttl: 60000, limit: 12 } })
  @Patch('admin/users/:id')
  @Roles(Role.ADMIN)
  updateUser(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body: UpdateUserDto,
  ) {
    return this.operations.updateUser(id, req.user.userId, body);
  }
  @Get('admin/calendar')
  @Roles(Role.ADMIN)
  calendar() {
    return this.operations.calendar();
  }
  @Put('admin/calendar')
  @Roles(Role.ADMIN)
  publish(@Req() req: any, @Body() input: CalendarDto) {
    return this.operations.publish(req.user.userId, input);
  }
  @Get('admin/operating-hours')
  @Roles(Role.ADMIN)
  operatingHours() {
    return this.operations.operatingHours();
  }
  @Put('admin/operating-hours')
  @Roles(Role.ADMIN)
  saveOperatingHour(@Req() req: any, @Body() dto: OperatingHourDto) {
    return this.operations.publish(req.user.userId, { hour: dto });
  }
  @Get('admin/closed-days')
  @Roles(Role.ADMIN)
  closedDays() {
    return this.operations.closedDays();
  }
  @Post('admin/closed-days')
  @Roles(Role.ADMIN)
  addClosedDay(@Req() req: any, @Body() dto: ClosedDayDto) {
    return this.operations.publish(req.user.userId, { add: dto });
  }
  @Delete('admin/closed-days/:id')
  @Roles(Role.ADMIN)
  removeClosedDay(@Req() req: any, @Param('id') id: string) {
    return this.operations.publish(req.user.userId, { remove: id });
  }
}
