import { Type } from 'class-transformer';
import {
  IsArray,
  ValidateNested,
  ArrayMinSize,
  ArrayMaxSize,
} from 'class-validator';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class OperatingHourDto {
  @IsInt() @Min(0) @Max(6) day_of_week: number;
  @IsString() open_time: string;
  @IsString() close_time: string;
  @IsOptional() @IsBoolean() is_closed?: boolean;
  @IsInt() @Min(0) @Max(100) capacity: number;
}

export class ClosedDayDto {
  @IsDateString() date: string;
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
}

export class CalendarDto {
  @IsArray()
  @ArrayMinSize(7)
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => OperatingHourDto)
  hours: OperatingHourDto[];
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ClosedDayDto)
  closed: ClosedDayDto[];
  @IsBoolean() preview: boolean;
  @IsString() version: string;
}
