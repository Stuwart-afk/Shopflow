import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../auth/enums/role.enum.js';
import {
  AssignInspectorDto,
  AssignRepairJobDto,
  CreateJobNoteDto,
  CreateRepairJobDto,
  SaveInspectionReportDto,
  UpdateRepairDocumentationDto,
  UpdateRepairStatusDto,
} from './dto/repair-job.dto.js';
import { CreateEstimateDto, DecideEstimateDto, DecideEstimateItemDto } from './dto/estimate.dto.js';
import { RepairJobService } from './repair-job.service.js';

@Controller('repair-jobs')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RepairJobController {
  constructor(private readonly jobs: RepairJobService) {}
  @Post()
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  create(@Req() req: any, @Body() dto: CreateRepairJobDto) {
    return this.jobs.create(req.user.userId, dto);
  }
  @Get()
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  listForStaff() {
    return this.jobs.listForStaff();
  }
  @Get('mechanics')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  listMechanics() {
    return this.jobs.listMechanics();
  }
  @Get('inspectors')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  listInspectors() {
    return this.jobs.listInspectors();
  }
  @Get('me')
  @Roles(Role.CUSTOMER)
  listMine(@Req() req: any) {
    return this.jobs.listForCustomer(req.user.userId);
  }
  @Get('me/:id')
  @Roles(Role.CUSTOMER)
  getMine(@Req() req: any, @Param('id') id: string) {
    return this.jobs.getForCustomer(req.user.userId, id);
  }
  @Get('assigned')
  @Roles(Role.MECHANIC)
  listAssigned(@Req() req: any) {
    return this.jobs.listAssigned(req.user.userId);
  }
  @Get('inspector-assigned')
  @Roles(Role.VEHICLE_INSPECTOR)
  listInspectorAssigned(@Req() req: any) {
    return this.jobs.listInspectorAssigned(req.user.userId);
  }
  @Patch(':id/assign-inspector')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  assignInspector(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: AssignInspectorDto,
  ) {
    return this.jobs.assignInspector(req.user.userId, id, dto);
  }
  @Get(':id/inspection-report')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR, Role.VEHICLE_INSPECTOR)
  getInspectionReport(@Req() req: any, @Param('id') id: string) {
    return this.jobs.getInspectionReport(req.user.userId, req.user.role, id);
  }
  @Post(':id/inspection-report')
  @Roles(Role.VEHICLE_INSPECTOR)
  createInspectionReport(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: SaveInspectionReportDto,
  ) {
    return this.jobs.createInspectionReport(req.user.userId, id, dto);
  }
  @Patch(':id/inspection-report')
  @Roles(Role.VEHICLE_INSPECTOR)
  updateInspectionReport(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: SaveInspectionReportDto,
  ) {
    return this.jobs.updateInspectionReport(req.user.userId, id, dto);
  }
  @Post(':id/inspection-report/submit')
  @Roles(Role.VEHICLE_INSPECTOR)
  submitInspectionReport(@Req() req: any, @Param('id') id: string) {
    return this.jobs.submitInspectionReport(req.user.userId, id);
  }
  @Patch(':id/assign')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  assign(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: AssignRepairJobDto,
  ) {
    return this.jobs.assign(req.user.userId, id, dto);
  }
  @Post(':id/check-in')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  checkIn(@Req() req: any, @Param('id') id: string) {
    return this.jobs.checkIn(req.user.userId, id);
  }
  @Post(':id/complete-delivery')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  completeDelivery(@Req() req: any, @Param('id') id: string) {
    return this.jobs.completeDelivery(req.user.userId, id);
  }
  @Post(':id/estimate')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  createEstimate(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: CreateEstimateDto,
  ) {
    return this.jobs.createEstimate(req.user.userId, id, dto);
  }
  @Post(':id/estimate/decision')
  @Roles(Role.CUSTOMER)
  decideEstimate(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: DecideEstimateDto,
  ) {
    return this.jobs.decideEstimate(req.user.userId, id, dto);
  }
  @Post(':id/estimate/item-decision')
  @Roles(Role.CUSTOMER)
  decideEstimateItem(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: DecideEstimateItemDto,
  ) {
    return this.jobs.decideEstimateItem(req.user.userId, id, dto);
  }
  @Patch(':id/status')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR, Role.MECHANIC)
  updateStatus(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdateRepairStatusDto,
  ) {
    return this.jobs.updateStatus(req.user.userId, req.user.role, id, dto);
  }
  @Patch(':id/documentation')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR, Role.MECHANIC)
  updateDocumentation(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdateRepairDocumentationDto,
  ) {
    return this.jobs.updateDocumentation(
      req.user.userId,
      req.user.role,
      id,
      dto,
    );
  }
  @Post(':id/notes')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR, Role.MECHANIC)
  addNote(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: CreateJobNoteDto,
  ) {
    return this.jobs.addNote(req.user.userId, req.user.role, id, dto);
  }
}
