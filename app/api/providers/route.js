/**
 * GET /api/providers — Returns all providers with their quota info and assigned leads
 * 
 * For each provider, returns:
 * - Provider info (name, quota, current count)
 * - Remaining quota
 * - List of assigned leads with details
 */
import { NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import Provider from '@/lib/models/Provider';
import Assignment from '@/lib/models/Assignment';
import Lead from '@/lib/models/Lead';

export async function GET() {
  try {
    await dbConnect();

    const providers = await Provider.find({}).sort({ providerId: 1 }).lean();
    const currentMonth = new Date().toISOString().slice(0, 7);

    // Build provider data with assignments
    const providerData = await Promise.all(
      providers.map(async (provider) => {
        // Get all assignments for this provider
        const assignments = await Assignment.find({ providerId: provider.providerId })
          .sort({ assignedAt: -1 })
          .lean();

        // Get lead details for each assignment
        const leadIds = assignments.map((a) => a.leadId);
        const leads = await Lead.find({ _id: { $in: leadIds } }).lean();
        const leadMap = {};
        for (const lead of leads) {
          leadMap[lead._id.toString()] = lead;
        }

        const assignedLeads = assignments.map((a) => ({
          assignmentId: a._id,
          assignedAt: a.assignedAt,
          serviceId: a.serviceId,
          lead: leadMap[a.leadId.toString()] || null,
        }));

        // Calculate effective count for current month
        const effectiveCount = provider.quotaResetMonth === currentMonth
          ? provider.currentMonthLeadsCount
          : 0;

        return {
          providerId: provider.providerId,
          name: provider.name,
          monthlyQuota: provider.monthlyQuota,
          leadsReceived: effectiveCount,
          remainingQuota: Math.max(0, provider.monthlyQuota - effectiveCount),
          assignedLeads,
        };
      })
    );

    return NextResponse.json({ success: true, data: providerData });
  } catch (error) {
    console.error('GET /api/providers error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch providers' },
      { status: 500 }
    );
  }
}
