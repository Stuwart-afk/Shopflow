import { IsEmail, IsString, IsOptional, MinLength } from 'class-validator';

export class CreateCustomerDto {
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
