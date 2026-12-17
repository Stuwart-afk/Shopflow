import {specs,identity,displayName} from '../profile-fields.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateCustomerDto } from './dto/create-customer.dto.js';
import { AuthService } from '../auth/auth.service.js';
import { lockSchedule } from '../appointment/scheduling.js';
import {
  CreateWalkInDto,
  RegisterContactDto,
} from './dto/create-walk-in.dto.js';
import { normalizePhPlate } from '../vehicle/plate-number.js';

@Injectable()
export class CustomerService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auth?: AuthService,
  ) {}

  async createCustomer(userId: string, dto: CreateCustomerDto) {
    const existingCustomer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
    });

    if (existingCustomer) {
      throw new ConflictException('This user already has a customer profile');
    }

    const customer = await this.prisma.customer.create({
      data: {
        user_id: userId,
        phone: dto.phone,
      },
    });

    return customer;
  }

  async getCustomerByUserId(userId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        vehicles: true,
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer profile not found');
    }

    return customer;
  }

  async getAllCustomers() {
    const customers = await this.prisma.customer.findMany({
      where: { archived_at: null },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        vehicles: { where: { archived_at: null } },
      },
      orderBy: {
        created_at: 'desc',
      },
    });

    return customers;
  }

  async updateCustomer(userId: string, dto: CreateCustomerDto) {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
      include: { user: true },
    });

    if (!customer) {
      throw new NotFoundException('Customer profile not found');
    }

    if (dto.email && dto.email !== customer.user.email) {
      const existing = await this.prisma.user.findUnique({
        where: { email: dto.email },
      });
      if (existing && existing.id !== userId)
        throw new ConflictException('Email already registered');
    }

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          ...(dto.name === undefined ? {} : { name: displayName(dto) }),
          ...(dto.email === undefined ? {} : { email: dto.email }),
        },
        select: { id: true, name: true, email: true, role: true },
      });
      const profile = await tx.customer.update({
        where: { user_id: userId },
        data: {...identity(dto),phone:dto.phone},
      });
      return { ...user,...identity(dto), phone: profile.phone };
    });
  }

  async createWalkInCustomer(
    actorId: string,
    dto: CreateWalkInDto | RegisterContactDto,
  ) {
    const email = dto.email.toLowerCase().trim();
    const vehicleData =
      'plate_number' in dto
        ? {
            plate_number: normalizePhPlate(dto.plate_number),
            ...specs(dto),make: dto.make.trim(),
            model: dto.model.trim(),
            year: dto.year,
          }
        : null;
    if (!dto.name?.trim() || !dto.phone?.trim() || !email)
      throw new BadRequestException('Name, email and phone are required.');
    const hash = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
    const result = await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      if (
        await tx.user.findFirst({
          where: { email: { equals: email, mode: 'insensitive' } },
        })
      )
        throw new ConflictException(
          'This email is already registered. Use the existing profile to add a vehicle or book a visit.',
        );
      if (
        vehicleData &&
        (await tx.vehicle.findUnique({
          where: { plate_number: vehicleData.plate_number },
        }))
      )
        throw new ConflictException(
          'Plate already registered. Look up the existing vehicle first.',
        );
      const customer = await tx.customer.create({
        data: {
          walk_in: true,
          activation_pending: true,
          ...identity(dto),phone: dto.phone.trim(),
          user: {
            create: {
              name: displayName(dto)!,
              email,
              password_hash: hash,
              role: 'customer',
            },
          },
          ...(vehicleData ? { vehicles: { create: vehicleData } } : {}),
        },
        include: {
          user: { select: { name: true, id: true, email: true } },
          vehicles: true,
        },
      });
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'walk_in_customer_created',
          entity_type: 'customer',
          entity_id: customer.id,
          details: JSON.stringify({ vehicle: customer.vehicles[0]?.id }),
        },
      });
      return { customer, vehicle: customer.vehicles[0] };
    });
    const activationSent = await this.auth
      ?.sendActivation(email)
      .catch(() => false);
    return { ...result, activationSent: !!activationSent };
  }
}
