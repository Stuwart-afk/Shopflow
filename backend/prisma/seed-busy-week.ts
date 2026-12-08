import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as bcrypt from 'bcrypt';

/**
 * ShopFlow busy-week demo seeder.
 *
 * This file is intentionally separate from prisma/seed.ts.
 * It creates synthetic data only and does not delete existing records.
 * Run the normal catalog seed first so services and parts exist.
 *
 * Optional environment variables:
 *   BUSY_WEEK_START=2026-12-07       Monday in YYYY-MM-DD format
 *   BUSY_WEEK_DAYS=7                 Number of working days to generate
 *   BUSY_WEEK_CUSTOMERS=80           Synthetic customers
 *   BUSY_WEEK_APPOINTMENTS=120       Appointments, including cancelled ones
 *   BUSY_WEEK_RUN_ID=demo-2026-12-07 Stable label for one run
 */

const REPAIR_STATUSES = [
  'received',
  'inspection',
  'awaiting_approval',
  'scheduled',
  'in_progress',
  'completed_for_quality_check',
  'quality_check',
  'ready_for_pickup',
  'delivered',
  'on_hold',
] as const;

type RepairStatus = (typeof REPAIR_STATUSES)[number];

type EstimateSeedItem = {
  description: string;
  quantity: number;
  unit_price: number;
  item_type: 'labor' | 'part';
  source_type: 'requested_service' | 'inspection_finding';
  source_id: string;
  source_label: string;
  catalog_service_id?: string;
  catalog_part_id?: string;
  itemIndex: number;
};

const firstNames = [
  'Alex', 'Bianca', 'Carlos', 'Diana', 'Ethan', 'Fatima', 'Gabriel', 'Hannah',
  'Ivan', 'Julia', 'Ken', 'Lara', 'Marco', 'Nina', 'Owen', 'Patricia',
  'Quinn', 'Rafael', 'Sofia', 'Theo', 'Uma', 'Victor', 'Wendy', 'Xavier',
];

const lastNames = [
  'Santos', 'Reyes', 'Cruz', 'Garcia', 'Mendoza', 'Torres', 'Ramos',
  'Navarro', 'Castillo', 'Flores', 'Aquino', 'Bautista', 'Dela Cruz',
  'Domingo', 'Fernandez', 'Gonzales', 'Lim', 'Mercado', 'Rivera', 'Tan',
];

const vehicles = [
  ['Toyota', 'Vios', 2021],
  ['Toyota', 'Innova', 2020],
  ['Honda', 'Civic', 2022],
  ['Honda', 'CR-V', 2021],
  ['Mitsubishi', 'Montero Sport', 2019],
  ['Mitsubishi', 'Mirage', 2022],
  ['Nissan', 'Navara', 2020],
  ['Nissan', 'Terra', 2021],
  ['Ford', 'Everest', 2018],
  ['Suzuki', 'Ertiga', 2023],
  ['Hyundai', 'Accent', 2019],
  ['Kia', 'Seltos', 2022],
] as const;

const complaints = [
  'Routine preventive maintenance and oil change requested.',
  'Customer reports engine warning light and rough idle.',
  'Brake squeal and longer stopping distance reported.',
  'Vehicle pulls to one side and steering feels uneven.',
  'Air-conditioning is not cooling consistently.',
  'Battery is weak and vehicle sometimes needs a jump start.',
  'Customer reports vibration at highway speed.',
  'Transmission shifts roughly when the vehicle is warm.',
  'Customer requests a complete safety inspection before travel.',
  'Strange suspension noise over bumps.',
];

const inspectionComponents = [
  ['Braking system', 'Brake pad wear is visible and should be monitored.', 'Brake pads measured and hydraulic system checked.'],
  ['Engine system', 'Minor oil seepage observed around the upper engine area.', 'Engine scan completed and idle performance reviewed.'],
  ['Suspension', 'Front suspension bushings show signs of wear.', 'Suspension joints and shock absorbers inspected.'],
  ['Electrical system', 'Battery voltage is below the preferred service level.', 'Battery and charging voltage tested.'],
  ['Tires and wheels', 'Front tires show uneven wear across the tread.', 'Tire pressure, tread, and wheel alignment checked.'],
  ['Air conditioning', 'Cabin cooling performance is below normal.', 'Compressor operation and vent temperature checked.'],
] as const;

const qualityChecks = [
  'Customer complaint addressed',
  'Required service items completed',
  'Parts installed and fasteners checked',
  'Fluids and warning indicators checked',
  'Road-test or final operational check completed',
];

function envInt(name: string, fallback: number): number {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function startOfWeek(): Date {
  const configured = process.env.BUSY_WEEK_START;
  if (configured) {
    const date = new Date(`${configured}T00:00:00.000Z`);
    if (!Number.isNaN(date.getTime())) return date;
  }

  const now = new Date();
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = monday.getUTCDay();
  monday.setUTCDate(monday.getUTCDate() - (day === 0 ? 6 : day - 1));
  return monday;
}

function atDayTime(weekStart: Date, dayOffset: number, hour: number, minute: number): Date {
  const value = new Date(weekStart);
  value.setUTCDate(value.getUTCDate() + dayOffset);
  value.setUTCHours(hour, minute, 0, 0);
  return value;
}

function money(value: unknown): number {
  return Math.round(Number(value));
}

function pick<T>(items: readonly T[], index: number): T {
  return items[index % items.length];
}

function statusFor(index: number): RepairStatus {
  const distribution: RepairStatus[] = [
    'received', 'received', 'inspection', 'inspection', 'inspection',
    'awaiting_approval', 'awaiting_approval', 'scheduled',
    'in_progress', 'in_progress', 'in_progress', 'in_progress',
    'completed_for_quality_check', 'quality_check', 'quality_check',
    'ready_for_pickup', 'delivered', 'delivered', 'delivered', 'on_hold',
  ];
  return distribution[index % distribution.length];
}

function statusPath(status: RepairStatus): RepairStatus[] {
  const paths: Record<RepairStatus, RepairStatus[]> = {
    received: ['received'],
    inspection: ['received', 'inspection'],
    awaiting_approval: ['received', 'inspection', 'awaiting_approval'],
    scheduled: ['received', 'inspection', 'awaiting_approval', 'scheduled'],
    in_progress: ['received', 'inspection', 'awaiting_approval', 'scheduled', 'in_progress'],
    completed_for_quality_check: ['received', 'inspection', 'awaiting_approval', 'scheduled', 'in_progress', 'completed_for_quality_check'],
    quality_check: ['received', 'inspection', 'awaiting_approval', 'scheduled', 'in_progress', 'completed_for_quality_check', 'quality_check'],
    ready_for_pickup: ['received', 'inspection', 'awaiting_approval', 'scheduled', 'in_progress', 'completed_for_quality_check', 'quality_check', 'ready_for_pickup'],
    delivered: ['received', 'inspection', 'awaiting_approval', 'scheduled', 'in_progress', 'completed_for_quality_check', 'quality_check', 'ready_for_pickup', 'delivered'],
    on_hold: ['received', 'inspection', 'on_hold'],
  };
  return paths[status];
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  const runId = process.env.BUSY_WEEK_RUN_ID ?? `busy-${Date.now()}`;
  const days = envInt('BUSY_WEEK_DAYS', 7);
  const customerCount = envInt('BUSY_WEEK_CUSTOMERS', 80);
  const appointmentCount = envInt('BUSY_WEEK_APPOINTMENTS', 120);
  const weekStart = startOfWeek();
  const passwordHash = await bcrypt.hash('Demo12345!', 10);

  try {
    console.log(`Creating synthetic ShopFlow busy-week data: ${runId}`);
    console.log(`Week starts: ${weekStart.toISOString().slice(0, 10)}`);

    const admin = await prisma.user.findUnique({ where: { email: 'admin@admin.com' } });
    const advisor = await prisma.user.findUnique({ where: { email: 'advisor@advisor.com' } });
    if (!admin || !advisor) {
      throw new Error('Run the normal prisma/seed.ts first so admin@admin.com and advisor@advisor.com exist.');
    }

    const mechanics = [];
    for (let index = 0; index < 8; index += 1) {
      mechanics.push(await prisma.user.upsert({
        where: { email: `busy-mechanic-${index + 1}@shopflow.demo` },
        update: { is_active: true },
        create: {
          name: `Busy Week Mechanic ${index + 1}`,
          email: `busy-mechanic-${index + 1}@shopflow.demo`,
          password_hash: passwordHash,
          role: 'mechanic',
        },
      }));
    }

    const inspectors = [];
    for (let index = 0; index < 3; index += 1) {
      inspectors.push(await prisma.user.upsert({
        where: { email: `busy-inspector-${index + 1}@shopflow.demo` },
        update: { is_active: true },
        create: {
          name: `Busy Week Inspector ${index + 1}`,
          email: `busy-inspector-${index + 1}@shopflow.demo`,
          password_hash: passwordHash,
          role: 'inspector',
        },
      }));
    }

    const services = await prisma.service.findMany({ where: { is_active: true }, take: 100 });
    const parts = await prisma.part.findMany({ where: { is_active: true }, take: 100 });
    if (services.length < 3 || parts.length < 2) {
      throw new Error('Not enough catalog data. Run the normal prisma/seed.ts first so services and parts exist.');
    }

    const customers = [];
    const customerVehicles = [];
    for (let index = 0; index < customerCount; index += 1) {
      const firstName = pick(firstNames, index);
      const lastName = pick(lastNames, index * 3);
      const user = await prisma.user.upsert({
        where: { email: `demo${index + 1}@shopflow.demo` },
        update: { is_active: true },
        create: {
          name: `${firstName} ${lastName}`,
          email: `demo${index + 1}@shopflow.demo`,
          password_hash: passwordHash,
          role: 'customer',
        },
      });
      const customer = await prisma.customer.upsert({
        where: { user_id: user.id },
        update: { phone: `09${String(170000000 + index).slice(-9)}` },
        create: { user_id: user.id, phone: `09${String(170000000 + index).slice(-9)}` },
      });
      customers.push({ user, customer });

      const vehicleCount = index % 7 === 0 ? 2 : 1;
      for (let vehicleIndex = 0; vehicleIndex < vehicleCount; vehicleIndex += 1) {
        const vehicleSpec = pick(vehicles, index + vehicleIndex * 4);
        const vehicle = await prisma.vehicle.upsert({
          where: { plate_number: `BW${String(index + 1).padStart(3, '0')}${vehicleIndex + 1}` },
          update: {},
          create: {
            customer_id: customer.id,
            plate_number: `BW${String(index + 1).padStart(3, '0')}${vehicleIndex + 1}`,
            make: vehicleSpec[0],
            model: vehicleSpec[1],
            year: vehicleSpec[2] - (index % 4),
          },
        });
        customerVehicles.push({ customer, vehicle, user });
      }
    }

    let appointmentCreated = 0;
    let jobCreated = 0;
    let inspectionCreated = 0;
    let qualityCreated = 0;
    let delivered = 0;

    for (let index = 0; index < appointmentCount; index += 1) {
      const vehicleRecord = pick(customerVehicles, index * 7 + 2);
      const dayOffset = index % days;
      const slot = Math.floor(index / days);
      const startAt = atDayTime(weekStart, dayOffset, 7 + (slot % 10), (slot % 2) * 30);
      const endAt = new Date(startAt.getTime() + (45 + (index % 4) * 30) * 60_000);
      const primaryService = pick(services, index * 5 + 1);
      const extraServiceA = pick(services, index * 5 + 2);
      const extraServiceB = pick(services, index * 5 + 3);
      const selectedServiceIds = [...new Set([primaryService.id, extraServiceA.id, extraServiceB.id])];
      const isCancelled = index % 17 === 0;
      const isCompleted = !isCancelled && index % 5 === 0;
      const appointmentStatus = isCancelled ? 'cancelled' : isCompleted ? 'completed' : index % 3 === 0 ? 'confirmed' : 'requested';
      const appointment = await prisma.appointment.create({
        data: {
          customer_id: vehicleRecord.customer.id,
          vehicle_id: vehicleRecord.vehicle.id,
          service_id: primaryService.id,
          start_at: startAt,
          end_at: endAt,
          status: appointmentStatus,
          notes: `${runId} booking ${index + 1}: busy-week synthetic appointment.`,
          cancellation_reason: isCancelled ? 'Customer rescheduled during busy-week demo.' : undefined,
          created_at: new Date(startAt.getTime() - (2 + (index % 6)) * 86_400_000),
          services: {
            create: selectedServiceIds.map((serviceId, serviceIndex) => ({ service_id: serviceId, sort_order: serviceIndex })),
          },
        },
      });
      appointmentCreated += 1;

      if (isCancelled) continue;

      const status = statusFor(index);
      const mechanic = pick(mechanics, index);
      const inspector = pick(inspectors, index);
      const createdAt = new Date(startAt.getTime() - (1 + (index % 4)) * 86_400_000);
      const path = statusPath(status);
      const completedAt = ['completed_for_quality_check', 'quality_check', 'ready_for_pickup', 'delivered'].includes(status) ? new Date(startAt.getTime() + 4 * 86_400_000) : undefined;
      const deliveredAt = status === 'delivered' ? new Date(startAt.getTime() + 5 * 86_400_000) : undefined;

      const job = await prisma.repairJob.create({
        data: {
          job_number: `BW-${runId}-${String(index + 1).padStart(4, '0')}`,
          appointment_id: appointment.id,
          vehicle_id: vehicleRecord.vehicle.id,
          assigned_mechanic_id: mechanic.id,
          assigned_inspector_id: path.includes('inspection') ? inspector.id : undefined,
          status,
          complaint: pick(complaints, index),
          odometer_reading: 12000 + index * 173,
          inspection_findings: path.includes('inspection') ? 'Synthetic inspection findings recorded for the busy-week demonstration.' : undefined,
          work_performed: ['in_progress', 'completed_for_quality_check', 'quality_check', 'ready_for_pickup', 'delivered'].includes(status) ? 'Synthetic repair work completed for dashboard and workflow demonstration.' : undefined,
          quality_check_notes: ['quality_check', 'ready_for_pickup', 'delivered'].includes(status) ? 'Synthetic quality-control notes recorded.' : undefined,
          checked_in_at: createdAt,
          checked_in_by: advisor.id,
          work_started_at: ['in_progress', 'completed_for_quality_check', 'quality_check', 'ready_for_pickup', 'delivered'].includes(status) ? new Date(startAt.getTime() + 3 * 60 * 60_000) : undefined,
          completed_at: completedAt,
          delivered_at: deliveredAt,
          created_at: createdAt,
        },
      });
      jobCreated += 1;

      for (let pathIndex = 0; pathIndex < path.length; pathIndex += 1) {
        await prisma.jobStatusHistory.create({
          data: {
            repair_job_id: job.id,
            old_status: pathIndex === 0 ? null : path[pathIndex - 1],
            new_status: path[pathIndex],
            changed_by: pathIndex % 2 === 0 ? advisor.id : mechanic.id,
            changed_at: new Date(createdAt.getTime() + pathIndex * 4 * 60 * 60_000),
          },
        });
      }

      const laborItems: EstimateSeedItem[] = selectedServiceIds.slice(0, 2).map((serviceId, itemIndex) => ({
        description: `${services.find((service) => service.id === serviceId)?.name ?? 'Service'} labor`,
        quantity: 1,
        unit_price: money(services.find((service) => service.id === serviceId)?.labor_price ?? 0),
        item_type: 'labor',
        source_type: 'requested_service' as const,
        source_id: serviceId,
        source_label: 'Busy-week requested service',
        catalog_service_id: serviceId,
        itemIndex,
      }));
      const partItems: EstimateSeedItem[] = parts.slice(index % Math.max(1, parts.length - 1), (index % Math.max(1, parts.length - 1)) + 2).map((part, itemIndex) => ({
        description: part.name,
        quantity: 1 + (index % 2),
        unit_price: money(part.unit_price),
        item_type: 'part',
        source_type: 'inspection_finding' as const,
        source_id: part.id,
        source_label: 'Busy-week discovered requirement',
        catalog_part_id: part.id,
        itemIndex,
      }));
      const allItems = [...laborItems, ...partItems];
      const laborAmount = laborItems.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
      const partsAmount = partItems.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
      const estimateStatus = ['awaiting_approval', 'on_hold'].includes(status) ? 'sent' : status === 'received' || status === 'inspection' ? 'draft' : 'approved';
      const decisionAt = ['approved', 'rejected'].includes(estimateStatus) ? new Date(startAt.getTime() + 2 * 86_400_000) : undefined;

      const estimate = await prisma.repairEstimate.create({
        data: {
          repair_job_id: job.id,
          description: `Busy-week estimate for ${vehicleRecord.vehicle.make} ${vehicleRecord.vehicle.model}.`,
          labor_amount: laborAmount,
          parts_amount: partsAmount,
          total_amount: laborAmount + partsAmount,
          status: estimateStatus,
          customer_decision_at: decisionAt,
          created_at: new Date(createdAt.getTime() + 2 * 60 * 60_000),
          items: {
            create: allItems.map((item) => ({
              description: item.description,
              quantity: item.quantity,
              unit_price: item.unit_price,
              item_type: item.item_type,
              source_type: item.source_type,
              source_id: item.source_id,
              source_label: item.source_label,
              catalog_service_id: item.catalog_service_id,
              catalog_part_id: item.catalog_part_id,
            })),
          },
        },
      });

      const revision = await prisma.estimateRevision.create({
        data: {
          estimate_id: estimate.id,
          revision_number: 1,
          description: estimate.description,
          labor_amount: laborAmount,
          parts_amount: partsAmount,
          total_amount: laborAmount + partsAmount,
          status: estimateStatus,
          created_by: advisor.id,
          customer_decision_at: decisionAt,
          created_at: new Date(createdAt.getTime() + 3 * 60 * 60_000),
          items: {
            create: allItems.map((item) => ({
              description: item.description,
              quantity: item.quantity,
              unit_price: item.unit_price,
              item_type: item.item_type,
              source_type: item.source_type,
              source_id: item.source_id,
              source_label: item.source_label,
              catalog_service_id: item.catalog_service_id,
              catalog_part_id: item.catalog_part_id,
              decision: estimateStatus === 'approved' ? 'approved' : 'pending',
              decision_at: decisionAt,
            })),
          },
        },
        include: { items: true },
      });

      if (estimateStatus === 'approved') {
        for (const revisionItem of revision.items) {
          await prisma.estimateItemDecision.create({
            data: {
              revision_item_id: revisionItem.id,
              decision: 'approved',
              decided_by: vehicleRecord.user.id,
              decided_at: decisionAt ?? new Date(),
            },
          });
        }
      }

      if (path.includes('inspection')) {
        const report = await prisma.inspectionReport.create({
          data: {
            repair_job_id: job.id,
            status: ['inspection', 'on_hold'].includes(status) ? 'draft' : 'submitted',
            submitted_at: ['inspection', 'on_hold'].includes(status) ? undefined : new Date(startAt.getTime() + 1 * 86_400_000),
            submitted_by: ['inspection', 'on_hold'].includes(status) ? undefined : inspector.id,
          },
        });
        inspectionCreated += 1;
        const findingCount = 2 + (index % 3);
        for (let findingIndex = 0; findingIndex < findingCount; findingIndex += 1) {
          const component = pick(inspectionComponents, index + findingIndex);
          await prisma.inspectionFinding.create({
            data: {
              inspection_report_id: report.id,
              component: component[0],
              description: component[1],
              result: component[2],
              severity: findingIndex === 0 && index % 5 === 0 ? 'high' : findingIndex % 3 === 0 ? 'medium' : 'low',
              recommendation: 'Review the recommendation with the customer and include it in the estimate when applicable.',
              source: findingIndex % 2 === 0 ? 'discovered_issue' : 'requested_service',
            },
          });
        }
      }

      if (['completed_for_quality_check', 'quality_check', 'ready_for_pickup', 'delivered'].includes(status)) {
        const qualityStatus = status === 'completed_for_quality_check' ? 'draft' : 'submitted';
        const outcome = status === 'delivered' || status === 'ready_for_pickup' ? 'passed' : status === 'quality_check' ? (index % 4 === 0 ? 'failed' : 'passed') : undefined;
        const attempt = await prisma.qualityInspectionAttempt.create({
          data: {
            repair_job_id: job.id,
            estimate_revision_id: revision.id,
            inspector_id: inspector.id,
            submitted_by: qualityStatus === 'submitted' ? inspector.id : undefined,
            attempt_number: 1,
            status: qualityStatus,
            outcome,
            notes: 'Synthetic quality inspection generated for busy-week workflow demonstration.',
            started_at: new Date(startAt.getTime() + 4 * 86_400_000),
            submitted_at: qualityStatus === 'submitted' ? new Date(startAt.getTime() + 4 * 86_400_000 + 2 * 60 * 60_000) : undefined,
          },
        });
        qualityCreated += 1;
        for (let checkIndex = 0; checkIndex < qualityChecks.length; checkIndex += 1) {
          const failed = outcome === 'failed' && checkIndex === 2;
          await prisma.qualityInspectionCheck.create({
            data: {
              attempt_id: attempt.id,
              estimate_revision_item_id: revision.items[checkIndex % revision.items.length]?.id,
              label: qualityChecks[checkIndex],
              is_required: true,
              result: qualityStatus === 'draft' ? undefined : failed ? 'fail' : 'pass',
              notes: failed ? 'Synthetic failed check requiring rework.' : qualityStatus === 'draft' ? undefined : 'Synthetic check completed.',
              failure_reason: failed ? 'Fastener torque or final verification requires rework.' : undefined,
            },
          });
        }
      }

      if (['in_progress', 'completed_for_quality_check', 'quality_check', 'ready_for_pickup', 'delivered'].includes(status)) {
        for (let partIndex = 0; partIndex < 2; partIndex += 1) {
          const part = pick(parts, index + partIndex);
          await prisma.repairPartUsed.create({
            data: {
              repair_job_id: job.id,
              part_name: part.name,
              part_number: part.part_number,
              quantity: 1 + (index % 2),
              notes: `${runId} synthetic part usage`,
              estimate_revision_item_id: revision.items.find((item) => item.item_type === 'part')?.id,
              created_by: mechanic.id,
              created_at: new Date(startAt.getTime() + 3 * 86_400_000),
            },
          });
        }
        await prisma.repairLaborEntry.create({
          data: {
            repair_job_id: job.id,
            description: 'Synthetic documented repair labor',
            minutes_worked: 60 + (index % 4) * 30,
            notes: `${runId} synthetic labor entry`,
            estimate_revision_item_id: revision.items.find((item) => item.item_type === 'labor')?.id,
            created_by: mechanic.id,
            created_at: new Date(startAt.getTime() + 3 * 86_400_000),
          },
        });
      }

      await prisma.jobNote.create({
        data: {
          repair_job_id: job.id,
          author_id: advisor.id,
          note: `Busy-week demo note: customer communication and workflow activity recorded for ${vehicleRecord.vehicle.plate_number}.`,
          visibility: 'customer',
          created_at: new Date(createdAt.getTime() + 5 * 60 * 60_000),
        },
      });
      await prisma.jobNote.create({
        data: {
          repair_job_id: job.id,
          author_id: mechanic.id,
          note: 'Internal demo note: verify parts, labor, and quality checklist before delivery.',
          visibility: 'internal',
          created_at: new Date(createdAt.getTime() + 6 * 60 * 60_000),
        },
      });

      await prisma.notification.createMany({
        data: [
          { user_id: vehicleRecord.user.id, type: 'repair_update', message: `Busy-week update for ${job.job_number}: status is ${status}.`, created_at: new Date(createdAt.getTime() + 7 * 60 * 60_000) },
          { user_id: vehicleRecord.user.id, type: 'estimate_update', message: `Estimate update for ${job.job_number}: ${estimateStatus}.`, created_at: new Date(createdAt.getTime() + 8 * 60 * 60_000) },
        ],
      });

      if (status === 'delivered') {
        await prisma.vehicleDelivery.create({
          data: {
            repair_job_id: job.id,
            recipient_type: 'registered_customer',
            recipient_name: vehicleRecord.user.name,
            identity_verification_method: 'customer_account_match',
            identity_verified: true,
            delivered_by_id: advisor.id,
            delivered_at: deliveredAt,
            created_at: deliveredAt,
          },
        });
        delivered += 1;
      }
    }

    console.log('Busy-week seed complete.');
    console.log(JSON.stringify({
      runId,
      weekStart: weekStart.toISOString().slice(0, 10),
      customers: customers.length,
      vehicles: customerVehicles.length,
      appointments: appointmentCreated,
      repairJobs: jobCreated,
      inspectionReports: inspectionCreated,
      qualityInspections: qualityCreated,
      deliveries: delivered,
      demoLoginPassword: 'Demo12345!',
    }, null, 2));
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Busy-week seed failed:', error);
  process.exit(1);
});
