/**
 * POST /api/webhook/reset-quota — Idempotent quota reset webhook
 * 
 * Simulates a payment gateway confirming subscription.
 * Calling this multiple times with the same webhookId has NO duplicate effect.
 * 
 * Request body: { webhookId: string }
 * If webhookId is not provided, one is generated.
 */
import { NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import { resetQuotaWebhook } from '@/lib/services/webhookService';

export async function POST(request) {
  try {
    await dbConnect();

    const body = await request.json();
    const { webhookId } = body;

    if (!webhookId) {
      return NextResponse.json(
        { success: false, error: 'webhookId is required for idempotency' },
        { status: 400 }
      );
    }

    const result = await resetQuotaWebhook(webhookId);

    // Emit Socket.IO event to update dashboards
    const io = global._io;
    if (io) {
      io.emit('quota:reset', {
        webhookId,
        timestamp: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('POST /api/webhook/reset-quota error:', error);
    return NextResponse.json(
      { success: false, error: 'Webhook processing failed' },
      { status: 500 }
    );
  }
}
