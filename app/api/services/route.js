/**
 * GET /api/services — Returns all services for dropdown
 */
import { NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import Service from '@/lib/models/Service';

export async function GET() {
  try {
    await dbConnect();
    const services = await Service.find({}).sort({ serviceId: 1 }).lean();
    return NextResponse.json({ success: true, data: services });
  } catch (error) {
    console.error('GET /api/services error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch services' },
      { status: 500 }
    );
  }
}
