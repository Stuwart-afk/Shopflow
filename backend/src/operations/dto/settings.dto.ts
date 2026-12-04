import { IsBoolean, IsDateString, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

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
