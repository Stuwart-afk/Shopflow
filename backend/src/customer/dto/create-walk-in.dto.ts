import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  normalizePhPlate,
  PH_PLATE_ERROR_MESSAGE,
  PH_PLATE_REGEX,
} from '../../vehicle/plate-number.js';

export class CreateWalkInDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  @Transform(({ value }) =>
    typeof value === 'string' ? normalizePhPlate(value) : value,
  )
  @Matches(PH_PLATE_REGEX, { message: PH_PLATE_ERROR_MESSAGE })
  plate_number: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  make: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  model: string;

  @IsInt()
  @Min(1950)
  @Max(2035)
  year: number;
}
