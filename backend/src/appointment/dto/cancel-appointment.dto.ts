import { IsString, MaxLength } from 'class-validator';

export class CancelAppointmentDto {
  @IsString()
  @MaxLength(1000)
  reason: string;
}
