import { FileInterceptor } from '@nestjs/platform-express';
import { evidence } from '../repair-job/findings.js';
import {
  Controller,
  UploadedFile,
  UseInterceptors,
  NotFoundException,
  ForbiddenException,
  UseGuards,
  Req,
  Body,
  Post,
  Get,
  Param,
  Put,
  Delete,
} from '@nestjs/common';
import { VehicleService } from './vehicle.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../auth/enums/role.enum.js';
import { CreateVehicleDto } from './dto/create-vehicle.dto.js';

@Controller('vehicle')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CUSTOMER)
export class VehicleController {
  constructor(
    private readonly vehicleService: VehicleService,
    private readonly prisma: PrismaService,
  ) {}

  private async getCustomerId(userId: string): Promise<string> {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
    });

    if (!customer||customer.archived_at) {
      throw new ForbiddenException(
        'You must have a customer profile to manage vehicles',
      );
    }

    return customer.id;
  }
  @Get()
  async getMyVehicles(@Req() req: any) {
    const customerId = await this.getCustomerId(req.user.userId);

    const vehicles = await this.vehicleService.getVehicleByCustomer(customerId);

    return {
      data: vehicles,
    };
  }
  @Get(':id/photo')
  @Roles(
    Role.CUSTOMER,
    Role.MECHANIC,
    Role.VEHICLE_INSPECTOR,
    Role.SERVICE_ADVISOR,
    Role.ADMIN,
  )
  async photo(@Req() req: any, @Param('id') id: string) {
    const { role, userId } = req.user;
    const allowed =
      role === Role.CUSTOMER
        ? { customer: { user_id: userId } }
        : role === Role.MECHANIC
          ? { repair_jobs: { some: { assigned_mechanic_id: userId } } }
          : role === Role.VEHICLE_INSPECTOR
            ? { repair_jobs: { some: { assigned_inspector_id: userId } } }
            : {};
    const photo = await this.prisma.vehiclePhoto.findFirst({
      where: { vehicle_id: id, vehicle: allowed },
    });
    if (!photo) throw new NotFoundException('Photo unavailable');
    return {
      uri:
        'data:image/jpeg;base64,' + Buffer.from(photo.image).toString('base64'),
    };
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 6 },
    }),
  )
  async createVehicle(
    @Req() req: any,
    @Body() dto: CreateVehicleDto,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    const customerId = await this.getCustomerId(req.user.userId);
    const vehicle = await this.vehicleService.createVehicle(
      customerId,
      dto,
      await evidence(file?.buffer, 'minor'),
    );

    return {
      message: 'Vehicle Successfully Created.',
      data: vehicle,
    };
  }

  @Get(':id')
  async getVehicle(@Req() req: any, @Param('id') id: string) {
    const customerId = await this.getCustomerId(req.user.userId);
    const vehicle = await this.vehicleService.getVehicleById(id, customerId);

    return {
      data: vehicle,
    };
  }

  @Put(':id')
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 6 },
    }),
  )
  async updateVehicle(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: CreateVehicleDto,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    const customerId = await this.getCustomerId(req.user.userId);
    const vehicle = await this.vehicleService.updateVehicle(
      id,
      customerId,
      dto,
      await evidence(file?.buffer, 'minor'),
    );

    return {
      message: 'Vehicle updated successfully',
      data: vehicle,
    };
  }

  @Delete(':id')
  async deleteVehicle(@Req() req: any, @Param('id') id: string) {
    const customerId = await this.getCustomerId(req.user.userId);
    const result = await this.vehicleService.deleteVehicle(id, customerId);

    return result;
  }
}
