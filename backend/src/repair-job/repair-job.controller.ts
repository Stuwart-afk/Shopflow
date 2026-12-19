import { FilesInterceptor } from '@nestjs/platform-express';
import { ReportFindingDto, ReviewFindingDto } from './findings.js';
import {
  UploadedFiles,
  UseInterceptors,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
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
  AddQualityInspectionCheckDto,
  CompleteDeliveryDto,
  CreateJobNoteDto,
  CreateRepairJobDto,
  UpdateQualityInspectionDto,
  SaveInspectionReportDto,
  UpdateRepairDocumentationDto,
  UpdateRepairStatusDto,
} from './dto/repair-job.dto.js';
import {
  CreateEstimateDto,
  DecideEstimateDto,
  DecideEstimateItemDto,
  SubmitEstimateDecisionsDto,
} from './dto/estimate.dto.js';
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
  listForStaff(@Req() req: any,@Query('customer') customer?:string,@Query('reviewJob') reviewJob?:string) {
    return this.jobs.listForStaff(req.user.userId,customer,reviewJob);
  }
  @Post(':id/findings')
  @Roles(Role.MECHANIC)
  @UseInterceptors(
    FilesInterceptor('photo', 3, {
      limits: { fileSize: 3 * 1024 * 1024, files: 3, fields: 8 },
    }),
  )
  reportFinding(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: ReportFindingDto,
    @UploadedFiles() files?: { buffer: Buffer }[],
  ) {
    return this.jobs.reportFinding(
      req.user.userId,
      id,
      dto,
      files?.map((f) => f.buffer) ?? [],
    );
  }

  @Patch(':id/findings/:fid')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR, Role.VEHICLE_INSPECTOR)
  reviewFinding(
    @Req() req: any,
    @Param('id') id: string,
    @Param('fid') fid: string,
    @Body() dto: ReviewFindingDto,
  ) {
    return this.jobs.reviewFinding(
      req.user.userId,
      id,
      fid,
      dto,
      req.user.role,
    );
  }

  @Get(':id/findings/:fid/photo')
  @Roles(
    Role.ADMIN,
    Role.SERVICE_ADVISOR,
    Role.CUSTOMER,
    Role.MECHANIC,
    Role.VEHICLE_INSPECTOR,
  )
  photo(
    @Query('index') index: string,
    @Req() req: any,
    @Param('id') id: string,
    @Param('fid') fid: string,
  ) {
    return this.jobs.findingPhoto(
      req.user.userId,
      req.user.role,
      id,
      fid,
      Number(index || 0),
    );
  }

  @Post(':id/completion-proposals')
  @Roles(Role.MECHANIC)
  proposeCompletion(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body: { at: string; note?: string },
  ) {
    return this.jobs.reviewTime(req.user.userId, id, {
      kind: 'propose',
      at: body.at,
      note: body.note,
    });
  }

  @Patch(':id/completion-estimate')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  reviewCompletion(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body: { proposalId: string; decision: string; feedback?: string },
  ) {
    return this.jobs.reviewTime(req.user.userId, id, {
      kind: 'review',
      proposalId: body.proposalId,
      decision: body.decision,
      feedback: body.feedback,
    });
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
  @Get('vehicle-history')
  @Roles(
    Role.ADMIN,
    Role.SERVICE_ADVISOR,
    Role.VEHICLE_INSPECTOR,
    Role.MECHANIC,
  )
  getVehicleHistory(
    @Query('vehicleId') vehicleId?: string,
    @Query('q') q?: string,
  ) {
    return this.jobs.getVehicleHistoryForStaff({ vehicleId, q });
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
  submitInspectionReport(@Req() req: any, @Param('id') id: string,@Body('updated_at') version?:string) {
    return this.jobs.submitInspectionReport(req.user.userId, id,version);
  }
  @Get(':id/quality-inspections/evidence/:checkId')
  @Roles(Role.MECHANIC, Role.ADMIN, Role.SERVICE_ADVISOR)
  getQcEvidence(@Req() req:any,@Param('id') id:string,@Param('checkId') checkId:string){
    return this.jobs.getQcEvidence(req.user.userId,req.user.role,id,checkId);
  }
  @Get(':id/quality-inspections')
  @Roles(Role.VEHICLE_INSPECTOR)
  getQualityInspectionContext(@Req() req: any, @Param('id') id: string) {
    return this.jobs.getQualityInspectionContext(req.user.userId, id);
  }
  @Post(':id/quality-inspections/start')
  @Roles(Role.VEHICLE_INSPECTOR)
  startQualityInspection(@Req() req: any, @Param('id') id: string) {
    return this.jobs.startQualityInspection(req.user.userId, id);
  }
  @Patch(':id/quality-inspections/:attemptId')
  @Roles(Role.VEHICLE_INSPECTOR)
  updateQualityInspection(
    @Req() req: any,
    @Param('id') id: string,
    @Param('attemptId') attemptId: string,
    @Body() dto: UpdateQualityInspectionDto,
  ) {
    return this.jobs.updateQualityInspection(
      req.user.userId,
      id,
      attemptId,
      dto,
    );
  }
  @Post(':id/quality-inspections/:attemptId/checks')
  @Roles(Role.VEHICLE_INSPECTOR)
  addQualityInspectionCheck(
    @Req() req: any,
    @Param('id') id: string,
    @Param('attemptId') attemptId: string,
    @Body() dto: AddQualityInspectionCheckDto,
  ) {
    return this.jobs.addQualityInspectionCheck(
      req.user.userId,
      id,
      attemptId,
      dto,
    );
  }
  @Post(':id/quality-inspections/:attemptId/submit')
  @Roles(Role.VEHICLE_INSPECTOR)
  submitQualityInspection(
    @Req() req: any,
    @Param('id') id: string,
    @Param('attemptId') attemptId: string,
    @Body('updated_at') version?:string,
  ) {
    return this.jobs.submitQualityInspection(req.user.userId, id, attemptId,version);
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
  completeDelivery(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: CompleteDeliveryDto,
  ) {
    return this.jobs.completeDelivery(req.user.userId, id, dto);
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
  @Post(':id/estimate/decisions')
  @Roles(Role.CUSTOMER)
  submitEstimateDecisions(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: SubmitEstimateDecisionsDto,
  ) {
    return this.jobs.submitEstimateDecisions(req.user.userId, id, dto);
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
