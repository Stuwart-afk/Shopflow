import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class UpsertServiceDto {
  @IsString() @MaxLength(120) name: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsInt() @Min(15) estimated_duration_minutes: number;
  @IsOptional() @IsBoolean() is_active?: boolean;
}
