import { Type } from 'class-transformer';
import { IsIn, IsInt, IsString, MaxLength, Min, ValidateNested } from 'class-validator';

export class EstimateItemDto {
  @IsString()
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
}

export class CreateEstimateDto {
  @IsString()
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
