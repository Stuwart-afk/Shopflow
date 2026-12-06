import { IsBoolean, IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';

export const ADMIN_ROLES = ['admin', 'service_advisor', 'mechanic', 'vehicle_inspector', 'customer'] as const;

export class UpdateUserDto {
  @IsOptional()
  @IsIn(ADMIN_ROLES)
  role?: (typeof ADMIN_ROLES)[number];

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class CreateStaffAccountDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsIn(['admin', 'service_advisor', 'mechanic', 'vehicle_inspector'])
  role: 'admin' | 'service_advisor' | 'mechanic' | 'vehicle_inspector';
}
