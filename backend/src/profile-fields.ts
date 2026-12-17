import { BadRequestException } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
export class Identity {
  @IsOptional() @IsString() @MaxLength(60) first_name?: string;
  @IsOptional() @IsString() @MaxLength(60) middle_name?: string;
  @IsOptional() @IsString() @MaxLength(60) last_name?: string;
  @IsOptional() @IsString() @MaxLength(60) suffix?: string;
  @IsOptional() @IsString() @MaxLength(240) address?: string;
}
export class Specifications {
  @IsOptional() @IsString() @MaxLength(60) color?: string;
  @IsOptional() @IsString() @MaxLength(60) vehicle_type?: string;
  @IsOptional() @IsString() @MaxLength(60) fuel_type?: string;
  @IsOptional() @IsString() @MaxLength(60) transmission?: string;
  @IsOptional() @IsString() @MaxLength(60) variant?: string;
  @IsOptional() @IsString() @MaxLength(60) displacement?: string;
  @IsOptional() @IsString() @MaxLength(60) chassis_number?: string;
  @IsOptional() @IsString() @MaxLength(60) engine_number?: string;
}
export function identity(d: Identity) {
  const address = d.address?.trim();
  if (d.first_name === undefined && d.last_name === undefined) {
    if ('name' in d && d.name !== undefined)
      return {
        address,
        first_name: null,
        last_name: null,
        middle_name: null,
        suffix: null,
      };
    return { address };
  }
  const first_name = d.first_name?.trim(),
    last_name = d.last_name?.trim();
  if (!first_name || !last_name)
    throw new BadRequestException('First and last names are required.');
  return {
    first_name,
    last_name,
    middle_name: d.middle_name?.trim() || null,
    suffix: d.suffix?.trim() || null,
    address,
  };
}
export function displayName(d: Identity & { name?: string }) {
  const n = identity(d);
  return n.first_name
    ? [n.first_name, n.middle_name, n.last_name, n.suffix]
        .filter(Boolean)
        .join(' ')
    : d.name?.trim();
}
export function specs(d: Specifications & { make: string; model: string }) {
  const basic = [d.color, d.vehicle_type, d.fuel_type, d.transmission];
  if (basic.some((v) => v !== undefined) && basic.some((v) => !v?.trim()))
    throw new BadRequestException(
      'Complete color, vehicle type, fuel type and transmission.',
    );
  if (
    !d.make.trim() ||
    !d.model.trim() ||
    d.make.length > 80 ||
    d.model.length > 80
  )
    throw new BadRequestException('Enter a valid make and model.');
  return {
    color: d.color?.trim(),
    vehicle_type: d.vehicle_type?.trim(),
    fuel_type: d.fuel_type?.trim(),
    transmission: d.transmission?.trim(),
    variant: d.variant?.trim(),
    displacement: d.displacement?.trim(),
    chassis_number: d.chassis_number?.trim(),
    engine_number: d.engine_number?.trim(),
  };
}
