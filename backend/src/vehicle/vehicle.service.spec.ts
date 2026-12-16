import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { VehicleService } from './vehicle.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('VehicleService', () => {
  let service: VehicleService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      vehicle: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [VehicleService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<VehicleService>(VehicleService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('normalizes plate_number before uniqueness check and persistence', async () => {
    prisma.vehicle.findUnique.mockResolvedValue(null);
    prisma.vehicle.create.mockResolvedValue({
      id: 'veh-1',
      plate_number: 'NCS-3463',
    });

    const created = await service.createVehicle('cust-1', {
      plate_number: ' ncs 3463 ',
      make: 'Toyota',
      model: 'Vios',
      year: 2023,
    });

    expect(prisma.vehicle.findUnique).toHaveBeenCalledWith({
      where: { plate_number: 'NCS-3463' },
    });
    expect(prisma.vehicle.create).toHaveBeenCalledWith({
      data: {
        customer_id: 'cust-1',
        plate_number: 'NCS-3463',
        make: 'Toyota',
        model: 'Vios',
        year: 2023,
      },
    });
    expect(created.plate_number).toBe('NCS-3463');
  });
});
