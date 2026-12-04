import { Resend } from 'resend';
import { applyApiHeaders, readJsonRequestBody, sendJson } from '../src/lib/vercelHttp';

const escapeHtml = (value: unknown): string => {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

export default async function handler(req: any, res: any) {
  applyApiHeaders(req, res);
  if (req?.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }
  if (req?.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
  }

  try {
    const body = await readJsonRequestBody(req);
    const orderNumber = String(body.orderNumber || body.orderId || body.id || '').trim();
    const customerEmail = String(body.customerEmail || body.email || '').trim();
    const customerName = String(body.customerName || body.name || 'Valued Customer').trim();
    const customerPhone = String(body.customerPhone || body.phone || 'N/A').trim();
    const deliveryAddress = body.deliveryAddress || body.address;
    const items = body.items || [];
    const totalAmount = body.totalAmount || body.amount || 0;
    const deliveryFee = body.deliveryFee || 0;
    const paymentReference = String(body.paymentReference || body.reference || 'VERIFIED').trim();

    if (!customerEmail || !orderNumber) {
      return sendJson(res, 400, { error: 'Missing customerEmail or orderNumber' });
    }

    const formattedTotal = '₦' + Number(totalAmount || 0).toLocaleString('en-NG');
    const formattedFee = deliveryFee ? '₦' + Number(deliveryFee).toLocaleString('en-NG') : 'Free';
    const addressText =
      typeof deliveryAddress === 'string'
        ? deliveryAddress
        : [
            deliveryAddress?.streetAddress || deliveryAddress?.address,
            deliveryAddress?.city,
            deliveryAddress?.state,
          ]
            .filter(Boolean)
            .join(', ') || 'Lagos, Nigeria';

    const itemsHtml =
      Array.isArray(items) && items.length > 0
        ? items
            .map(
              (it: any) => `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 12px 8px; font-size: 13px; color: #1e293b;">
              <strong>${escapeHtml(it.productName || it.title || it.name || 'Electrical Product')}</strong>
            </td>
            <td style="padding: 12px 8px; font-size: 13px; text-align: center; color: #475569;">x${Number(it.quantity || 1)}</td>
            <td style="padding: 12px 8px; font-size: 13px; text-align: right; font-weight: 600; color: #002D72;">
              ₦${(Number(it.price || 0) * Number(it.quantity || 1)).toLocaleString('en-NG')}
            </td>
          </tr>
        `
            )
            .join('')
        : `<tr><td colspan="3" style="padding: 12px; font-size: 13px; color: #64748b;">Ref: ${escapeHtml(paymentReference)}</td></tr>`;

    const emailHtml = `
      <!DOCTYPE html>
      <html>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f1f5f9; padding:24px;">
        <div style="max-width:600px; margin:0 auto; background:#fff; border-radius:16px; overflow:hidden; padding:24px;">
          <h2 style="color:#002D72; margin-top:0;">AjmanTech Services — Order Confirmed #${escapeHtml(orderNumber)}</h2>
          <p>Thank you, ${escapeHtml(customerName)}! Reference: <strong>${escapeHtml(paymentReference)}</strong></p>
          <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse;">
            <tbody>${itemsHtml}</tbody>
          </table>
          <p>Delivery Fee: <strong>${formattedFee}</strong></p>
          <p style="font-size:16px; font-weight:800; color:#002D72;">Total Paid: ${formattedTotal}</p>
          <p style="color:#475569; font-size:13px;">Delivery Address: ${escapeHtml(addressText)} (${escapeHtml(customerPhone)})</p>
        </div>
      </body>
      </html>
    `;

    const resendApiKey = process.env.RESEND_API_KEY || '';
    if (resendApiKey && resendApiKey.startsWith('re_')) {
      const resend = new Resend(resendApiKey);
      const fromEmail =
        process.env.RESEND_FROM_EMAIL || 'AjmanTech Services <onboarding@resend.dev>';
      const result = await resend.emails.send({
        from: fromEmail,
        to: customerEmail,
        subject: `AjmanTech Order Confirmed: #${orderNumber} [Payment Verified]`,
        html: emailHtml,
      });

      return sendJson(res, 200, {
        success: true,
        provider: 'resend',
        id: result?.data?.id,
        message: 'Order confirmation email sent via Resend',
      });
    }

    return sendJson(res, 200, {
      success: true,
      provider: 'simulated',
      message: `Order confirmation email queued for ${customerEmail}`,
    });
  } catch (err: any) {
    console.error('[Vercel Email Confirmation Error]:', err);
    return sendJson(res, 500, { error: err?.message || 'Failed to send confirmation email' });
  }
}
