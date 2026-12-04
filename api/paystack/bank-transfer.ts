import { createPaystackBankTransferOrder } from '../../src/lib/paystackServer';
import { applyApiHeaders, readJsonRequestBody, sendJson } from '../../src/lib/vercelHttp';

export default async function handler(req: any, res: any) {
  applyApiHeaders(req, res);
  if (req?.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }
  if (req?.method !== 'POST') {
    return sendJson(res, 405, {
      success: false,
      error: 'Method not allowed. Use POST.',
    });
  }

  try {
    const body = await readJsonRequestBody(req);
    const result = await createPaystackBankTransferOrder({
      orderId: typeof body.orderId === 'string' ? body.orderId : undefined,
      orderNumber: typeof body.orderNumber === 'string' ? body.orderNumber : undefined,
      userId: typeof body.userId === 'string' && body.userId ? body.userId : null,
      customerName: String(body.customerName || ''),
      customerEmail: String(body.customerEmail || ''),
      customerPhone: String(body.customerPhone || ''),
      deliveryAddress: body.deliveryAddress || {},
      deliveryNotes: typeof body.deliveryNotes === 'string' ? body.deliveryNotes : undefined,
      items: Array.isArray(body.items) ? body.items : [],
      subtotal: Number(body.subtotal ?? 0),
      deliveryFee: Number(body.deliveryFee ?? 0),
      discountAmount: Number(body.discountAmount ?? 0),
      installationFee: Number(body.installationFee ?? 0),
      totalAmount: Number(body.totalAmount ?? body.amount ?? 0),
      promoCode: typeof body.promoCode === 'string' ? body.promoCode : undefined,
      expiryMinutes: body.expiryMinutes ? Number(body.expiryMinutes) : 30,
    });

    if (!result.success) {
      return sendJson(res, result.statusCode, {
        success: false,
        error: result.error,
        errorCode: result.errorCode,
      });
    }

    return sendJson(res, result.statusCode, {
      success: true,
      order: {
        id: result.order?.id,
        orderNumber: result.order?.orderNumber,
        reference: result.order?.reference,
        paymentStatus: result.order?.paymentStatus,
        status: result.order?.status,
        totalAmount: result.order?.totalAmount,
        paymentChannel: result.order?.paymentChannel,
        trackingHistory: result.order?.trackingHistory,
        createdAt: result.order?.createdAt,
      },
      bankTransfer: result.bankTransfer,
      persistedToSupabase: result.persistedToSupabase,
    });
  } catch (err: any) {
    console.error('[Vercel Paystack Bank Transfer Init Error]:', err);
    return sendJson(res, 500, {
      success: false,
      error: err?.message || 'Failed to initialize Paystack bank transfer.',
    });
  }
}
