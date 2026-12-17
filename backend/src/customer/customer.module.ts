import { Module } from '@nestjs/common';
import { CustomerController } from './customer.controller.js';
import { CustomerService } from './customer.service.js';

import {AuthModule} from '../auth/auth.module.js';
import {DirectoryController} from './directory.controller.js';
@Module({
  imports:[AuthModule],
  controllers: [CustomerController,DirectoryController],
  providers: [CustomerService],
})
export class CustomerModule {}
