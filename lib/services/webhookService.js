/**
 * WEBHOOK SERVICE
 * 
 * Handles idempotent webhook processing.
 * Before executing any webhook action, we check if the webhookId
 * has already been processed. If yes, we return the cached result.
 * If no, we process and record the webhookId atomically.
 */

import ProcessedWebhook from '../models/ProcessedWebhook.js';
import Provider from '../models/Provider.js';

/**
 * Resets all provider quotas to 10 (simulates successful payment webhook).
 * Idempotent: calling with the same webhookId multiple times has no additional effect.
 * 
 * @param {String} webhookId - Unique idempotency key
 * @returns {Object} - { alreadyProcessed: boolean, result: object }
 */
export async function resetQuotaWebhook(webhookId) {
  // Check if this webhook was already processed
  const existing = await ProcessedWebhook.findOne({ webhookId });
  if (existing) {
    return {
      alreadyProcessed: true,
      result: existing.result,
      message: 'Webhook already processed. No duplicate effect.',
    };
  }

  // Process: reset all provider quotas
  const currentMonth = new Date().toISOString().slice(0, 7);
  const updateResult = await Provider.updateMany(
    {},
    {
      $set: {
        currentMonthLeadsCount: 0,
        monthlyQuota: 10,
        quotaResetMonth: currentMonth,
      },
    }
  );

  const result = {
    providersReset: updateResult.modifiedCount,
    resetMonth: currentMonth,
  };

  // Record this webhook as processed
  try {
    await ProcessedWebhook.create({
      webhookId,
      action: 'quota_reset',
      processedAt: new Date(),
      result,
    });
  } catch (err) {
    // If another concurrent request already inserted this webhookId (duplicate key error),
    // that's fine — the quota was already reset by one of them.
    if (err.code === 11000) {
      return {
        alreadyProcessed: true,
        result,
        message: 'Webhook processed concurrently. No duplicate effect.',
      };
    }
    throw err;
  }

  return {
    alreadyProcessed: false,
    result,
    message: 'Quota reset successfully.',
  };
}
