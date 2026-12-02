import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ServiceCatalogService } from './service.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../auth/enums/role.enum.js';
import { UpsertServiceDto } from './dto/service.dto.js';

@Controller('services')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ServiceController {
  constructor(private readonly serviceCatalog: ServiceCatalogService) {}

  @Get()
  @Roles(Role.CUSTOMER, Role.ADMIN, Role.SERVICE_ADVISOR)
  listActive() {
    return this.serviceCatalog.listActive();
  }

  @Get('all')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  listAll() {
    return this.serviceCatalog.listAll();
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: UpsertServiceDto) { return this.serviceCatalog.create(dto); }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Param('id') id: string, @Body() dto: UpsertServiceDto) { return this.serviceCatalog.update(id, dto); }

  @Patch(':id/deactivate')
  @Roles(Role.ADMIN)
  deactivate(@Param('id') id: string) { return this.serviceCatalog.deactivate(id); }
}
