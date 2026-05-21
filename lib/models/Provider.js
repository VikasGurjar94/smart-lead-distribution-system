import mongoose from 'mongoose';

const ProviderSchema = new mongoose.Schema({
  providerId: {
    type: Number,
    required: true,
    unique: true,
  },
  name: {
    type: String,
    required: true,
  },
  monthlyQuota: {
    type: Number,
    required: true,
    default: 10,
  },
  currentMonthLeadsCount: {
    type: Number,
    required: true,
    default: 0,
  },
  // Tracks which month the quota was last reset for, format: "YYYY-MM"
  quotaResetMonth: {
    type: String,
    required: true,
  },
});

export default mongoose.models.Provider || mongoose.model('Provider', ProviderSchema);
