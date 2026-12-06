import { IsArray, IsISO8601, IsOptional, IsString, IsUUID, MaxLength, ArrayMaxSize } from 'class-validator';

export class CreateAppointmentDto {
  @IsUUID()
  vehicle_id: string;

  @IsUUID()
  service_id: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  service_ids?: string[];

  @IsISO8601()
  start_at: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
