import mongoose from 'mongoose';

const AssignmentSchema = new mongoose.Schema({
  leadId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Lead',
    required: true,
  },
  providerId: {
    type: Number,
    required: true,
  },
  serviceId: {
    type: Number,
    required: true,
  },
  assignedAt: {
    type: Date,
    default: Date.now,
  },
});

// Prevents same provider from being assigned the same lead twice
AssignmentSchema.index({ leadId: 1, providerId: 1 }, { unique: true });

export default mongoose.models.Assignment || mongoose.model('Assignment', AssignmentSchema);
