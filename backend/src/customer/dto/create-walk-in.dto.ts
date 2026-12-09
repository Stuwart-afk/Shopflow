import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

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
