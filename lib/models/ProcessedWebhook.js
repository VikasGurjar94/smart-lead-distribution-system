import mongoose from 'mongoose';

/**
 * Stores processed webhook IDs for idempotency.
 * If a webhook ID already exists here, the webhook is a duplicate and should be skipped.
 */
const ProcessedWebhookSchema = new mongoose.Schema({
  webhookId: {
    type: String,
    required: true,
    unique: true,
  },
  action: {
    type: String,
    required: true,
  },
  processedAt: {
    type: Date,
    default: Date.now,
  },
  result: {
    type: mongoose.Schema.Types.Mixed,
  },
});

export default mongoose.models.ProcessedWebhook || mongoose.model('ProcessedWebhook', ProcessedWebhookSchema);
