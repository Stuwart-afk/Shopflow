import { Identity } from '../../profile-fields.js';
import {
  IsOptional,
  Matches,
  IsEmail,
  IsNotEmpty,
  IsString,
  MinLength,
} from 'class-validator';

export class RegisterDto extends Identity {
  @IsString()
  @IsNotEmpty()
  name: string;
  @IsOptional() @Matches(/^09[0-9]{9}$/) phone?: string;

  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;
}
