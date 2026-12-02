import { Test, TestingModule } from '@nestjs/testing';
import { AdvisorService } from './advisor.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('AdvisorService', () => {
  let service: AdvisorService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [AdvisorService, { provide: PrismaService, useValue: {} }],
    }).compile();

    service = module.get<AdvisorService>(AdvisorService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
