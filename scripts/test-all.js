/**
 * Integration & Unit Tests for Lead Distribution System
 * Run: node scripts/test-all.js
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

// Import models and services using relative paths for the script
import Provider from '../lib/models/Provider.js';
import Lead from '../lib/models/Lead.js';
import Assignment from '../lib/models/Assignment.js';
import AllocationState from '../lib/models/AllocationState.js';
import ProcessedWebhook from '../lib/models/ProcessedWebhook.js';
import Service from '../lib/models/Service.js';
import { allocateProviders } from '../lib/services/allocationService.js';
import { resetQuotaWebhook } from '../lib/services/webhookService.js';

// Simple assertion helper
function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion Failed: ${message}`);
  }
}

async function runTests() {
  console.log('Connecting to MongoDB...');
  await mongoose.connect(MONGODB_URI);
  console.log('Connected successfully.');

  const currentMonth = new Date().toISOString().slice(0, 7);

  // --- Helper: Clean up test data and reset database to a known state ---
  async function resetState() {
    console.log('Resetting database state for tests...');
    
    // Clear test leads and assignments
    await Lead.deleteMany({ phone: { $regex: /^99999/ } });
    await Assignment.deleteMany({});
    await ProcessedWebhook.deleteMany({});

    // Reset providers to base state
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

    // Reset allocation states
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
  }

  // ==========================================
  // TEST 1: Round-Robin Lead Allocation
  // ==========================================
  async function testRoundRobinAllocation() {
    console.log('\n--- Running Test 1: Round-Robin Allocation ---');
    await resetState();

    // Lead 1: Service 1 (Mandatory: Provider 1, Pool: [2, 3, 4] from index 0)
    // Expected allocation: [1, 2, 3] (since target is 3 providers, we need 1 mandatory + 2 round-robin)
    const lead1 = await Lead.create({
      name: 'Test Lead 1',
      phone: '9999900001',
      city: 'Mumbai',
      serviceId: 1,
      description: 'Test Lead 1 description',
    });

    console.log('Allocating providers for Lead 1...');
    const assigned1 = await allocateProviders(lead1._id, 1);
    console.log('Assigned providers:', assigned1);
    assert(assigned1.includes(1), 'Must assign mandatory Provider 1');
    assert(assigned1.includes(2) && assigned1.includes(3), 'Must assign Providers 2 and 3 from pool');
    assert(assigned1.length === 3, 'Must assign exactly 3 providers');

    // Verify Allocation State index for Service 1 is updated (should be 2 % 3 = 2)
    const stateAfterLead1 = await AllocationState.findOne({ serviceId: 1 });
    console.log('Allocation State Index after Lead 1:', stateAfterLead1.currentIndex);
    assert(stateAfterLead1.currentIndex === 2, 'Allocation state index should advance to 2');

    // Lead 2: Service 1 (Mandatory: Provider 1, Pool: [2, 3, 4] from index 2)
    // Expected allocation: [1, 4, 2] (picks index 2 -> 4, then wraps to index 0 -> 2)
    const lead2 = await Lead.create({
      name: 'Test Lead 2',
      phone: '9999900002',
      city: 'Delhi',
      serviceId: 1,
      description: 'Test Lead 2 description',
    });

    console.log('Allocating providers for Lead 2...');
    const assigned2 = await allocateProviders(lead2._id, 1);
    console.log('Assigned providers:', assigned2);
    assert(assigned2.includes(1), 'Must assign mandatory Provider 1');
    assert(assigned2.includes(4) && assigned2.includes(2), 'Must assign Providers 4 and 2 from pool');
    assert(assigned2.length === 3, 'Must assign exactly 3 providers');

    // Verify Allocation State index for Service 1 is updated (should be (2 + 2) % 3 = 1)
    const stateAfterLead2 = await AllocationState.findOne({ serviceId: 1 });
    console.log('Allocation State Index after Lead 2:', stateAfterLead2.currentIndex);
    assert(stateAfterLead2.currentIndex === 1, 'Allocation state index should advance to 1');

    console.log('✅ Test 1 Passed.');
  }

  // ==========================================
  // TEST 2: Quota Enforcement
  // ==========================================
  async function testQuotaEnforcement() {
    console.log('\n--- Running Test 2: Quota Enforcement ---');
    await resetState();

    // Set Provider 2's quota to 0 (already reached)
    await Provider.updateOne({ providerId: 2 }, { $set: { monthlyQuota: 0 } });

    // Lead: Service 1 (Mandatory: Provider 1, Pool: [2, 3, 4] from index 0)
    // Provider 2 is over quota, so round-robin should skip Provider 2 and pick Providers 3 and 4!
    // Expected allocation: [1, 3, 4]
    const lead = await Lead.create({
      name: 'Test Lead Quota',
      phone: '9999900010',
      city: 'Bangalore',
      serviceId: 1,
      description: 'Test Lead for Quota check',
    });

    console.log('Allocating providers for quota check...');
    const assigned = await allocateProviders(lead._id, 1);
    console.log('Assigned providers:', assigned);
    assert(assigned.includes(1), 'Must assign mandatory Provider 1');
    assert(!assigned.includes(2), 'Must NOT assign Provider 2 (over quota)');
    assert(assigned.includes(3) && assigned.includes(4), 'Must assign Providers 3 and 4');
    assert(assigned.length === 3, 'Must assign exactly 3 providers');

    console.log('✅ Test 2 Passed.');
  }

  // ==========================================
  // TEST 3: Duplicate Lead Prevention
  // ==========================================
  async function testDuplicateLeadPrevention() {
    console.log('\n--- Running Test 3: Duplicate Lead Prevention ---');
    await resetState();

    // Insert lead
    const phone = '9999900020';
    await Lead.create({
      name: 'Original Lead',
      phone,
      city: 'Pune',
      serviceId: 1,
      description: 'Original',
    });

    // Try to insert same phone and same serviceId
    console.log('Attempting to create duplicate lead...');
    try {
      await Lead.create({
        name: 'Duplicate Lead',
        phone,
        city: 'Chennai',
        serviceId: 1,
        description: 'Duplicate',
      });
      throw new Error('Duplicate lead was allowed (FAILED)');
    } catch (err) {
      if (err.code === 11000) {
        console.log('Successfully rejected duplicate lead (MongoDB error code 11000)');
      } else {
        throw err;
      }
    }

    console.log('✅ Test 3 Passed.');
  }

  // ==========================================
  // TEST 4: Webhook Idempotency
  // ==========================================
  async function testWebhookIdempotency() {
    console.log('\n--- Running Test 4: Webhook Idempotency ---');
    await resetState();

    const webhookId = 'test-webhook-id-123';

    // Set one provider leads count to 5 to check if reset is applied
    await Provider.updateOne({ providerId: 1 }, { $set: { currentMonthLeadsCount: 5 } });

    // Call webhook first time
    console.log('Calling webhook first time...');
    const res1 = await resetQuotaWebhook(webhookId);
    console.log('Result 1:', res1);
    assert(res1.alreadyProcessed === false, 'First call must not be marked as already processed');
    assert(res1.result.providersReset > 0, 'Should reset providers');

    // Verify Provider 1 is reset
    const provider1 = await Provider.findOne({ providerId: 1 });
    assert(provider1.currentMonthLeadsCount === 0, 'Provider 1 count must be reset to 0');

    // Call webhook second time with the same ID
    console.log('Calling webhook second time with same ID...');
    const res2 = await resetQuotaWebhook(webhookId);
    console.log('Result 2:', res2);
    assert(res2.alreadyProcessed === true, 'Second call must be marked as already processed');
    assert(res2.message.includes('already processed'), 'Should return correct idempotency message');

    // Test Concurrent Webhooks
    console.log('Testing concurrent webhook calls...');
    const concurrentWebhookId = 'test-concurrent-webhook-456';
    
    // Call 5 times concurrently
    const promises = Array.from({ length: 5 }, () => resetQuotaWebhook(concurrentWebhookId));
    const results = await Promise.all(promises);

    const alreadyProcessedCount = results.filter(r => r.alreadyProcessed).length;
    const freshProcessCount = results.filter(r => !r.alreadyProcessed).length;

    console.log(`Concurrent results: ${freshProcessCount} fresh, ${alreadyProcessedCount} already processed`);
    assert(freshProcessCount === 1, 'Exactly one concurrent call must succeed');
    assert(alreadyProcessedCount === 4, 'Exactly 4 concurrent calls must be marked already processed');

    console.log('✅ Test 4 Passed.');
  }

  // Run all tests
  try {
    await testRoundRobinAllocation();
    await testQuotaEnforcement();
    await testDuplicateLeadPrevention();
    await testWebhookIdempotency();

    console.log('\n🏆 ALL TESTS PASSED SUCCESSFULLY! 🏆\n');
  } catch (err) {
    console.error('\n❌ TEST SUITE FAILED:', err.message);
    console.error(err.stack);
    process.exit(1);
  } finally {
    // Clean up test data one last time
    console.log('Cleaning up test data...');
    await Lead.deleteMany({ phone: { $regex: /^99999/ } });
    await Assignment.deleteMany({});
    await ProcessedWebhook.deleteMany({});
    
    await mongoose.disconnect();
    console.log('Disconnected from database.');
  }
}

runTests();
