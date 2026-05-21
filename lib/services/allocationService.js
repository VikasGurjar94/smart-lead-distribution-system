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
  // Try using a transaction (requires replica set).
  // Falls back to non-transactional mode for standalone MongoDB instances.
  let session = null;
  let useTransaction = true;

  try {
    session = await mongoose.startSession();
  } catch (err) {
    console.warn('[Allocation] Could not start session, running without transaction:', err.message);
    useTransaction = false;
  }

  let assignedProviderIds = [];

  const runAllocation = async (txnSession) => {
    const sessionOpt = txnSession ? { session: txnSession } : {};
    const currentMonth = new Date().toISOString().slice(0, 7);

    // Step 1: Get mandatory providers for this service
    const mandatoryIds = MANDATORY_RULES[serviceId] || [];

    // Step 2: Fetch all providers and check quota
    const allProviders = txnSession
      ? await Provider.find({}).session(txnSession).lean()
      : await Provider.find({}).lean();
    const providerMap = {};
    for (const p of allProviders) {
      providerMap[p.providerId] = p;
    }

    // Step 3: Assign mandatory providers (if they have quota)
    const assigned = [];
    for (const mId of mandatoryIds) {
      const provider = providerMap[mId];
      if (provider) {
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
      const allocState = txnSession
        ? await AllocationState.findOne({ serviceId }).session(txnSession)
        : await AllocationState.findOne({ serviceId });

      if (allocState && allocState.pool.length > 0) {
        const pool = allocState.pool;
        let idx = allocState.currentIndex % pool.length;
        let attempts = 0;
        let picked = 0;

        // Walk through pool round-robin until we fill slots or exhaust all options
        while (picked < remainingSlots && attempts < pool.length) {
          const candidateId = pool[idx];

          // Skip if already assigned (from mandatory rules)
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

        // Advance the round-robin pointer by positions traversed.
        // This ensures fairness — skipped-over providers don't get stuck.
        const newIndex = (allocState.currentIndex + attempts) % pool.length;
        await AllocationState.updateOne(
          { serviceId },
          { $set: { currentIndex: newIndex } },
          sessionOpt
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
        sessionOpt
      );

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
          sessionOpt
        );
      } else {
        await Provider.updateOne(
          { providerId },
          { $inc: { currentMonthLeadsCount: 1 } },
          sessionOpt
        );
      }
    }

    return assigned;
  };

  try {
    if (useTransaction && session) {
      await session.withTransaction(async () => {
        assignedProviderIds = await runAllocation(session);
      });
    } else {
      // Fallback: run without transaction (less safe but functional)
      assignedProviderIds = await runAllocation(null);
    }
  } finally {
    if (session) {
      await session.endSession();
    }
  }

  return assignedProviderIds;
}
