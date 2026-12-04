import { Resend } from 'resend';
import { handlePaystackWebhook } from '../../src/lib/paystackServer';
import { readRawRequestBody, sendJson } from '../../src/lib/vercelHttp';

export const config = {
  api: {
    bodyParser: false,
  },
};

const escapeHtml = (value: unknown): string => {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

export default async function handler(req: any, res: any) {
  if (req?.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
  }

  try {
    const rawBody = await readRawRequestBody(req);
    let parsedBody: any = {};
    try {
      const text = rawBody.toString('utf8').trim();
      parsedBody = text ? JSON.parse(text) : {};
    } catch {
      return sendJson(res, 400, { error: 'Invalid JSON payload.' });
    }

    const signatureHeader = req?.headers?.['x-paystack-signature'];
    const outcome = await handlePaystackWebhook({
      rawBody,
      signatureHeader,
      parsedBody,
    });

    if (
      outcome.statusCode === 200 &&
      outcome.body?.verified &&
      outcome.matchedOrder?.customerEmail
    ) {
      const ord = outcome.matchedOrder;
      const resendApiKey = process.env.RESEND_API_KEY || '';
      if (resendApiKey && resendApiKey.startsWith('re_')) {
        try {
          const resend = new Resend(resendApiKey);
          const fromEmail =
            process.env.RESEND_FROM_EMAIL || 'AjmanTech Services <onboarding@resend.dev>';
          await resend.emails.send({
            from: fromEmail,
            to: ord.customerEmail,
            subject: `AjmanTech Order Confirmed: #${ord.orderNumber} [Bank Transfer Verified]`,
            html: `<p>Dear ${escapeHtml(ord.customerName)},</p><p>Your Paystack bank transfer of <strong>₦${Number(ord.totalAmount || 0).toLocaleString('en-NG')}</strong> for order <strong>#${escapeHtml(ord.orderNumber)}</strong> (Ref: <code>${escapeHtml(ord.reference)}</code>) has been verified.</p><p>We are now preparing your items for dispatch.</p>`,
          });
        } catch (emailErr) {
          console.warn('[Vercel Paystack Webhook Email Notice]:', emailErr);
        }
      }
    }

    return sendJson(res, outcome.statusCode, outcome.body);
  } catch (err: any) {
    console.error('[Vercel Paystack Webhook Error]:', err);
    return sendJson(res, 500, { error: 'Internal webhook processing error.' });
  }
}
