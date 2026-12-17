import {specs} from '../profile-fields.js';
import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateVehicleDto } from './dto/create-vehicle.dto.js';
import { normalizePhPlate } from './plate-number.js';

@Injectable()
export class VehicleService {
  constructor(private readonly prisma: PrismaService) {}

  async createVehicle(
    customerId: string,
    dto: CreateVehicleDto,
    image?: Uint8Array<ArrayBuffer> | null,
  ) {
    const plateNumber = normalizePhPlate(dto.plate_number);
    const existingPlate = await this.prisma.vehicle.findUnique({
      where: { plate_number: plateNumber },
    });

    if (existingPlate) {
      throw new ConflictException(
        `Plate number ${plateNumber} is already registered`,
      );
    }

    const vehicle = await this.prisma.vehicle.create({
      data: {
        customer_id: customerId,
        plate_number: plateNumber,
        ...specs(dto),make: dto.make.trim(),
        model: dto.model.trim(),
        year: dto.year,
        ...(dto.odometer !== undefined ? { odometer: dto.odometer } : {}),
        ...(image
          ? { photo_version: randomUUID(), photo: { create: { image } } }
          : {}),
      },
    });

    return vehicle;
  }

  async getVehicleByCustomer(customerId: string) {
    const vehicle = await this.prisma.vehicle.findMany({
      where: { customer_id: customerId, archived_at:null,customer:{archived_at:null} },
      orderBy: { created_at: 'desc' },
    });

    return vehicle;
  }

  async getVehicleById(vehicleId: string, customerId: string) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: vehicleId },
    });

    if (!vehicle||vehicle.archived_at) {
      throw new NotFoundException('Vehicle not Found');
    }

    if (vehicle.customer_id !== customerId) {
      throw new ForbiddenException('You do not have access to this vehicle');
    }

    return vehicle;
  }
  async updateVehicle(
    vehicleId: string,
    customerId: string,
    dto: CreateVehicleDto,
    image?: Uint8Array<ArrayBuffer> | null,
  ) {
    const vehicle = await this.getVehicleById(vehicleId, customerId);
    const plateNumber = normalizePhPlate(dto.plate_number);

    if (plateNumber !== vehicle.plate_number) {
      const existingPlate = await this.prisma.vehicle.findUnique({
        where: { plate_number: plateNumber },
      });

      if (existingPlate) {
        throw new ConflictException(
          `Plate number ${plateNumber} is already registered`,
        );
      }
    }

    const updated = await this.prisma.vehicle.update({
      where: { id: vehicleId },
      data: {
        plate_number: plateNumber,
        ...specs(dto),make: dto.make.trim(),
        model: dto.model.trim(),
        year: dto.year,
        ...(image
          ? {
              photo_version: randomUUID(),
              photo: { upsert: { create: { image }, update: { image } } },
            }
          : dto.remove_photo === 'true' && vehicle.photo_version
            ? { photo_version: null, photo: { delete: true } }
            : {}),
      },
    });

    return updated;
  }

  async deleteVehicle(vehicleId: string, customerId: string) {
    await this.getVehicleById(vehicleId, customerId);

    if(await this.prisma.appointment.findFirst({where:{vehicle_id:vehicleId},select:{id:true}}))
       throw new ConflictException('This vehicle has service records. Contact the advisor about archiving it.');
    await this.prisma.vehicle.delete({
      where: { id: vehicleId },
    });

    return { message: 'Vehicle deleted successfully' };
  }
}
