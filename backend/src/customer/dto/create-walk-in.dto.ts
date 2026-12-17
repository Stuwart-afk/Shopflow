import { Identity } from '../../profile-fields.js';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsEmail,
  IsInt,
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

export class ContactDto extends Identity {
  @IsString()
  @Matches(/\S/)
  @MaxLength(243)
  name: string;

  @IsString()
  @MaxLength(40)
  @Matches(/^(?=(?:\D*\d){7,15}\D*$)\+?[0-9 ()-]+$/, {
    message: 'Enter a phone number with 7 to 15 digits.',
  })
  phone: string;
}

export class RegisterContactDto extends ContactDto {
  @IsEmail() email: string;
}
export class CreateWalkInDto extends RegisterContactDto {
  @IsOptional() @IsString() @MaxLength(60) color?: string;
  @IsOptional() @IsString() @MaxLength(60) vehicle_type?: string;
  @IsOptional() @IsString() @MaxLength(60) fuel_type?: string;
  @IsOptional() @IsString() @MaxLength(60) transmission?: string;
  @IsOptional() @IsString() @MaxLength(60) variant?: string;
  @IsOptional() @IsString() @MaxLength(60) displacement?: string;
  @IsOptional() @IsString() @MaxLength(60) chassis_number?: string;
  @IsOptional() @IsString() @MaxLength(60) engine_number?: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(32)
  @Transform(({ value }) =>
    typeof value === 'string' ? normalizePhPlate(value) : value,
  )
  @Matches(PH_PLATE_REGEX, { message: PH_PLATE_ERROR_MESSAGE })
  plate_number: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(80)
  make: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(80)
  model: string;

  @IsInt()
  @Min(1900)
  @Max(2030)
  year: number;
}
