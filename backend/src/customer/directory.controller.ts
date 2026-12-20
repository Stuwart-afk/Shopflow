import { RealtimeService } from '../realtime/realtime.service.js';
import { specs, identity, displayName } from '../profile-fields.js';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsIn, IsString, Matches, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Role } from '../auth/enums/role.enum.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { AuthService } from '../auth/auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockSchedule } from '../appointment/scheduling.js';
import { CustomerService } from './customer.service.js';
import { ContactDto, RegisterContactDto } from './dto/create-walk-in.dto.js';
import { CreateVehicleDto } from '../vehicle/dto/create-vehicle.dto.js';
import { normalizePhPlate } from '../vehicle/plate-number.js';
import type { Prisma } from '@prisma/client';

class ArchiveDto {
  @IsIn(['request', 'archive', 'restore', 'decline']) action: string;
  @IsString() @Matches(/\S/) @MaxLength(300) reason: string;
}

type Actor = { user: { userId: string; role: string } };
async function audit(
  tx: Prisma.TransactionClient,
  actor_id: string,
  entity_type: string,
  entity_id: string,
  action: string,
  details: unknown,
) {
  await tx.auditLog.create({
    data: {
      actor_id,
      entity_id,
      entity_type,
      action,
      details: JSON.stringify(details),
    },
  });
}
const active = { notIn: ['delivered', 'cancelled'] };

@Controller('directory')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
export class DirectoryController {
  constructor(
    private db: PrismaService,
    private customers: CustomerService,
    private auth: AuthService,
    private realtime: RealtimeService,
  ) {}

  @Get()
  list() {
    return this.db.customer.findMany({
      include: {
        user: { select: { id: true, name: true, email: true } },
        vehicles: {
          orderBy: { created_at: 'desc' },
          include: {
            repair_jobs: {
              where: { status: active },
              select: { id: true, job_number: true, status: true },
            },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });
  }

  @Get('customers/:id/visits')
  visits(@Param('id') id: string) {
    return this.db.appointment.findMany({
      where: { customer_id: id },
      orderBy: { start_at: 'desc' },
      include: {
        service: { select: { name: true } },
        services: { include: { service: { select: { name: true } } } },
        repair_job: { select: { id: true, job_number: true, status: true } },
      },
    });
  }

  @Post('customers')
  register(@Req() req: Actor, @Body() dto: RegisterContactDto) {
    return this.customers.createWalkInCustomer(req.user.userId, dto);
  }

  @Post('customers/:id/invite')
  async invite(@Req() req: Actor, @Param('id') id: string) {
    const c = await this.db.customer.findFirst({
      where: { id, activation_pending: true, archived_at: null },
      include: { user: { select: { email: true } } },
    });
    if (!c)
      throw new BadRequestException(
        'Only pending walk-in accounts can be invited.',
      );
    const activationSent = await this.auth.sendActivation(c.user.email);
    await audit(
      this.db,
      req.user.userId,
      'customer',
      id,
      'activation_invitation',
      { activationSent },
    );
    return { activationSent };
  }

  @Patch('customers/:id')
  contact(@Req() req: Actor, @Param('id') id: string, @Body() dto: ContactDto) {
    return this.db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const customer = await tx.customer.findFirst({
        where: { id, archived_at: null },
        include: { user: { select: { name: true } } },
      });
      if (!customer) throw new BadRequestException('Active customer required.');
      const updated = await tx.customer.update({
        where: { id },
        data: {
          ...identity(dto),
          phone: dto.phone.trim(),
          user: { update: { name: displayName(dto)! } },
        },
      });
      await audit(
        tx,
        req.user.userId,
        'customer',
        id,
        'customer_contact_updated',
        {
          nameChanged: customer.user.name !== displayName(dto)!,
          phoneChanged: customer.phone !== updated.phone,
        },
      );
      return updated;
    });
  }

  @Post('customers/:id/vehicles')
  registerVehicle(
    @Req() req: Actor,
    @Param('id') id: string,
    @Body() dto: CreateVehicleDto,
  ) {
    return this.saveVehicle(req.user.userId, id, null, dto);
  }
  @Patch('vehicles/:id')
  updateVehicle(
    @Req() req: Actor,
    @Param('id') id: string,
    @Body() dto: CreateVehicleDto,
  ) {
    return this.saveVehicle(req.user.userId, null, id, dto);
  }

  private saveVehicle(
    actor: string,
    customerId: string | null,
    id: string | null,
    dto: CreateVehicleDto,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const current = id
        ? await tx.vehicle.findUnique({ where: { id } })
        : null;
      if (id && (!current || current.archived_at))
        throw new BadRequestException('Active vehicle required.');
      const owner = customerId ?? current?.customer_id;
      if (
        !owner ||
        !(await tx.customer.findFirst({
          where: { id: owner, archived_at: null },
        }))
      )
        throw new BadRequestException('Active customer required.');
      const data = {
        plate_number: normalizePhPlate(dto.plate_number),
        ...specs(dto),
        make: dto.make.trim(),
        model: dto.model.trim(),
        year: dto.year,
      };
      if (!data.make || !data.model)
        throw new BadRequestException('Enter the make and model.');
      const match = await tx.vehicle.findUnique({
        where: { plate_number: data.plate_number },
      });
      if (match && match.id !== id)
        throw new ConflictException(
          'Plate already registered. Check archived records too.',
        );
      const vehicle = id
        ? await tx.vehicle.update({ where: { id }, data })
        : await tx.vehicle.create({
            data: { ...data, customer_id: owner, odometer: dto.odometer },
          });
      await audit(
        tx,
        actor,
        'vehicle',
        vehicle.id,
        id ? 'vehicle_updated' : 'vehicle_registered',
        { owner, plate: data.plate_number, previous: current?.plate_number },
      );
      return vehicle;
    });
  }

  @Post(':kind/:id/archive')
  async archive(
    @Req() req: Actor,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() dto: ArchiveDto,
  ) {
    const { userId, role } = req.user;
    const { action } = dto;
    if (!['customers', 'vehicles'].includes(kind))
      throw new NotFoundException();
    if (action !== 'request' && role !== Role.ADMIN)
      throw new ForbiddenException(
        'Only administrators can archive, decline or restore.',
      );
    const customer = kind === 'customers';
    const result = await this.db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const record = customer
        ? await tx.customer.findUnique({ where: { id } })
        : await tx.vehicle.findUnique({ where: { id } });
      if (!record) throw new NotFoundException();
      if (
        Boolean(record.archived_at) !== (action === 'restore') ||
        (action === 'decline' && !record.archive_request) ||
        (action === 'request' && record.archive_request)
      )
        throw new ConflictException(
          'Record changed. Refresh to review the latest status.',
        );
      if (action === 'archive' || action === 'request') {
        const open = await tx.appointment.findFirst({
          where: {
            ...(customer ? { customer_id: id } : { vehicle_id: id }),
            OR: [
              { status: 'confirmed' },
              { status: 'requested', start_at: { gt: new Date() } },
              { repair_job: { is: { status: active } } },
            ],
          },
          select: { id: true },
        });
        if (open)
          throw new ConflictException(
            'Resolve active appointments and repair jobs first.',
          );
      }
      const data = {
        archive_request: action === 'request' ? dto.reason.trim() : null,
        archive_requested_by: action === 'request' ? userId : null,
        archived_at: action === 'archive' ? new Date() : null,
      };
      if (customer) await tx.customer.update({ where: { id }, data });
      else await tx.vehicle.update({ where: { id }, data });
      await audit(
        tx,
        userId,
        customer ? 'customer' : 'vehicle',
        id,
        kind + '_' + action,
        {
          reason: dto.reason.trim(),
          request: record.archive_request,
          requestedBy: record.archive_requested_by,
        },
      );
      return data;
    });
    this.realtime.emit('users', 'directory_changed', id);
    return result;
  }
}
