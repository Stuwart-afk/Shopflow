import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AppointmentService } from './appointment.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../auth/enums/role.enum.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { CreateStaffAppointmentDto } from './dto/create-staff-appointment.dto.js';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto.js';
import { CancelAppointmentDto } from './dto/cancel-appointment.dto.js';

@Controller('appointments')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AppointmentController {
  constructor(private readonly appointments: AppointmentService) {}

  @Get('availability')
  @Roles(Role.CUSTOMER, Role.ADMIN, Role.SERVICE_ADVISOR)
  getAvailability(
    @Req() req: any,
    @Query('date') date?: string,
    @Query('durationMinutes') durationMinutes?: string,
    @Query('excludeAppointmentId') excludeAppointmentId?: string,
  ) {
    const parsedDuration = Number(durationMinutes);
    return this.appointments.getAvailability({
      date,
      durationMinutes: durationMinutes === undefined ? 60 : parsedDuration,
      customer: req.user.role === Role.CUSTOMER,
      excludeAppointmentId,customerUserId:req.user.userId,
    });
  }

  @Get('bookable-dates')
  @Roles(Role.CUSTOMER, Role.ADMIN, Role.SERVICE_ADVISOR)
  getBookableDates(@Query('days') days?: string) {
    const parsedDays = Number(days);
    return this.appointments.getBookableDates(
      Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : 14,
    );
  }

  @Post()
  @Roles(Role.CUSTOMER)
  create(@Req() req: any, @Body() dto: CreateAppointmentDto) {
    return this.appointments.create(req.user.userId, dto);
  }

  @Get('me')
  @Roles(Role.CUSTOMER)
  listMine(@Req() req: any) {
    return this.appointments.listMine(req.user.userId);
  }

  @Get('me/:id')
  @Roles(Role.CUSTOMER)
  getMine(@Req() req: any, @Param('id') id: string) {
    return this.appointments.getMine(req.user.userId, id);
  }

  @Post(':id/cancel')
  @Roles(Role.CUSTOMER)
  cancel(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body?: { reason?: string },
  ) {
    return this.appointments.cancel(
      req.user.userId,
      id,
      body?.reason,
      req.query?.expectedUpdatedAt,
    );
  }

  @Patch('me/:id/reschedule')
  @Roles(Role.CUSTOMER)
  rescheduleMine(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: RescheduleAppointmentDto,
  ) {
    return this.appointments.rescheduleMine(
      req.user.userId,
      id,
      dto,
      req.query?.expectedUpdatedAt,
    );
  }

  @Get()
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  listForStaff(@Query() query: Record<string, string>) {
    return query.page
      ? this.appointments.staffQueue(query)
      : this.appointments.listForStaff();
  }

  @Post('staff')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  createForStaff(@Req() req: any, @Body() dto: CreateStaffAppointmentDto) {
    return this.appointments.createForStaff(req.user.userId, dto);
  }

  @Post(':id/confirm')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  confirmForStaff(@Req() req: any, @Param('id') id: string) {
    return this.appointments.confirmForStaff(
      id,
      req.user.userId,
      req.query?.expectedUpdatedAt,
    );
  }

  @Post(':id/staff-cancel')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  cancelForStaff(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: CancelAppointmentDto,
  ) {
    return this.appointments.cancelForStaff(
      id,
      req.user.userId,
      dto.reason,
      req.query?.expectedUpdatedAt,
    );
  }

  @Post(':id/no-show')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  markNoShowForStaff(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body?: { reason?: string },
  ) {
    return this.appointments.markNoShowForStaff(
      id,
      req.user.userId,
      body?.reason,
      req.query?.expectedUpdatedAt,
    );
  }

  @Patch(':id/reschedule')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  rescheduleForStaff(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: RescheduleAppointmentDto,
  ) {
    return this.appointments.rescheduleForStaff(
      id,
      dto,
      req.user.userId,
      req.query?.expectedUpdatedAt,
    );
  }
}
