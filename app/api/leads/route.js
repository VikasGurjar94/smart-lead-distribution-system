/**
 * POST /api/leads — Create a new lead and trigger provider allocation
 * 
 * Validates input, saves the lead, then calls the allocation engine.
 * Duplicate leads (same phone + same service) are rejected at DB level
 * via compound unique index.
 */
import { NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import Lead from '@/lib/models/Lead';
import { allocateProviders } from '@/lib/services/allocationService';

export async function POST(request) {
  try {
    await dbConnect();

    const body = await request.json();
    const { name, phone, city, serviceId, description } = body;

    // --- Input validation ---
    if (!name || !phone || !city || !serviceId || !description) {
      return NextResponse.json(
        { success: false, error: 'All fields are required' },
        { status: 400 }
      );
    }

    const validServiceIds = [1, 2, 3];
    if (!validServiceIds.includes(Number(serviceId))) {
      return NextResponse.json(
        { success: false, error: 'Invalid service type' },
        { status: 400 }
      );
    }

    // Basic phone validation
    const cleanPhone = phone.toString().trim();
    if (!/^\d{10}$/.test(cleanPhone)) {
      return NextResponse.json(
        { success: false, error: 'Phone number must be exactly 10 digits' },
        { status: 400 }
      );
    }

    // --- Create lead ---
    let lead;
    try {
      lead = await Lead.create({
        name: name.trim(),
        phone: cleanPhone,
        city: city.trim(),
        serviceId: Number(serviceId),
        description: description.trim(),
      });
    } catch (err) {
      // MongoDB duplicate key error (code 11000) means same phone + same service
      if (err.code === 11000) {
        return NextResponse.json(
          {
            success: false,
            error: 'A lead with this phone number already exists for this service',
          },
          { status: 409 }
        );
      }
      throw err;
    }

    // --- Trigger provider allocation ---
    const assignedProviders = await allocateProviders(lead._id, lead.serviceId);

    // --- Emit real-time event via Socket.IO ---
    const io = global._io;
    if (io) {
      io.emit('lead:assigned', {
        leadId: lead._id,
        serviceId: lead.serviceId,
        assignedProviders,
        timestamp: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        lead,
        assignedProviders,
      },
    }, { status: 201 });

  } catch (error) {
    console.error('POST /api/leads error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create lead' },
      { status: 500 }
    );
  }
}
