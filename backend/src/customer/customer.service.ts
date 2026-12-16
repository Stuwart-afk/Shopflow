import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateCustomerDto } from './dto/create-customer.dto.js';
import { CreateWalkInDto } from './dto/create-walk-in.dto.js';
import { normalizePhPlate } from '../vehicle/plate-number.js';

@Injectable()
export class CustomerService {
  constructor(private readonly prisma: PrismaService) {}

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
          ...(dto.name === undefined ? {} : { name: dto.name }),
          ...(dto.email === undefined ? {} : { email: dto.email }),
        },
        select: { id: true, name: true, email: true, role: true },
      });
      const profile = await tx.customer.update({
        where: { user_id: userId },
        data: dto.phone === undefined ? {} : { phone: dto.phone },
      });
      return { ...user, phone: profile.phone };
    });
  }

  async createWalkInCustomer(actorId: string, dto: CreateWalkInDto) {
    const email = dto.email.toLowerCase().trim();
    const plate = normalizePhPlate(dto.plate_number);
    const name = dto.name.trim();

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      include: { customer: true },
    });
    if (existingUser && existingUser.role !== 'customer') {
      throw new BadRequestException(
        'This email belongs to a staff account and cannot be used for a walk-in customer',
      );
    }

    const existingVehicle = await this.prisma.vehicle.findUnique({
      where: { plate_number: plate },
    });
    if (
      existingVehicle &&
      (!existingUser?.customer ||
        existingVehicle.customer_id !== existingUser.customer.id)
    ) {
      throw new ConflictException(
        `A vehicle with plate number ${plate} is already registered to another customer`,
      );
    }

    const tempHash = await bcrypt.hash(randomBytes(16).toString('hex'), 10);

    return this.prisma.$transaction(async (tx) => {
      let customerId = existingUser?.customer?.id;
      if (!customerId) {
        const user =
          existingUser ??
          (await tx.user.create({
            data: {
              name,
              email,
              password_hash: tempHash,
              role: 'customer',
            },
          }));
        const createdCustomer = await tx.customer.create({
          data: {
            user_id: user.id,
            phone: dto.phone?.trim() || null,
          },
        });
        customerId = createdCustomer.id;
      }

      const vehicle =
        existingVehicle ??
        (await tx.vehicle.create({
          data: {
            customer_id: customerId,
            plate_number: plate,
            make: dto.make.trim(),
            model: dto.model.trim(),
            year: dto.year,
          },
        }));

      const customer = await tx.customer.findUnique({
        where: { id: customerId },
        include: {
          user: { select: { id: true, name: true, email: true } },
          vehicles: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'walk_in_customer_created',
          entity_type: 'customer',
          entity_id: customerId,
          details: JSON.stringify({ name, email, plate_number: plate }),
        },
      });

      return { customer, vehicle };
    });
  }
}
