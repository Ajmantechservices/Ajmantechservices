import { getPaystackTransferStatus } from '../../src/lib/paystackServer';
import { applyApiHeaders, sendJson } from '../../src/lib/vercelHttp';

export default async function handler(req: any, res: any) {
  applyApiHeaders(req, res);
  if (req?.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }
  if (req?.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
  }

  try {
    let orderNumber = String(req?.query?.orderNumber || '').trim();
    let reference = String(req?.query?.reference || '').trim();

    if ((!orderNumber || !reference) && typeof req?.url === 'string') {
      const parsed = new URL(req.url, 'http://localhost');
      orderNumber = orderNumber || String(parsed.searchParams.get('orderNumber') || '').trim();
      reference = reference || String(parsed.searchParams.get('reference') || '').trim();
    }

    const outcome = await getPaystackTransferStatus(orderNumber, reference);
    return sendJson(res, outcome.statusCode, outcome.body);
  } catch (err: any) {
    console.error('[Vercel Paystack Transfer Status Error]:', err);
    return sendJson(res, 500, { error: 'Unable to check transfer status.' });
  }
}
