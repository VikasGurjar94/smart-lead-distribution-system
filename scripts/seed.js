/**
 * Seed script — inserts services, providers, and allocation states.
 * Run: node scripts/seed.js
 * 
 * Requires MONGODB_URI environment variable.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load env from .env.local
dotenv.config({ path: join(__dirname, '..', '.env.local') });

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('ERROR: MONGODB_URI not set in .env.local');
  process.exit(1);
}

// Define schemas inline to avoid import issues with Next.js model caching
const ServiceSchema = new mongoose.Schema({
  serviceId: { type: Number, required: true, unique: true },
  name: { type: String, required: true },
});

const ProviderSchema = new mongoose.Schema({
  providerId: { type: Number, required: true, unique: true },
  name: { type: String, required: true },
  monthlyQuota: { type: Number, required: true, default: 10 },
  currentMonthLeadsCount: { type: Number, required: true, default: 0 },
  quotaResetMonth: { type: String, required: true },
});

const AllocationStateSchema = new mongoose.Schema({
  serviceId: { type: Number, required: true, unique: true },
  pool: { type: [Number], required: true },
  currentIndex: { type: Number, required: true, default: 0 },
});

async function seed() {
  console.log('Connecting to MongoDB...');
  await mongoose.connect(MONGODB_URI);
  console.log('Connected.');

  const Service = mongoose.model('Service', ServiceSchema);
  const Provider = mongoose.model('Provider', ProviderSchema);
  const AllocationState = mongoose.model('AllocationState', AllocationStateSchema);

  const currentMonth = new Date().toISOString().slice(0, 7); // "YYYY-MM"

  // --- Seed Services ---
  console.log('Seeding services...');
  const services = [
    { serviceId: 1, name: 'Service 1' },
    { serviceId: 2, name: 'Service 2' },
    { serviceId: 3, name: 'Service 3' },
  ];

  for (const svc of services) {
    await Service.findOneAndUpdate(
      { serviceId: svc.serviceId },
      svc,
      { upsert: true, new: true }
    );
  }
  console.log('Services seeded.');

  // --- Seed Providers (8 total, monthly quota: 10) ---
  console.log('Seeding providers...');
  for (let i = 1; i <= 8; i++) {
    await Provider.findOneAndUpdate(
      { providerId: i },
      {
        providerId: i,
        name: `Provider ${i}`,
        monthlyQuota: 10,
        currentMonthLeadsCount: 0,
        quotaResetMonth: currentMonth,
      },
      { upsert: true, new: true }
    );
  }
  console.log('Providers seeded.');

  // --- Seed Allocation States (round-robin pools) ---
  console.log('Seeding allocation states...');
  const allocationStates = [
    { serviceId: 1, pool: [2, 3, 4], currentIndex: 0 },
    { serviceId: 2, pool: [6, 7, 8], currentIndex: 0 },
    { serviceId: 3, pool: [2, 3, 5, 6, 7, 8], currentIndex: 0 },
  ];

  for (const state of allocationStates) {
    await AllocationState.findOneAndUpdate(
      { serviceId: state.serviceId },
      state,
      { upsert: true, new: true }
    );
  }
  console.log('Allocation states seeded.');

  console.log('\n✅ Seed complete!');
  await mongoose.disconnect();
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
