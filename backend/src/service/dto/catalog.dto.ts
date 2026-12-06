import {
  IsBoolean,
  IsDecimal,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpsertCategoryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpsertServiceCatalogDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsUUID()
  category_id: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsDecimal({ decimal_digits: '0,2' })
  labor_price: string;

  @IsInt()
  @Min(15)
  @Max(1440)
  estimated_duration_minutes: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  image_url?: string;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpsertPartDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  part_number?: string;

  @IsDecimal({ decimal_digits: '0,2' })
  unit_price: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  image_url?: string;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class ChangePriceDto {
  @IsDecimal({ decimal_digits: '0,2' })
  price: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}
