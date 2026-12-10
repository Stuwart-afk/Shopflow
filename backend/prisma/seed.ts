import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as bcrypt from 'bcrypt';

const categories = [
  [
    'Routine Maintenance',
    'Scheduled fluid, filter, and preventative-maintenance services.',
  ],
  [
    'Engine and Diagnostics',
    'Engine performance checks, fault diagnosis, and tune-up work.',
  ],
  ['Brakes and Suspension', 'Brake-system inspections and suspension checks.'],
  [
    'Tires and Wheels',
    'Tire rotation, wheel alignment, and wheel-related checks.',
  ],
  ['Air Conditioning', 'Air-conditioning inspection and cleaning services.'],
  ['Electrical System', 'Battery and basic vehicle electrical checks.'],
  [
    'Transmission and Drivetrain',
    'Transmission-fluid and drivetrain-related maintenance.',
  ],
  ['General Inspection', 'General vehicle condition and safety inspections.'],
] as const;

const services = [
  [
    'Engine Oil Change',
    'Routine Maintenance',
    'Drain and replace engine oil; inspect for visible leaks.',
    '800.00',
    45,
  ],
  [
    'Oil Filter Replacement',
    'Routine Maintenance',
    'Remove and replace the engine oil filter during scheduled service.',
    '350.00',
    30,
  ],
  [
    'Air Filter Replacement',
    'Routine Maintenance',
    'Inspect and replace the engine air filter when required.',
    '300.00',
    30,
  ],
  [
    'Coolant Replacement',
    'Routine Maintenance',
    'Drain and refill engine coolant using the vehicle-appropriate procedure.',
    '700.00',
    60,
  ],
  [
    'Engine Diagnostics',
    'Engine and Diagnostics',
    'Scan and investigate reported engine warning or performance symptoms.',
    '1200.00',
    90,
  ],
  [
    'Engine Tune-up',
    'Engine and Diagnostics',
    'Perform a general tune-up inspection and adjustment according to vehicle requirements.',
    '1500.00',
    120,
  ],
  [
    'Brake Inspection',
    'Brakes and Suspension',
    'Inspect brake pads, rotors, calipers, lines, and braking symptoms.',
    '500.00',
    45,
  ],
  [
    'Brake Pad Replacement',
    'Brakes and Suspension',
    'Remove and replace brake pads on the applicable axle or component set.',
    '1200.00',
    120,
  ],
  [
    'Suspension Inspection',
    'Brakes and Suspension',
    'Inspect suspension components for wear, looseness, noise, or leakage.',
    '700.00',
    60,
  ],
  [
    'Tire Rotation',
    'Tires and Wheels',
    'Rotate tires according to the vehicle and tire pattern requirements.',
    '400.00',
    45,
  ],
  [
    'Wheel Alignment',
    'Tires and Wheels',
    'Measure and adjust wheel alignment where adjustment is supported.',
    '900.00',
    90,
  ],
  [
    'AC Inspection',
    'Air Conditioning',
    'Inspect cooling performance, controls, visible components, and reported symptoms.',
    '600.00',
    60,
  ],
  [
    'AC Cleaning',
    'Air Conditioning',
    'Clean accessible air-conditioning and cabin-air components.',
    '1000.00',
    90,
  ],
  [
    'Battery Testing',
    'Electrical System',
    'Test battery condition, charging voltage, and starting-system symptoms.',
    '250.00',
    30,
  ],
  [
    'Battery Replacement',
    'Electrical System',
    'Remove and install a compatible replacement battery.',
    '500.00',
    30,
  ],
  [
    'Basic Electrical Inspection',
    'Electrical System',
    'Inspect common electrical symptoms, fuses, connections, and charging behavior.',
    '700.00',
    60,
  ],
  [
    'Transmission Fluid Replacement',
    'Transmission and Drivetrain',
    'Drain and refill transmission fluid according to vehicle requirements.',
    '1000.00',
    90,
  ],
  [
    'General Vehicle Inspection',
    'General Inspection',
    'Inspect general vehicle condition, visible safety items, fluids, and reported concerns.',
    '600.00',
    60,
  ],
] as const;

const parts = [
  [
    'Engine Oil',
    'Engine oil selected according to manufacturer specification; confirm compatibility before use.',
    'OIL-ENG-STD',
    '450.00',
  ],
  [
    'Oil Filter',
    'Replacement oil filter matched to the vehicle/application; do not assume universal fit.',
    'FIL-OIL-STD',
    '350.00',
  ],
  [
    'Air Filter',
    'Replacement engine air filter matched to the vehicle/application; confirm fit.',
    'FIL-AIR-STD',
    '600.00',
  ],
  [
    'Cabin Filter',
    'Replacement cabin filter matched to the vehicle/application; confirm fit.',
    'FIL-CAB-STD',
    '550.00',
  ],
  [
    'Coolant',
    'Vehicle-compatible coolant; do not assume universal compatibility.',
    'FLD-COOL-STD',
    '500.00',
  ],
  [
    'Brake Pads',
    'Brake-pad set for the applicable axle/application; confirm make, model, year, axle, and fit.',
    'BRK-PAD-STD',
    '2500.00',
  ],
  [
    'Brake Fluid',
    'Vehicle-compatible brake fluid; confirm manufacturer requirements before use.',
    'FLD-BRK-STD',
    '400.00',
  ],
  [
    'Spark Plugs',
    'Replacement spark plugs matched to the applicable engine specification.',
    'ENG-SPK-STD',
    '900.00',
  ],
  [
    'Battery',
    'Replacement battery matched by vehicle application and electrical specifications.',
    'ELE-BAT-STD',
    '5500.00',
  ],
  [
    'Serpentine Belt',
    'Replacement belt matched to the vehicle/application; confirm size and fit.',
    'ENG-BLT-STD',
    '1200.00',
  ],
  [
    'Wiper Blades',
    'Replacement blades matched to vehicle length and attachment type.',
    'EXT-WIP-STD',
    '800.00',
  ],
  [
    'Transmission Fluid',
    'General transmission fluid for applicable manual or specified applications; not automatically interchangeable with ATF.',
    'FLD-TRN-STD',
    '650.00',
  ],
  [
    'ATF',
    'Automatic transmission fluid only where the manufacturer specification calls for ATF; confirm specification.',
    'FLD-ATF-STD',
    '700.00',
  ],
  [
    'Fuse Set',
    'Common replacement fuses; confirm amperage and vehicle application.',
    'ELE-FUS-STD',
    '250.00',
  ],
] as const;

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    console.log('Seeding ShopFlow catalog idempotently...');
    const admin = await prisma.user.upsert({
      where: { email: 'admin@admin.com' },
      update: {},
      create: {
        name: 'Brandon Babatuan',
        email: 'admin@admin.com',
        password_hash: await bcrypt.hash('admin12345', 10),
        role: 'admin',
      },
    });
    await prisma.user.upsert({
      where: { email: 'advisor@advisor.com' },
      update: {},
      create: {
        name: 'Stuwart-Advisor',
        email: 'advisor@advisor.com',
        password_hash: await bcrypt.hash('advisor123', 10),
        role: 'service_advisor',
      },
    });
    await prisma.user.upsert({
      where: { email: 'stuwart@mechanic.com' },
      update: {},
      create: {
        name: 'Stuwart-Mechanic',
        email: 'stuwart@mechanic.com',
        password_hash: await bcrypt.hash('mechanic123', 10),
        role: 'mechanic',
      },
    });

    const categoryByName = new Map<string, string>();
    for (const [name, description] of categories) {
      const category = await prisma.serviceCategory.upsert({
        where: { name },
        update: {},
        create: { name, description, is_active: true },
      });
      categoryByName.set(name, category.id);
    }

    for (const [name, categoryName, description, price, duration] of services) {
      const service = await prisma.service.upsert({
        where: { name },
        update: {},
        create: {
          name,
          category_id: categoryByName.get(categoryName)!,
          description,
          labor_price: price,
          estimated_duration_minutes: duration,
          is_active: true,
        },
      });
      if (
        (await prisma.servicePriceHistory.count({
          where: { service_id: service.id },
        })) === 0
      ) {
        await prisma.servicePriceHistory.create({
          data: {
            service_id: service.id,
            previous_price: '0.00',
            new_price: String(service.labor_price),
            changed_by: admin.id,
            reason: 'Initial catalog price',
            effective_at: new Date(),
          },
        });
      }
    }

    for (const [name, description, part_number, price] of parts) {
      const part = await prisma.part.upsert({
        where: { name },
        update: {},
        create: {
          name,
          description,
          part_number,
          unit_price: price,
          is_active: true,
        },
      });
      if (
        (await prisma.partPriceHistory.count({
          where: { part_id: part.id },
        })) === 0
      ) {
        await prisma.partPriceHistory.create({
          data: {
            part_id: part.id,
            previous_price: '0.00',
            new_price: String(part.unit_price),
            changed_by: admin.id,
            reason: 'Initial catalog price',
            effective_at: new Date(),
          },
        });
      }
    }

    for (let day = 0; day <= 6; day += 1) {
      await prisma.operatingHour.upsert({
        where: { day_of_week: day },
        update: {},
        create: {
          day_of_week: day,
          open_time: '08:00',
          close_time: '17:00',
          is_closed: day === 0,
          capacity: 4,
        },
      });
    }

    console.log(
      `Catalog ready: ${await prisma.serviceCategory.count()} categories, ${await prisma.service.count()} services, ${await prisma.part.count()} parts.`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
