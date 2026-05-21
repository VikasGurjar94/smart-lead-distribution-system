import mongoose from 'mongoose';

/**
 * Persists the round-robin allocation pointer per service.
 * This ensures fair distribution survives server restarts.
 */
const AllocationStateSchema = new mongoose.Schema({
  serviceId: {
    type: Number,
    required: true,
    unique: true,
  },
  // Ordered array of provider IDs in the pool
  pool: {
    type: [Number],
    required: true,
  },
  // Current round-robin index — points to next provider to consider
  currentIndex: {
    type: Number,
    required: true,
    default: 0,
  },
});

export default mongoose.models.AllocationState || mongoose.model('AllocationState', AllocationStateSchema);
