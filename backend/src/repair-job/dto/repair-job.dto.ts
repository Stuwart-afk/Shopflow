import { IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

export const REPAIR_STATUSES = ['received', 'inspection', 'awaiting_approval', 'scheduled', 'in_progress', 'quality_check', 'ready_for_pickup', 'delivered', 'on_hold', 'cancelled'];

export class CreateRepairJobDto {
  @IsUUID()
  appointment_id: string;
  @IsString()
  @MaxLength(2000)
  complaint: string;
  @IsOptional()
  @IsInt()
  @Min(0)
  odometer_reading?: number;
  @IsOptional()
  @IsUUID()
  assigned_mechanic_id?: string;
}

export class UpdateRepairStatusDto {
  @IsIn(REPAIR_STATUSES)
  status: string;
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  inspection_findings?: string;
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  work_performed?: string;
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  quality_check_notes?: string;
}

export class AssignRepairJobDto {
  @IsUUID()
  mechanic_id: string;
}

export class CreateJobNoteDto {
  @IsString()
  @MaxLength(3000)
  note: string;
  @IsOptional()
  @IsIn(['customer', 'internal'])
  visibility?: string;
}
