import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { UpsertServiceDto } from './dto/service.dto.js';

@Injectable()
export class ServiceCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async listActive() {
    return this.prisma.service.findMany({
      where: { is_active: true },
      orderBy: { name: 'asc' },
    });
  }

  async listAll() {
    return this.prisma.service.findMany({ orderBy: { name: 'asc' } });
  }

  create(dto: UpsertServiceDto) { return this.prisma.service.create({ data: dto }); }
  update(id: string, dto: UpsertServiceDto) { return this.prisma.service.update({ where: { id }, data: dto }); }
  deactivate(id: string) { return this.prisma.service.update({ where: { id }, data: { is_active: false } }); }
}
