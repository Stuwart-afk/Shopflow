import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CustomerController } from './customer/customer.controller.js';
import { CustomerService } from './customer/customer.service.js';
import { CustomerModule } from './customer/customer.module.js';
import { VehicleController } from './vehicle/vehicle.controller.js';
import { VehicleService } from './vehicle/vehicle.service.js';
import { VehicleModule } from './vehicle/vehicle.module.js';
import { AdvisorController } from './advisor/advisor.controller.js';
import { AdvisorService } from './advisor/advisor.service.js';
import { AdvisorModule } from './advisor/advisor.module.js';
import { ServiceModule } from './service/service.module.js';
import { AppointmentModule } from './appointment/appointment.module.js';
import { RepairJobModule } from './repair-job/repair-job.module.js';
import { NotificationModule } from './notification/notification.module.js';
import { OperationsModule } from './operations/operations.module.js';
import { MonitoringModule } from './monitoring/monitoring.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    AuthModule,
    CustomerModule,
    VehicleModule,
    AdvisorModule,
    ServiceModule,
    AppointmentModule,
    RepairJobModule,
    NotificationModule,
    OperationsModule,
    MonitoringModule,
    RealtimeModule,
  ],
  controllers: [
    AppController,
    CustomerController,
    VehicleController, AdvisorController
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    AppService,
    CustomerService,
    VehicleService, AdvisorService
  ],
})
export class AppModule {}
