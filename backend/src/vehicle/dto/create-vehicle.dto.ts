import {Specifications} from '../../profile-fields.js';
import { Type, Transform } from 'class-transformer';
import {
  IsOptional,
  IsIn,
  IsNumber,
  IsString,
  IsInt,
  Min,
  Max,
  Matches,
} from 'class-validator';
import {
  normalizePhPlate,
  PH_PLATE_ERROR_MESSAGE,
  PH_PLATE_REGEX,
} from '../plate-number.js';

export class CreateVehicleDto extends Specifications {
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? normalizePhPlate(value) : value,
  )
  @Matches(PH_PLATE_REGEX, {
    message: PH_PLATE_ERROR_MESSAGE,
  })
  plate_number: string;

  @IsString()
  make: string;

  @IsString()
  model: string;

  @IsOptional() @IsIn(['true', 'false']) remove_photo?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) odometer?: number;
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2030)
  year: number;
}
