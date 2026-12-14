import {
  ArrayMaxSize,
  IsArray,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateStaffAppointmentDto {
  @IsUUID()
  customer_id: string;

  @IsUUID()
  vehicle_id: string;

  @IsUUID()
  service_id: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID(undefined, { each: true })
  service_ids?: string[];

  @IsISO8601()
  start_at: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
