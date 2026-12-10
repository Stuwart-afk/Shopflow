import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../auth/enums/role.enum.js';
import { OperationsService } from './operations.service.js';
import { ClosedDayDto, OperatingHourDto } from './dto/settings.dto.js';
import { CreateStaffAccountDto, UpdateUserDto } from './dto/admin.dto.js';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class OperationsController {
  constructor(private readonly operations: OperationsService) {}
  @Get('reports/summary')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  summary() { return this.operations.summary(); }
  @Get('staff/workspace')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  staffWorkspace() { return this.operations.staffWorkspace(); }
  @Get('service-history/me')
  @Roles(Role.CUSTOMER)
  history(@Req() req: any) { return this.operations.history(req.user.userId); }
  @Get('booking-settings')
  @Roles(Role.CUSTOMER, Role.SERVICE_ADVISOR, Role.ADMIN)
  bookingSettings() { return this.operations.bookingSettings(); }
  @Get('audit-logs')
  @Roles(Role.ADMIN)
  auditLogs() { return this.operations.auditLogs(); }
  @Get('admin/users')
  @Roles(Role.ADMIN)
  users() { return this.operations.users(); }
  @Post('admin/users')
  @Roles(Role.ADMIN)
  createStaff(@Req() req: any, @Body() dto: CreateStaffAccountDto) { return this.operations.createStaffAccount(dto, req.user.userId); }
  @Patch('admin/users/:id')
  @Roles(Role.ADMIN)
  updateUser(@Req() req: any, @Param('id') id: string, @Body() body: UpdateUserDto) { return this.operations.updateUser(id, req.user.userId, body); }
  @Get('admin/operating-hours')
  @Roles(Role.ADMIN)
  operatingHours() { return this.operations.operatingHours(); }
  @Put('admin/operating-hours')
  @Roles(Role.ADMIN)
  saveOperatingHour(@Body() dto: OperatingHourDto) { return this.operations.saveOperatingHour(dto); }
  @Get('admin/closed-days')
  @Roles(Role.ADMIN)
  closedDays() { return this.operations.closedDays(); }
  @Post('admin/closed-days')
  @Roles(Role.ADMIN)
  addClosedDay(@Body() dto: ClosedDayDto) { return this.operations.addClosedDay(dto); }
  @Delete('admin/closed-days/:id')
  @Roles(Role.ADMIN)
  removeClosedDay(@Param('id') id: string) { return this.operations.removeClosedDay(id); }
}
