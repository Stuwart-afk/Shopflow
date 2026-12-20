import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
  IsObject,
} from 'class-validator';
export const ADMIN_ROLES = [
  'admin',
  'service_advisor',
  'mechanic',
  'vehicle_inspector',
  'customer',
] as const;
export class EmailDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email: string;
}
export class StaffDetails extends EmailDto {
  @IsString() @Matches(/\S/) @MaxLength(60) first_name: string;
  @IsString() @Matches(/\S/) @MaxLength(60) last_name: string;
  @IsOptional() @IsString() @MaxLength(60) middle_name?: string;
  @IsOptional() @IsString() @MaxLength(20) suffix?: string;
  @IsString()
  @Matches(/^(09|\+639)\d{9}$/, {
    message: 'Enter a mobile number starting with 09 or +639.',
  })
  phone: string;
  @IsOptional() @IsString() @MaxLength(65000) photo?: string | null;
}
export class ApprovalDto {
  @IsOptional() @IsBoolean() confirm_admin?: boolean;
  @IsOptional() @IsString() @MaxLength(256) admin_password?: string;
}
export class CreateStaffAccountDto extends ApprovalDto {
  @IsObject() @ValidateNested() @Type(() => StaffDetails) profile: StaffDetails;
  @IsIn(ADMIN_ROLES.slice(0, 4)) role: Exclude<
    (typeof ADMIN_ROLES)[number],
    'customer'
  >;
}
export class UpdateUserDto extends ApprovalDto {
  @IsOptional() @IsIn(ADMIN_ROLES) role?: (typeof ADMIN_ROLES)[number];
  @IsOptional() @IsBoolean() is_active?: boolean;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => StaffDetails)
  profile?: StaffDetails;
}
export class ActivateStaffDto extends EmailDto {
  @IsString() @Matches(/^[a-fA-F0-9]{16}$/) code: string;
  @IsString() @MinLength(8) @MaxLength(72) @Matches(/\S/) password: string;
}
export class InvitationDto extends ApprovalDto {
  @IsIn(['resend', 'cancel']) action: 'resend' | 'cancel';
}
