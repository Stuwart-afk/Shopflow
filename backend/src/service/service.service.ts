import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ChangePriceDto, UpsertCategoryDto, UpsertPartDto, UpsertServiceCatalogDto } from './dto/catalog.dto.js';

@Injectable()
export class ServiceCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  private serviceView(row: any) { return { ...row, labor_price: String(row.labor_price) }; }
  private partView(row: any) { return { ...row, unit_price: String(row.unit_price) }; }

  async listActive() {
    const rows = await this.prisma.service.findMany({
      where: { is_active: true, category: { is_active: true } },
      include: { category: true },
      orderBy: [{ category: { name: 'asc' } }, { name: 'asc' }],
    });
    return rows.map((row) => this.serviceView(row));
  }

  async listAll() {
    const rows = await this.prisma.service.findMany({ include: { category: true }, orderBy: { name: 'asc' } });
    return rows.map((row) => this.serviceView(row));
  }

  listActiveCategories() { return this.prisma.serviceCategory.findMany({ where: { is_active: true }, orderBy: { name: 'asc' } }); }
  listAllCategories() { return this.prisma.serviceCategory.findMany({ include: { _count: { select: { services: true } } }, orderBy: { name: 'asc' } }); }

  async createCategory(actorId: string, dto: UpsertCategoryDto) {
    const category = await this.prisma.serviceCategory.create({ data: { name: dto.name.trim(), description: dto.description?.trim() || null, is_active: dto.is_active ?? true } });
    await this.audit(actorId, 'catalog_category_created', 'service_category', category.id, category);
    return category;
  }

  async updateCategory(actorId: string, id: string, dto: UpsertCategoryDto) {
    const existing = await this.prisma.serviceCategory.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Service category not found');
    const category = await this.prisma.serviceCategory.update({ where: { id }, data: { name: dto.name.trim(), description: dto.description?.trim() || null, ...(dto.is_active === undefined ? {} : { is_active: dto.is_active }) } });
    await this.audit(actorId, 'catalog_category_updated', 'service_category', id, { before: existing, after: category });
    return category;
  }

  async createService(actorId: string, dto: UpsertServiceCatalogDto) {
    const category = await this.prisma.serviceCategory.findUnique({ where: { id: dto.category_id } });
    if (!category) throw new BadRequestException('Service category not found');
    if (!category.is_active) throw new BadRequestException('Services must belong to an active category');
    const result = await this.prisma.$transaction(async (tx) => {
      const service = await tx.service.create({ data: { name: dto.name.trim(), category_id: dto.category_id, description: dto.description?.trim() || null, labor_price: dto.labor_price, estimated_duration_minutes: dto.estimated_duration_minutes, image_url: dto.image_url?.trim() || null, is_active: dto.is_active ?? true }, include: { category: true } });
      await tx.servicePriceHistory.create({ data: { service_id: service.id, previous_price: '0.00', new_price: dto.labor_price, changed_by: actorId, reason: 'Initial catalog price', effective_at: new Date() } });
      await tx.auditLog.create({ data: { actor_id: actorId, action: 'catalog_service_created', entity_type: 'service', entity_id: service.id, details: JSON.stringify(service) } });
      return service;
    });
    return this.serviceView(result);
  }

  async updateService(actorId: string, id: string, dto: UpsertServiceCatalogDto, priceReason = 'Catalog service price updated') {
    const existing = await this.prisma.service.findUnique({ where: { id }, include: { category: true } });
    if (!existing) throw new NotFoundException('Service not found');
    const category = await this.prisma.serviceCategory.findUnique({ where: { id: dto.category_id } });
    if (!category) throw new BadRequestException('Service category not found');
    if (!category.is_active && (dto.is_active ?? existing.is_active)) throw new BadRequestException('An active service cannot belong to an inactive category');
    const priceChanged = String(existing.labor_price) !== dto.labor_price;
    const result = await this.prisma.$transaction(async (tx) => {
      const service = await tx.service.update({ where: { id }, data: { name: dto.name.trim(), category_id: dto.category_id, description: dto.description?.trim() || null, labor_price: dto.labor_price, estimated_duration_minutes: dto.estimated_duration_minutes, image_url: dto.image_url?.trim() || null, ...(dto.is_active === undefined ? {} : { is_active: dto.is_active }) }, include: { category: true } });
      if (priceChanged) await tx.servicePriceHistory.create({ data: { service_id: id, previous_price: existing.labor_price, new_price: dto.labor_price, changed_by: actorId, reason: priceReason, effective_at: new Date() } });
      await tx.auditLog.create({ data: { actor_id: actorId, action: priceChanged ? 'catalog_service_price_changed' : 'catalog_service_updated', entity_type: 'service', entity_id: id, details: JSON.stringify({ before: existing, after: service, price_changed: priceChanged }) } });
      return service;
    });
    return this.serviceView(result);
  }

  async listActiveParts() { const rows = await this.prisma.part.findMany({ where: { is_active: true }, orderBy: { name: 'asc' } }); return rows.map((row) => this.partView(row)); }
  async listAllParts() { const rows = await this.prisma.part.findMany({ orderBy: { name: 'asc' } }); return rows.map((row) => this.partView(row)); }

  async createPart(actorId: string, dto: UpsertPartDto) {
    const result = await this.prisma.$transaction(async (tx) => {
      const part = await tx.part.create({ data: { name: dto.name.trim(), description: dto.description?.trim() || null, part_number: dto.part_number?.trim() || null, unit_price: dto.unit_price, image_url: dto.image_url?.trim() || null, is_active: dto.is_active ?? true } });
      await tx.partPriceHistory.create({ data: { part_id: part.id, previous_price: '0.00', new_price: dto.unit_price, changed_by: actorId, reason: 'Initial catalog price', effective_at: new Date() } });
      await tx.auditLog.create({ data: { actor_id: actorId, action: 'catalog_part_created', entity_type: 'part', entity_id: part.id, details: JSON.stringify(part) } });
      return part;
    });
    return this.partView(result);
  }

  async updatePart(actorId: string, id: string, dto: UpsertPartDto) {
    const existing = await this.prisma.part.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Part not found');
    const priceChanged = String(existing.unit_price) !== dto.unit_price;
    const result = await this.prisma.$transaction(async (tx) => {
      const part = await tx.part.update({ where: { id }, data: { name: dto.name.trim(), description: dto.description?.trim() || null, part_number: dto.part_number?.trim() || null, unit_price: dto.unit_price, image_url: dto.image_url?.trim() || null, ...(dto.is_active === undefined ? {} : { is_active: dto.is_active }) } });
      if (priceChanged) await tx.partPriceHistory.create({ data: { part_id: id, previous_price: existing.unit_price, new_price: dto.unit_price, changed_by: actorId, reason: 'Catalog part price updated', effective_at: new Date() } });
      await tx.auditLog.create({ data: { actor_id: actorId, action: priceChanged ? 'catalog_part_price_changed' : 'catalog_part_updated', entity_type: 'part', entity_id: id, details: JSON.stringify({ before: existing, after: part, price_changed: priceChanged }) } });
      return part;
    });
    return this.partView(result);
  }

  servicePriceHistory(id: string) { return this.prisma.servicePriceHistory.findMany({ where: { service_id: id }, include: { actor: { select: { id: true, name: true, email: true } } }, orderBy: { created_at: 'desc' } }); }
  partPriceHistory(id: string) { return this.prisma.partPriceHistory.findMany({ where: { part_id: id }, include: { actor: { select: { id: true, name: true, email: true } } }, orderBy: { created_at: 'desc' } }); }

  async changeServicePrice(actorId: string, id: string, dto: ChangePriceDto) {
    const service = await this.prisma.service.findUnique({ where: { id } });
    if (!service) throw new NotFoundException('Service not found');
    return this.updateService(actorId, id, { name: service.name, category_id: service.category_id, description: service.description || undefined, labor_price: dto.price, estimated_duration_minutes: service.estimated_duration_minutes, image_url: service.image_url || undefined, is_active: service.is_active }, dto.reason);
  }

  async changePartPrice(actorId: string, id: string, dto: ChangePriceDto) {
    const part = await this.prisma.part.findUnique({ where: { id } });
    if (!part) throw new NotFoundException('Part not found');
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.part.update({ where: { id }, data: { unit_price: dto.price } });
      await tx.partPriceHistory.create({ data: { part_id: id, previous_price: part.unit_price, new_price: dto.price, changed_by: actorId, reason: dto.reason, effective_at: new Date() } });
      await tx.auditLog.create({ data: { actor_id: actorId, action: 'catalog_part_price_changed', entity_type: 'part', entity_id: id, details: JSON.stringify({ before: part, after: updated, reason: dto.reason }) } });
      return updated;
    });
    return this.partView(result);
  }

  async deactivateService(actorId: string, id: string) {
    const service = await this.prisma.service.findUnique({ where: { id } });
    if (!service) throw new NotFoundException('Service not found');
    return this.updateService(actorId, id, { name: service.name, category_id: service.category_id, description: service.description || undefined, labor_price: String(service.labor_price), estimated_duration_minutes: service.estimated_duration_minutes, image_url: service.image_url || undefined, is_active: false });
  }

  private audit(actorId: string, action: string, entityType: string, entityId: string, details: unknown) {
    return this.prisma.auditLog.create({ data: { actor_id: actorId, action, entity_type: entityType, entity_id: entityId, details: JSON.stringify(details) } });
  }
}
