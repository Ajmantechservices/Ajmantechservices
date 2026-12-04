import { sendJson, applyApiHeaders } from '../src/lib/vercelHttp';

export default async function handler(req: any, res: any) {
  applyApiHeaders(req, res);
  if (req?.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 200, {
    status: 'ok',
    service: 'ajmantech-api',
    runtime: 'vercel',
    paystackConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY),
    supabaseServiceConfigured: Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.SUPABASE_SERVICE_KEY ||
        process.env.SUPABASE_KEY
    ),
    timestamp: new Date().toISOString(),
  });
}
