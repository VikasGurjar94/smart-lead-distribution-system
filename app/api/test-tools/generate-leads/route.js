/**
 * POST /api/test-tools/generate-leads — Generate 10 leads simultaneously
 * 
 * Creates 10 test leads with unique phone numbers and random services,
 * all submitted concurrently to test system behavior under concurrent load.
 */
import { NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import Lead from '@/lib/models/Lead';
import { allocateProviders } from '@/lib/services/allocationService';

export async function POST() {
  try {
    await dbConnect();

    const services = [1, 2, 3];
    const cities = ['Mumbai', 'Delhi', 'Bangalore', 'Chennai', 'Pune',
                    'Hyderabad', 'Kolkata', 'Jaipur', 'Ahmedabad', 'Lucknow'];

    // Generate unique phone numbers using timestamp + index
    const basePhone = Date.now().toString().slice(-7);
    const leads = [];

    for (let i = 0; i < 10; i++) {
      const phoneNum = `${basePhone}${String(i).padStart(3, '0')}`;
      leads.push({
        name: `Test User ${i + 1}`,
        phone: phoneNum,
        city: cities[i],
        serviceId: services[i % 3] + 0, // Cycle through services: 1, 2, 3, 1, 2, ...
        description: `Auto-generated test lead #${i + 1}`,
      });
    }

    // Fix service assignment — cycle through 1, 2, 3
    leads.forEach((lead, i) => {
      lead.serviceId = services[i % 3];
    });

    // Create all leads CONCURRENTLY to test concurrency
    const results = await Promise.allSettled(
      leads.map(async (leadData) => {
        try {
          const lead = await Lead.create(leadData);
          const assignedProviders = await allocateProviders(lead._id, lead.serviceId);

          // Emit Socket.IO event
          const io = global._io;
          if (io) {
            io.emit('lead:assigned', {
              leadId: lead._id,
              serviceId: lead.serviceId,
              assignedProviders,
              timestamp: new Date().toISOString(),
            });
          }

          return {
            success: true,
            leadId: lead._id,
            phone: lead.phone,
            serviceId: lead.serviceId,
            assignedProviders,
          };
        } catch (err) {
          return {
            success: false,
            phone: leadData.phone,
            serviceId: leadData.serviceId,
            error: err.code === 11000
              ? 'Duplicate lead'
              : err.message,
          };
        }
      })
    );

    const summary = {
      total: 10,
      succeeded: results.filter(r => r.status === 'fulfilled' && r.value.success).length,
      failed: results.filter(r => r.status === 'fulfilled' && !r.value.success).length,
      errors: results.filter(r => r.status === 'rejected').length,
    };

    return NextResponse.json({
      success: true,
      summary,
      details: results.map(r => r.status === 'fulfilled' ? r.value : { error: r.reason?.message }),
    });

  } catch (error) {
    console.error('POST /api/test-tools/generate-leads error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to generate leads' },
      { status: 500 }
    );
  }
}
