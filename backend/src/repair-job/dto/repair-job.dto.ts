import {
  IsArray, ArrayMaxSize,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export const REPAIR_STATUSES = [
  'received',
  'inspection',
  'awaiting_approval',
  'scheduled',
  'in_progress',
  'completed_for_quality_check',
  'quality_check',
  'ready_for_pickup',
  'delivered',
  'on_hold',
  'cancelled',
];

export class CreateRepairJobDto {
  @IsUUID() appointment_id: string;
  @IsString() @IsNotEmpty() @MaxLength(2000) complaint: string;
  @IsOptional() @IsString() @MaxLength(300) odometer_reason?:string;
  @IsOptional() @IsInt() @Min(0) odometer_reading?: number;
  @IsOptional() @IsUUID() assigned_mechanic_id?: string;
}

export class UpdateRepairStatusDto {
  @IsIn(REPAIR_STATUSES) status: string;
  @IsOptional() @IsString() @MaxLength(5000) inspection_findings?: string;
  @IsOptional() @IsString() @MaxLength(5000) work_performed?: string;
  @IsOptional() @IsString() @MaxLength(5000) quality_check_notes?: string;
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class AssignRepairJobDto {
  @IsUUID() mechanic_id: string;
}

export class AssignInspectorDto {
  @IsUUID() inspector_id: string;
}

export const DELIVERY_RECIPIENT_TYPES = [
  'registered_customer',
  'authorized_representative',
];
export const DELIVERY_VERIFICATION_METHODS = [
  'government_id_sighted',
  'customer_account_match',
  'pickup_authorization',
  'other',
];

export class CompleteDeliveryDto {
  @IsIn(DELIVERY_RECIPIENT_TYPES) recipient_type: string;
  @IsString() @IsNotEmpty() @MaxLength(200) recipient_name: string;
  @IsOptional() @IsString() @MaxLength(120) recipient_relationship?: string;
  @IsIn(DELIVERY_VERIFICATION_METHODS) identity_verification_method: string;
  @IsBoolean() advisor_confirmed_identity: boolean;
}

export const INSPECTION_SEVERITIES = ['low', 'medium', 'high', 'critical'];
export const INSPECTION_SOURCES = ['requested_service', 'discovered_issue'];

export class InspectionFindingDto {
  @IsOptional() @IsUUID() id?: string;
  @IsString() @IsNotEmpty() @MaxLength(200) component: string;
  @IsString() @IsNotEmpty() @MaxLength(3000) description: string;
  @IsOptional() @IsString() @MaxLength(1000) result?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(3) @IsString({each:true}) @MaxLength(1600000,{each:true}) photos?:string[];
  @IsIn(INSPECTION_SEVERITIES) severity: string;
  @IsString() @IsNotEmpty() @MaxLength(2000) recommendation: string;
  @IsIn(INSPECTION_SOURCES) source: string;
}

export class SaveInspectionReportDto {
  @IsOptional() @IsString() @MaxLength(3000) no_issue_note?:string;
  @IsOptional() @IsString() updated_at?:string;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InspectionFindingDto)
  findings: InspectionFindingDto[];
}

export class QualityInspectionCheckResultDto {
  @IsOptional() @IsArray() @ArrayMaxSize(3) @IsString({each:true}) @MaxLength(1600000,{each:true}) photos?:string[];
  @IsUUID() id: string;
  @IsOptional() @IsIn(['pass', 'fail']) result?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsString() @MaxLength(2000) failure_reason?: string | null;
}

export class UpdateQualityInspectionDto {
  @IsOptional() @IsString() updated_at?:string;
  @IsOptional() @IsString() @MaxLength(5000) notes?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QualityInspectionCheckResultDto)
  checklist_items?: QualityInspectionCheckResultDto[];
}

export class AddQualityInspectionCheckDto {
  @IsString() @IsNotEmpty() @MaxLength(200) label: string;
  @IsOptional() @IsBoolean() is_required?: boolean;
}

export class RepairPartDto {
  @IsUUID() estimate_revision_item_id: string;
  @IsString() @IsNotEmpty() @MaxLength(200) part_name: string;
  @IsOptional() @IsString() @MaxLength(100) part_number?: string;
  @IsInt() @Min(1) quantity: number;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class RepairLaborDto {
  @IsUUID() estimate_revision_item_id: string;
  @IsString() @IsNotEmpty() @MaxLength(300) description: string;
  @IsInt() @Min(1) minutes_worked: number;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class UpdateRepairDocumentationDto {
  @IsOptional() @IsString() @MaxLength(5000) inspection_findings?: string;
  @IsOptional() @IsString() @MaxLength(5000) work_performed?: string;
  @IsOptional() @IsString() @MaxLength(5000) quality_check_notes?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RepairPartDto)
  parts_used?: RepairPartDto[];
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RepairLaborDto)
  labor_entries?: RepairLaborDto[];
}

export class CreateJobNoteDto {
  @IsString() @IsNotEmpty() @MaxLength(3000) note: string;
  @IsOptional() @IsIn(['customer', 'internal']) visibility?: string;
}
