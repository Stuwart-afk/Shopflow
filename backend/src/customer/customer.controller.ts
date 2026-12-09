import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
  Put,
} from '@nestjs/common';
import { CustomerService } from './customer.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../auth/enums/role.enum.js';
import { CreateCustomerDto } from './dto/create-customer.dto.js';
import { CreateWalkInDto } from './dto/create-walk-in.dto.js';

@Controller('customers')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CustomerController {
  constructor(private readonly customerService: CustomerService) {}

  @Post()
  @Roles(Role.CUSTOMER)
  async CreateCustomerDto(@Req() req: any, @Body() dto: CreateCustomerDto) {
    const userId = req.user.userId;
    const customer = await this.customerService.createCustomer(userId, dto);
    return {
      message: 'Customer profile created Successfully',
      data: customer,
    };
  }

  @Get('me')
  @Roles(Role.CUSTOMER)
  async getMyProfile(@Req() req: any) {
    const userId = req.user.userId;
    const customer = await this.customerService.getCustomerByUserId(userId);

    return {
      data: customer,
    };
  }

  @Get()
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  async getAllCustomers() {
    const customers = await this.customerService.getAllCustomers();
    return {
      data: customers,
    };
  }

  @Post('walk-in')
  @Roles(Role.ADMIN, Role.SERVICE_ADVISOR)
  async createWalkIn(@Req() req: any, @Body() dto: CreateWalkInDto) {
    return this.customerService.createWalkInCustomer(req.user.userId, dto);
  }

  @Put('me')
  @Roles(Role.CUSTOMER)
  async updateMyProfile(@Req() req: any, @Body() dto: CreateCustomerDto) {
    const userId = req.user.userId;
    const customer = await this.customerService.updateCustomer(userId, dto);

    return {
      message: 'Customer profile updated successfully',
      data: customer,
    };
  }
}
