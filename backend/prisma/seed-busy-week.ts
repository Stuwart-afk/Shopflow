import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as bcrypt from 'bcrypt';

/**
 * ShopFlow realistic busy-week demo seeder.
 *
 * Separate from prisma/seed.ts. Creates synthetic data without deleting existing records,
 * and strictly follows the real ShopFlow lifecycle:
 *   Appointment -> Check-in (received) -> Inspection (draft/submitted) ->
 *   Estimate (sent -> approved / partial) -> Repair (in_progress -> completed_for_quality_check) ->
 *   Quality Check (draft / failed rework / passed) -> Ready for Pickup -> Delivered.
 *
 * Run the normal catalog seed first so services, parts, admin, and advisor exist:
 *   npx prisma db seed
 *   npx tsx prisma/seed-busy-week.ts
 *
 * Optional environment variables:
 *   BUSY_WEEK_START=2026-12-07       Monday in YYYY-MM-DD format
 *   BUSY_WEEK_DAYS=7                 Number of working days to generate
 *   BUSY_WEEK_CUSTOMERS=80           Synthetic customers
 *   BUSY_WEEK_APPOINTMENTS=120       Appointments (includes cancelled & pending bookings)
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
  approved: boolean;
};

const firstNames = [
  'Alex',
  'Bianca',
  'Carlos',
  'Diana',
  'Ethan',
  'Fatima',
  'Gabriel',
  'Hannah',
  'Ivan',
  'Julia',
  'Ken',
  'Lara',
  'Marco',
  'Nina',
  'Owen',
  'Patricia',
  'Quinn',
  'Rafael',
  'Sofia',
  'Theo',
  'Uma',
  'Victor',
  'Wendy',
  'Xavier',
];

const lastNames = [
  'Santos',
  'Reyes',
  'Cruz',
  'Garcia',
  'Mendoza',
  'Torres',
  'Ramos',
  'Navarro',
  'Castillo',
  'Flores',
  'Aquino',
  'Bautista',
  'Dela Cruz',
  'Domingo',
  'Fernandez',
  'Gonzales',
  'Lim',
  'Mercado',
  'Rivera',
  'Tan',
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
  [
    'Braking system',
    'Brake pad wear is visible and should be replaced soon.',
    'Brake pads measured and hydraulic system checked.',
  ],
  [
    'Engine system',
    'Minor oil seepage observed around the upper engine area.',
    'Engine scan completed and idle performance reviewed.',
  ],
  [
    'Suspension',
    'Front suspension bushings show signs of wear.',
    'Suspension joints and shock absorbers inspected.',
  ],
  [
    'Electrical system',
    'Battery voltage is below the preferred service level.',
    'Battery and charging voltage tested.',
  ],
  [
    'Tires and wheels',
    'Front tires show uneven wear across the tread.',
    'Tire pressure, tread, and wheel alignment checked.',
  ],
  [
    'Air conditioning',
    'Cabin cooling performance is below normal.',
    'Compressor operation and vent temperature checked.',
  ],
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
  const monday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const day = monday.getUTCDay();
  monday.setUTCDate(monday.getUTCDate() - (day === 0 ? 6 : day - 1));
  return monday;
}

function atDayTime(
  baseDate: Date,
  dayOffset: number,
  hour: number,
  minute: number,
): Date {
  const value = new Date(baseDate);
  value.setUTCDate(value.getUTCDate() + dayOffset);
  value.setUTCHours(hour, minute, 0, 0);
  return value;
}

function clampPast(date: Date, maxTime: Date): Date {
  return date.getTime() > maxTime.getTime() ? new Date(maxTime) : date;
}

function money(value: unknown): number {
  return Math.round(Number(value));
}

function pick<T>(items: readonly T[], index: number): T {
  return items[index % items.length];
}

function statusFor(index: number): RepairStatus {
  const distribution: RepairStatus[] = [
    'received',
    'received',
    'inspection',
    'inspection',
    'inspection',
    'awaiting_approval',
    'awaiting_approval',
    'scheduled',
    'in_progress',
    'in_progress',
    'in_progress',
    'in_progress',
    'completed_for_quality_check',
    'quality_check',
    'quality_check',
    'ready_for_pickup',
    'delivered',
    'delivered',
    'delivered',
    'on_hold',
  ];
  return distribution[index % distribution.length];
}

function statusPath(status: RepairStatus): RepairStatus[] {
  const paths: Record<RepairStatus, RepairStatus[]> = {
    received: ['received'],
    inspection: ['received', 'inspection'],
    awaiting_approval: ['received', 'inspection', 'awaiting_approval'],
    scheduled: ['received', 'inspection', 'awaiting_approval', 'scheduled'],
    in_progress: [
      'received',
      'inspection',
      'awaiting_approval',
      'scheduled',
      'in_progress',
    ],
    completed_for_quality_check: [
      'received',
      'inspection',
      'awaiting_approval',
      'scheduled',
      'in_progress',
      'completed_for_quality_check',
    ],
    quality_check: [
      'received',
      'inspection',
      'awaiting_approval',
      'scheduled',
      'in_progress',
      'completed_for_quality_check',
      'quality_check',
    ],
    ready_for_pickup: [
      'received',
      'inspection',
      'awaiting_approval',
      'scheduled',
      'in_progress',
      'completed_for_quality_check',
      'quality_check',
      'ready_for_pickup',
    ],
    delivered: [
      'received',
      'inspection',
      'awaiting_approval',
      'scheduled',
      'in_progress',
      'completed_for_quality_check',
      'quality_check',
      'ready_for_pickup',
      'delivered',
    ],
    on_hold: ['received', 'inspection', 'awaiting_approval', 'on_hold'],
  };
  return paths[status];
}

function actorForStatus(
  step: RepairStatus,
  actors: {
    advisorId: string;
    mechanicId: string;
    inspectorId: string;
    customerUserId: string;
  },
): string {
  switch (step) {
    case 'received':
    case 'inspection':
    case 'awaiting_approval':
    case 'on_hold':
    case 'delivered':
      return actors.advisorId;
    case 'scheduled':
      return actors.customerUserId;
    case 'in_progress':
    case 'completed_for_quality_check':
      return actors.mechanicId;
    case 'quality_check':
    case 'ready_for_pickup':
      return actors.inspectorId;
  }
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  const runId = process.env.BUSY_WEEK_RUN_ID ?? `busy-${Date.now()}`;
  const days = envInt('BUSY_WEEK_DAYS', 7);
  const customerCount = envInt('BUSY_WEEK_CUSTOMERS', 80);
  const appointmentCount = envInt('BUSY_WEEK_APPOINTMENTS', 120);
  const weekStart = startOfWeek();
  const now = new Date();
  const year = now.getUTCFullYear();
  const passwordHash = await bcrypt.hash('Demo12345!', 10);

  try {
    console.log(`Creating realistic ShopFlow busy-week data: ${runId}`);
    console.log(`Week starts: ${weekStart.toISOString().slice(0, 10)}`);

    const admin = await prisma.user.findUnique({
      where: { email: 'admin@admin.com' },
    });
    const advisor = await prisma.user.findUnique({
      where: { email: 'advisor@advisor.com' },
    });
    if (!admin || !advisor) {
      throw new Error(
        'Run the normal prisma/seed.ts first so admin@admin.com and advisor@advisor.com exist.',
      );
    }

    const mechanics = [];
    for (let index = 0; index < 8; index += 1) {
      mechanics.push(
        await prisma.user.upsert({
          where: { email: `busy-mechanic-${index + 1}@shopflow.demo` },
          update: { is_active: true, role: 'mechanic' },
          create: {
            name: `Busy Week Mechanic ${index + 1}`,
            email: `busy-mechanic-${index + 1}@shopflow.demo`,
            password_hash: passwordHash,
            role: 'mechanic',
          },
        }),
      );
    }

    const inspectors = [];
    for (let index = 0; index < 3; index += 1) {
      inspectors.push(
        await prisma.user.upsert({
          where: { email: `busy-inspector-${index + 1}@shopflow.demo` },
          update: { is_active: true, role: 'vehicle_inspector' },
          create: {
            name: `Busy Week Inspector ${index + 1}`,
            email: `busy-inspector-${index + 1}@shopflow.demo`,
            password_hash: passwordHash,
            role: 'vehicle_inspector',
          },
        }),
      );
    }

    const services = await prisma.service.findMany({
      where: { is_active: true },
      take: 100,
    });
    const parts = await prisma.part.findMany({
      where: { is_active: true },
      take: 100,
    });
    if (services.length < 3 || parts.length < 2) {
      throw new Error(
        'Not enough catalog data. Run the normal prisma/seed.ts first so services and parts exist.',
      );
    }

    // Continue sequential SF-YYYY-XXXX job numbering cleanly.
    const existingSfJobs = await prisma.repairJob.findMany({
      where: { job_number: { startsWith: `SF-${year}-` } },
      select: { job_number: true },
    });
    let nextJobSeq =
      existingSfJobs.reduce((max, row) => {
        const seq = Number.parseInt(row.job_number.split('-')[2] ?? '0', 10);
        return Number.isFinite(seq) && seq > max ? seq : max;
      }, 0) + 1;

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
        create: {
          user_id: user.id,
          phone: `09${String(170000000 + index).slice(-9)}`,
        },
      });
      customers.push({ user, customer });

      const vehicleCount = index % 7 === 0 ? 2 : 1;
      for (
        let vehicleIndex = 0;
        vehicleIndex < vehicleCount;
        vehicleIndex += 1
      ) {
        const vehicleSpec = pick(vehicles, index + vehicleIndex * 4);
        const vehicle = await prisma.vehicle.upsert({
          where: {
            plate_number: `BW${String(index + 1).padStart(3, '0')}${vehicleIndex + 1}`,
          },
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
      const slot = Math.floor(index / days);
      const primaryService = pick(services, index * 5 + 1);
      const extraServiceA = pick(services, index * 5 + 2);
      const extraServiceB = pick(services, index * 5 + 3);
      const selectedServiceIds = [
        ...new Set([primaryService.id, extraServiceA.id, extraServiceB.id]),
      ];

      const isCancelled = index % 17 === 0;
      const isUpcomingBooking = !isCancelled && index % 11 === 0;
      const status = statusFor(index);

      // Anchor finished jobs in the past (earlier in the week or <= now),
      // and active / upcoming bookings near today.
      let startAt: Date;
      if (status === 'delivered' || status === 'ready_for_pickup') {
        const pastOffset = -1 - (index % 5);
        startAt = atDayTime(now, pastOffset, 8 + (slot % 7), (slot % 2) * 30);
      } else if (isUpcomingBooking) {
        const futureOffset = 1 + (index % 4);
        startAt = atDayTime(now, futureOffset, 8 + (slot % 8), (slot % 2) * 30);
      } else {
        const dayOffset = index % days;
        startAt = clampPast(
          atDayTime(weekStart, dayOffset, 7 + (slot % 10), (slot % 2) * 30),
          now,
        );
      }
      const endAt = new Date(
        startAt.getTime() + (45 + (index % 4) * 30) * 60_000,
      );

      const appointmentStatus = isCancelled
        ? 'cancelled'
        : isUpcomingBooking
          ? index % 2 === 0
            ? 'confirmed'
            : 'requested'
          : status === 'delivered'
            ? 'completed'
            : 'checked_in';

      const bookedAt = new Date(
        startAt.getTime() - (2 + (index % 4)) * 86_400_000,
      );
      const appointment = await prisma.appointment.create({
        data: {
          customer_id: vehicleRecord.customer.id,
          vehicle_id: vehicleRecord.vehicle.id,
          service_id: primaryService.id,
          start_at: startAt,
          end_at: endAt,
          status: appointmentStatus,
          notes: `${runId} booking ${index + 1}: busy-week synthetic appointment.`,
          cancellation_reason: isCancelled
            ? 'Customer rescheduled during busy-week demo.'
            : undefined,
          created_at: bookedAt,
          services: {
            create: selectedServiceIds.map((serviceId, serviceIndex) => ({
              service_id: serviceId,
              sort_order: serviceIndex,
            })),
          },
        },
      });
      appointmentCreated += 1;

      if (isCancelled || isUpcomingBooking) continue;

      const mechanic = pick(mechanics, index);
      const inspector = pick(inspectors, index);
      const path = statusPath(status);

      const hasInspector = path.includes('inspection');
      const hasSubmittedInspection = path.some((s) =>
        [
          'awaiting_approval',
          'scheduled',
          'in_progress',
          'completed_for_quality_check',
          'quality_check',
          'ready_for_pickup',
          'delivered',
          'on_hold',
        ].includes(s),
      );
      const hasEstimate = hasSubmittedInspection;
      const hasApprovedEstimate = path.some((s) =>
        [
          'scheduled',
          'in_progress',
          'completed_for_quality_check',
          'quality_check',
          'ready_for_pickup',
          'delivered',
        ].includes(s),
      );
      const hasMechanic = hasApprovedEstimate;
      const hasStartedWork = path.includes('in_progress');
      const hasPassedQc = path.includes('ready_for_pickup');
      const isDelivered = status === 'delivered';

      const checkedInAt = clampPast(
        new Date(startAt.getTime() + 10 * 60_000),
        now,
      );
      const inspectionSubmittedAt = hasSubmittedInspection
        ? clampPast(new Date(checkedInAt.getTime() + 45 * 60_000), now)
        : undefined;
      const estimateSentAt = hasEstimate
        ? clampPast(
            new Date(
              (inspectionSubmittedAt ?? checkedInAt).getTime() + 20 * 60_000,
            ),
            now,
          )
        : undefined;
      const decisionAt = hasApprovedEstimate
        ? clampPast(
            new Date((estimateSentAt ?? checkedInAt).getTime() + 30 * 60_000),
            now,
          )
        : undefined;
      const workStartedAt = hasStartedWork
        ? clampPast(
            new Date((decisionAt ?? checkedInAt).getTime() + 30 * 60_000),
            now,
          )
        : undefined;
      const completedAt = hasPassedQc
        ? clampPast(
            new Date(
              (workStartedAt ?? checkedInAt).getTime() + 3 * 60 * 60_000,
            ),
            now,
          )
        : undefined;
      const deliveredAt = isDelivered
        ? clampPast(new Date((completedAt ?? now).getTime() + 60 * 60_000), now)
        : undefined;

      const jobNumber = `SF-${year}-${String(nextJobSeq++).padStart(4, '0')}`;
      const job = await prisma.repairJob.create({
        data: {
          job_number: jobNumber,
          appointment_id: appointment.id,
          vehicle_id: vehicleRecord.vehicle.id,
          assigned_mechanic_id: hasMechanic ? mechanic.id : undefined,
          assigned_inspector_id: hasInspector ? inspector.id : undefined,
          status,
          complaint: pick(complaints, index),
          odometer_reading: 12000 + index * 173,
          inspection_findings: hasSubmittedInspection
            ? 'Initial multi-point inspection completed and submitted.'
            : undefined,
          work_performed: hasStartedWork
            ? 'Approved repair scope executed according to ShopFlow checklist.'
            : undefined,
          quality_check_notes: hasPassedQc
            ? 'Final quality control checks passed.'
            : undefined,
          checked_in_at: checkedInAt,
          checked_in_by: advisor.id,
          work_started_at: workStartedAt,
          completed_at: completedAt,
          delivered_at: deliveredAt,
          created_at: checkedInAt,
        },
      });
      jobCreated += 1;

      // Record exact stage-by-stage status history with the real actor for each transition.
      for (let pathIndex = 0; pathIndex < path.length; pathIndex += 1) {
        const step = path[pathIndex];
        const stepTime = clampPast(
          new Date(checkedInAt.getTime() + pathIndex * 35 * 60_000),
          now,
        );
        await prisma.jobStatusHistory.create({
          data: {
            repair_job_id: job.id,
            old_status: pathIndex === 0 ? null : path[pathIndex - 1],
            new_status: step,
            changed_by: actorForStatus(step, {
              advisorId: advisor.id,
              mechanicId: mechanic.id,
              inspectorId: inspector.id,
              customerUserId: vehicleRecord.user.id,
            }),
            changed_at: stepTime,
          },
        });
      }

      await prisma.auditLog.create({
        data: {
          actor_id: advisor.id,
          action: 'appointment_checked_in',
          entity_type: 'repair_job',
          entity_id: job.id,
          details: JSON.stringify({
            job_number: job.job_number,
            appointment_id: appointment.id,
          }),
          created_at: checkedInAt,
        },
      });

      // 1. Inspection Report & Findings (created BEFORE Estimate so findings have real IDs)
      const createdFindings: {
        id: string;
        component: string;
        result: string;
      }[] = [];
      if (hasInspector) {
        const report = await prisma.inspectionReport.create({
          data: {
            repair_job_id: job.id,
            status: hasSubmittedInspection ? 'submitted' : 'draft',
            submitted_at: inspectionSubmittedAt,
            submitted_by: hasSubmittedInspection ? inspector.id : undefined,
          },
        });
        inspectionCreated += 1;

        const findingCount = 2 + (index % 2);
        for (
          let findingIndex = 0;
          findingIndex < findingCount;
          findingIndex += 1
        ) {
          const component = pick(inspectionComponents, index + findingIndex);
          const finding = await prisma.inspectionFinding.create({
            data: {
              inspection_report_id: report.id,
              component: component[0],
              description: component[1],
              result: component[2],
              severity:
                findingIndex === 0 && index % 5 === 0
                  ? 'high'
                  : findingIndex % 2 === 0
                    ? 'medium'
                    : 'low',
              recommendation:
                'Include recommended labor or replacement part in customer estimate.',
              source:
                findingIndex === 0 ? 'requested_service' : 'discovered_issue',
            },
          });
          createdFindings.push(finding);
        }

        if (hasSubmittedInspection && inspectionSubmittedAt) {
          await prisma.auditLog.create({
            data: {
              actor_id: inspector.id,
              action: 'inspection_submitted',
              entity_type: 'repair_job',
              entity_id: job.id,
              details: JSON.stringify({ findings: createdFindings.length }),
              created_at: inspectionSubmittedAt,
            },
          });
        }
      }

      // 2. Estimate & Revision (only created AFTER inspection is submitted)
      let revision: { id: string; items: any[] } | null = null;
      if (hasEstimate && estimateSentAt) {
        const isPartialApproval = hasApprovedEstimate && index % 5 === 0;
        const laborItems: EstimateSeedItem[] = selectedServiceIds
          .slice(0, 2)
          .map((serviceId) => {
            const svc = services.find((s) => s.id === serviceId);
            return {
              description: svc?.name ?? 'Service',
              quantity: 1,
              unit_price: money(svc?.labor_price ?? 0),
              item_type: 'labor',
              source_type: 'requested_service',
              source_id: serviceId,
              source_label: svc?.name ?? 'Requested service',
              catalog_service_id: serviceId,
              approved: true,
            };
          });

        const partItems: EstimateSeedItem[] = parts
          .slice(
            index % Math.max(1, parts.length - 1),
            (index % Math.max(1, parts.length - 1)) + 2,
          )
          .map((part, partIdx) => {
            const linkedFinding =
              createdFindings[partIdx % Math.max(1, createdFindings.length)];
            return {
              description: part.name,
              quantity: 1 + (index % 2),
              unit_price: money(part.unit_price),
              item_type: 'part',
              source_type: linkedFinding
                ? 'inspection_finding'
                : 'requested_service',
              source_id: linkedFinding ? linkedFinding.id : primaryService.id,
              source_label: linkedFinding
                ? `${linkedFinding.component}: ${linkedFinding.result}`
                : primaryService.name,
              catalog_part_id: part.id,
              // On partial approvals, reject the 2nd part item to mirror real customer decisions
              approved: !(isPartialApproval && partIdx === 1),
            };
          });

        const allItems = [...laborItems, ...partItems];
        const fullLabor = laborItems.reduce(
          (s, i) => s + i.unit_price * i.quantity,
          0,
        );
        const fullParts = partItems.reduce(
          (s, i) => s + i.unit_price * i.quantity,
          0,
        );
        const approvedLabor = laborItems
          .filter((i) => i.approved)
          .reduce((s, i) => s + i.unit_price * i.quantity, 0);
        const approvedParts = partItems
          .filter((i) => i.approved)
          .reduce((s, i) => s + i.unit_price * i.quantity, 0);

        const estimateStatus = hasApprovedEstimate ? 'approved' : 'sent';

        const estimate = await prisma.repairEstimate.create({
          data: {
            repair_job_id: job.id,
            description: `Service & parts estimate for ${vehicleRecord.vehicle.make} ${vehicleRecord.vehicle.model}.`,
            labor_amount: hasApprovedEstimate ? approvedLabor : fullLabor,
            parts_amount: hasApprovedEstimate ? approvedParts : fullParts,
            total_amount: hasApprovedEstimate
              ? approvedLabor + approvedParts
              : fullLabor + fullParts,
            status: estimateStatus,
            customer_decision_at: decisionAt,
            created_at: estimateSentAt,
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

        revision = await prisma.estimateRevision.create({
          data: {
            estimate_id: estimate.id,
            revision_number: 1,
            description: estimate.description,
            labor_amount: fullLabor,
            parts_amount: fullParts,
            total_amount: fullLabor + fullParts,
            status: estimateStatus,
            created_by: advisor.id,
            customer_decision_at: decisionAt,
            created_at: estimateSentAt,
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
                decision: !hasApprovedEstimate
                  ? 'pending'
                  : item.approved
                    ? 'approved'
                    : 'rejected',
                decision_at: decisionAt,
              })),
            },
          },
          include: { items: true },
        });

        await prisma.auditLog.create({
          data: {
            actor_id: advisor.id,
            action: 'estimate_sent',
            entity_type: 'repair_job',
            entity_id: job.id,
            details: JSON.stringify({
              estimate_id: estimate.id,
              total_amount: fullLabor + fullParts,
            }),
            created_at: estimateSentAt,
          },
        });

        if (hasApprovedEstimate && decisionAt) {
          for (const revisionItem of revision.items) {
            await prisma.estimateItemDecision.create({
              data: {
                revision_item_id: revisionItem.id,
                decision:
                  revisionItem.decision === 'rejected'
                    ? 'rejected'
                    : 'approved',
                decided_by: vehicleRecord.user.id,
                decided_at: decisionAt,
              },
            });
          }

          await prisma.auditLog.create({
            data: {
              actor_id: vehicleRecord.user.id,
              action: 'estimate_approved',
              entity_type: 'repair_job',
              entity_id: job.id,
              details: JSON.stringify({
                partial: isPartialApproval,
                approved_total: approvedLabor + approvedParts,
              }),
              created_at: decisionAt,
            },
          });
        }
      }

      // 3. Mechanic Labor & Parts Used (only for approved items once work has started)
      if (hasStartedWork && revision && workStartedAt) {
        const approvedPartItems = revision.items.filter(
          (item) => item.item_type === 'part' && item.decision === 'approved',
        );
        const approvedLaborItems = revision.items.filter(
          (item) => item.item_type === 'labor' && item.decision === 'approved',
        );

        for (const revPart of approvedPartItems) {
          const catalogPart = parts.find(
            (p) => p.id === revPart.catalog_part_id,
          );
          await prisma.repairPartUsed.create({
            data: {
              repair_job_id: job.id,
              part_name: revPart.description,
              part_number: catalogPart?.part_number ?? undefined,
              quantity: revPart.quantity,
              notes: 'Installed per approved estimate.',
              estimate_revision_item_id: revPart.id,
              created_by: mechanic.id,
              created_at: workStartedAt,
            },
          });
        }

        for (const revLabor of approvedLaborItems) {
          await prisma.repairLaborEntry.create({
            data: {
              repair_job_id: job.id,
              description: revLabor.description,
              minutes_worked: 45 + (index % 3) * 15,
              notes: 'Completed per approved estimate.',
              estimate_revision_item_id: revLabor.id,
              created_by: mechanic.id,
              created_at: workStartedAt,
            },
          });
        }
      }

      // 4. Quality Inspection Attempts
      //    - On every 4th `in_progress` job: include a historical failed QC attempt #1 (returned for rework!)
      //    - On `completed_for_quality_check` / `quality_check`: draft QC attempt in progress
      //    - On `ready_for_pickup` / `delivered`: submitted passed QC attempt
      if (
        status === 'in_progress' &&
        index % 4 === 0 &&
        revision &&
        workStartedAt
      ) {
        const failedAt = clampPast(
          new Date(workStartedAt.getTime() + 90 * 60_000),
          now,
        );
        const reworkAttempt = await prisma.qualityInspectionAttempt.create({
          data: {
            repair_job_id: job.id,
            estimate_revision_id: revision.id,
            inspector_id: inspector.id,
            submitted_by: inspector.id,
            attempt_number: 1,
            status: 'submitted',
            outcome: 'failed',
            notes: 'Returned to mechanic for fastener torque rework.',
            started_at: workStartedAt,
            submitted_at: failedAt,
          },
        });
        qualityCreated += 1;
        for (
          let checkIndex = 0;
          checkIndex < qualityChecks.length;
          checkIndex += 1
        ) {
          const failed = checkIndex === 2;
          await prisma.qualityInspectionCheck.create({
            data: {
              attempt_id: reworkAttempt.id,
              estimate_revision_item_id:
                revision.items[checkIndex % revision.items.length]?.id,
              label: qualityChecks[checkIndex],
              is_required: true,
              result: failed ? 'fail' : 'pass',
              notes: failed ? 'Requires rework before pickup.' : 'Verified.',
              failure_reason: failed
                ? 'Fastener torque check did not pass.'
                : undefined,
            },
          });
        }
      } else if (
        [
          'completed_for_quality_check',
          'quality_check',
          'ready_for_pickup',
          'delivered',
        ].includes(status) &&
        revision
      ) {
        const isPassed = hasPassedQc;
        const qcStatus = isPassed ? 'submitted' : 'draft';
        const qcStart = clampPast(
          new Date((workStartedAt ?? checkedInAt).getTime() + 2 * 60 * 60_000),
          now,
        );
        const attempt = await prisma.qualityInspectionAttempt.create({
          data: {
            repair_job_id: job.id,
            estimate_revision_id: revision.id,
            inspector_id: inspector.id,
            submitted_by: isPassed ? inspector.id : undefined,
            attempt_number: 1,
            status: qcStatus,
            outcome: isPassed ? 'passed' : undefined,
            notes: isPassed
              ? 'All final quality checks passed.'
              : 'Quality inspection in progress.',
            started_at: qcStart,
            submitted_at: isPassed ? completedAt : undefined,
          },
        });
        qualityCreated += 1;
        for (
          let checkIndex = 0;
          checkIndex < qualityChecks.length;
          checkIndex += 1
        ) {
          await prisma.qualityInspectionCheck.create({
            data: {
              attempt_id: attempt.id,
              estimate_revision_item_id:
                revision.items[checkIndex % revision.items.length]?.id,
              label: qualityChecks[checkIndex],
              is_required: true,
              result: isPassed ? 'pass' : undefined,
              notes: isPassed ? 'Verified and passed.' : undefined,
            },
          });
        }
        if (isPassed && completedAt) {
          await prisma.auditLog.create({
            data: {
              actor_id: inspector.id,
              action: 'quality_inspection_passed',
              entity_type: 'repair_job',
              entity_id: job.id,
              details: JSON.stringify({ attempt_id: attempt.id }),
              created_at: completedAt,
            },
          });
        }
      }

      // 5. Notes & Notifications
      await prisma.jobNote.create({
        data: {
          repair_job_id: job.id,
          author_id: advisor.id,
          note: `Service update recorded for ${vehicleRecord.vehicle.plate_number}.`,
          visibility: 'customer',
          created_at: checkedInAt,
        },
      });
      if (hasMechanic) {
        await prisma.jobNote.create({
          data: {
            repair_job_id: job.id,
            author_id: mechanic.id,
            note: 'Internal workshop note: verify torque specs and road test before QC handoff.',
            visibility: 'internal',
            created_at: workStartedAt ?? checkedInAt,
          },
        });
      }

      await prisma.notification.create({
        data: {
          user_id: vehicleRecord.user.id,
          type: hasEstimate ? 'estimate_update' : 'repair_update',
          message: `Update for ${job.job_number}: current stage is ${status.replaceAll('_', ' ')}.`,
          created_at: decisionAt ?? estimateSentAt ?? checkedInAt,
        },
      });

      // 6. Vehicle Delivery
      if (isDelivered && deliveredAt) {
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
        await prisma.auditLog.create({
          data: {
            actor_id: advisor.id,
            action: 'vehicle_delivered',
            entity_type: 'repair_job',
            entity_id: job.id,
            details: JSON.stringify({ recipient: vehicleRecord.user.name }),
            created_at: deliveredAt,
          },
        });
        delivered += 1;
      }
    }

    console.log('Realistic busy-week seed complete.');
    console.log(
      JSON.stringify(
        {
          runId,
          weekStart: weekStart.toISOString().slice(0, 10),
          customers: customers.length,
          vehicles: customerVehicles.length,
          appointments: appointmentCreated,
          repairJobs: jobCreated,
          inspectionReports: inspectionCreated,
          qualityInspections: qualityCreated,
          delivered,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Busy-week seed failed:', error);
  process.exitCode = 1;
});
