import {Identity} from '../../profile-fields.js';
import { IsEmail, IsString, IsOptional, MinLength } from 'class-validator';

export class CreateCustomerDto extends Identity {
    @IsOptional()
    @IsString()
    @MinLength(2)
    name?: string;

    @IsOptional()
    @IsEmail()
    email?: string;

    @IsOptional()
    @IsString()
    phone?: string;
}
