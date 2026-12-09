import { IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';

export class RescheduleAppointmentDto {
  @IsISO8601()
  start_at: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
