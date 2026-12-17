import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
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

export const ESTIMATE_SOURCE_TYPES = [
  'requested_service',
  'inspection_finding',
  'documented_requirement',
] as const;

export class EstimateItemDto {
  @IsOptional()
  @IsUUID()
  catalog_service_id?: string;

  @IsOptional()
  @IsUUID()
  catalog_part_id?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  description: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsInt()
  @Min(0)
  unit_price: number;

  @IsIn(['labor', 'part'])
  item_type: 'labor' | 'part';

  @IsIn(ESTIMATE_SOURCE_TYPES)
  source_type: (typeof ESTIMATE_SOURCE_TYPES)[number];

  @IsOptional()
  @IsUUID()
  source_id?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  source_label: string;
}

export class CreateEstimateDto {
  @IsOptional() @IsUUID() finding_id?: string;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('all', { each: true })
  finding_ids?: string[];
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  description: string;

  @IsInt()
  @Min(0)
  labor_amount: number;

  @IsInt()
  @Min(0)
  parts_amount: number;

  @ValidateNested({ each: true })
  @Type(() => EstimateItemDto)
  items?: EstimateItemDto[];
}

export class DecideEstimateDto {
  @IsIn(['approved', 'rejected'])
  decision: 'approved' | 'rejected';
}

export const ESTIMATE_ITEM_DECISIONS = [
  'approved',
  'rejected',
  'deferred',
] as const;

export class DecideEstimateItemDto {
  @IsUUID()
  revision_item_id: string;

  @IsIn(ESTIMATE_ITEM_DECISIONS)
  decision: (typeof ESTIMATE_ITEM_DECISIONS)[number];
}

export class SubmitEstimateDecisionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DecideEstimateItemDto)
  decisions: DecideEstimateItemDto[];
}
