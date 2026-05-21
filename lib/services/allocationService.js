/**
 * CORE ALLOCATION SERVICE
 * 
 * This is the heart of the lead distribution system.
 * It handles:
 *   1. Mandatory provider assignment per service
 *   2. Fair round-robin allocation for remaining slots
 *   3. Monthly quota enforcement
 *   4. Concurrency-safe operations using MongoDB transactions
 * 
 * ALLOCATION RULES:
 *   Service 1 → Mandatory: Provider 1  | Pool: [2, 3, 4]
 *   Service 2 → Mandatory: Provider 5  | Pool: [6, 7, 8]
 *   Service 3 → Mandatory: Provider 1, Provider 4 | Pool: [2, 3, 5, 6, 7, 8]
 * 
 * Each lead gets exactly 3 providers (or fewer if quota exhausted).
 */

import mongoose from 'mongoose';
import Provider from '../models/Provider.js';
import Assignment from '../models/Assignment.js';
import AllocationState from '../models/AllocationState.js';

// Mandatory assignment rules: serviceId → array of mandatory provider IDs
const MANDATORY_RULES = {
  1: [1],
  2: [5],
  3: [1, 4],
};

const TARGET_ASSIGNMENTS = 3;

/**
 * Allocates providers for a given lead.
 * Uses a MongoDB transaction to ensure atomicity under concurrent load.
 * 
 * @param {ObjectId} leadId - The lead's _id
 * @param {Number} serviceId - The service ID (1, 2, or 3)
 * @returns {Array} - Array of assigned provider IDs
 */
export async function allocateProviders(leadId, serviceId) {
  const session = await mongoose.startSession();
  let assignedProviderIds = [];

  try {
    await session.withTransaction(async () => {
      const currentMonth = new Date().toISOString().slice(0, 7);

      // Step 1: Get mandatory providers for this service
      const mandatoryIds = MANDATORY_RULES[serviceId] || [];

      // Step 2: Fetch all providers and check quota
      const allProviders = await Provider.find({}).session(session).lean();
      const providerMap = {};
      for (const p of allProviders) {
        providerMap[p.providerId] = p;
      }

      // Step 3: Assign mandatory providers (if they have quota)
      const assigned = [];
      for (const mId of mandatoryIds) {
        const provider = providerMap[mId];
        if (provider) {
          // Check if provider has remaining quota
          const effectiveCount = provider.quotaResetMonth === currentMonth
            ? provider.currentMonthLeadsCount
            : 0;
          if (effectiveCount < provider.monthlyQuota) {
            assigned.push(mId);
          }
        }
      }

      // Step 4: Fill remaining slots via round-robin from pool
      const remainingSlots = TARGET_ASSIGNMENTS - assigned.length;

      if (remainingSlots > 0) {
        // Get the allocation state (round-robin pointer) for this service
        const allocState = await AllocationState.findOne({ serviceId }).session(session);

        if (allocState && allocState.pool.length > 0) {
          const pool = allocState.pool;
          let idx = allocState.currentIndex % pool.length;
          let attempts = 0;
          let picked = 0;

          // Walk through pool round-robin until we fill slots or exhaust options
          while (picked < remainingSlots && attempts < pool.length) {
            const candidateId = pool[idx];

            // Skip if already assigned (mandatory overlap)
            if (!assigned.includes(candidateId)) {
              const provider = providerMap[candidateId];
              if (provider) {
                const effectiveCount = provider.quotaResetMonth === currentMonth
                  ? provider.currentMonthLeadsCount
                  : 0;
                if (effectiveCount < provider.monthlyQuota) {
                  assigned.push(candidateId);
                  picked++;
                }
              }
            }

            idx = (idx + 1) % pool.length;
            attempts++;
          }

          // Persist the advanced round-robin pointer
          // Move past all candidates we examined (not just picked ones)
          // This ensures fairness — even skipped providers advance the pointer
          const newIndex = (allocState.currentIndex + Math.max(attempts, picked)) % pool.length;
          await AllocationState.updateOne(
            { serviceId },
            { $set: { currentIndex: newIndex } },
            { session }
          );
        }
      }

      // Step 5: Create assignment records and update provider counters
      for (const providerId of assigned) {
        await Assignment.create(
          [{
            leadId,
            providerId,
            serviceId,
            assignedAt: new Date(),
          }],
          { session }
        );

        // Increment provider's lead count for current month
        // If the provider's quotaResetMonth doesn't match current month, reset it
        const provider = providerMap[providerId];
        if (provider.quotaResetMonth !== currentMonth) {
          await Provider.updateOne(
            { providerId },
            {
              $set: {
                currentMonthLeadsCount: 1,
                quotaResetMonth: currentMonth,
              },
            },
            { session }
          );
        } else {
          await Provider.updateOne(
            { providerId },
            { $inc: { currentMonthLeadsCount: 1 } },
            { session }
          );
        }
      }

      assignedProviderIds = assigned;
    });
  } finally {
    await session.endSession();
  }

  return assignedProviderIds;
}
