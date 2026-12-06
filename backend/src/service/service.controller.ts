import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ServiceCatalogService } from './service.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../auth/enums/role.enum.js';
import { ChangePriceDto, UpsertCategoryDto, UpsertPartDto, UpsertServiceCatalogDto } from './dto/catalog.dto.js';

@Controller('services')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ServiceController {
  constructor(private readonly serviceCatalog: ServiceCatalogService) {}

  @Get('categories')
  @Roles(Role.CUSTOMER, Role.ADMIN, Role.SERVICE_ADVISOR)
  listActiveCategories() { return this.serviceCatalog.listActiveCategories(); }

  @Get('categories/all')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  listAllCategories() { return this.serviceCatalog.listAllCategories(); }

  @Post('categories')
  @Roles(Role.ADMIN)
  createCategory(@Req() req: any, @Body() dto: UpsertCategoryDto) { return this.serviceCatalog.createCategory(req.user.userId, dto); }

  @Patch('categories/:id')
  @Roles(Role.ADMIN)
  updateCategory(@Req() req: any, @Param('id') id: string, @Body() dto: UpsertCategoryDto) { return this.serviceCatalog.updateCategory(req.user.userId, id, dto); }

  @Get('parts')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR, Role.MECHANIC, Role.VEHICLE_INSPECTOR)
  listActiveParts() { return this.serviceCatalog.listActiveParts(); }

  @Get('parts/all')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  listAllParts() { return this.serviceCatalog.listAllParts(); }

  @Post('parts')
  @Roles(Role.ADMIN)
  createPart(@Req() req: any, @Body() dto: UpsertPartDto) { return this.serviceCatalog.createPart(req.user.userId, dto); }

  @Patch('parts/:id')
  @Roles(Role.ADMIN)
  updatePart(@Req() req: any, @Param('id') id: string, @Body() dto: UpsertPartDto) { return this.serviceCatalog.updatePart(req.user.userId, id, dto); }

  @Post('parts/:id/price')
  @Roles(Role.ADMIN)
  changePartPrice(@Req() req: any, @Param('id') id: string, @Body() dto: ChangePriceDto) { return this.serviceCatalog.changePartPrice(req.user.userId, id, dto); }

  @Get('parts/:id/price-history')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  partPriceHistory(@Param('id') id: string) { return this.serviceCatalog.partPriceHistory(id); }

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
  create(@Req() req: any, @Body() dto: UpsertServiceCatalogDto) { return this.serviceCatalog.createService(req.user.userId, dto); }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Req() req: any, @Param('id') id: string, @Body() dto: UpsertServiceCatalogDto) { return this.serviceCatalog.updateService(req.user.userId, id, dto); }

  @Patch(':id/deactivate')
  @Roles(Role.ADMIN)
  deactivate(@Req() req: any, @Param('id') id: string) { return this.serviceCatalog.deactivateService(req.user.userId, id); }

  @Post(':id/price')
  @Roles(Role.ADMIN)
  changePrice(@Req() req: any, @Param('id') id: string, @Body() dto: ChangePriceDto) { return this.serviceCatalog.changeServicePrice(req.user.userId, id, dto); }

  @Get(':id/price-history')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  priceHistory(@Param('id') id: string) { return this.serviceCatalog.servicePriceHistory(id); }
}
