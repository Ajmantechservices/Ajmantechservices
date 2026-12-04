import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export type GatewayTransferStatus =
  | 'pending'
  | 'paid'
  | 'expired'
  | 'failed'
  | 'abandoned';

export interface BankTransferDetails {
  bankName: string;
  accountNumber: string;
  accountName: string;
  reference: string;
  amount: number;
  amountKobo: number;
  currency: string;
  expiresAt: string;
  gatewayStatus: GatewayTransferStatus;
  note?: string;
  failureReason?: string;
  assignedAt: string;
  updatedAt: string;
}

export interface ServerOrderRecord {
  id: string;
  userId: string | null;
  orderNumber: string;
  reference: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  items: any[];
  subtotal?: number;
  deliveryFee: number;
  discountAmount?: number;
  installationFee: number;
  totalAmount: number;
  expectedAmountKobo: number;
  status: string;
  paymentMethod: string;
  paymentStatus: GatewayTransferStatus | 'verified';
  paymentChannel: string;
  paidAt: string | null;
  paymentExpiresAt: string;
  bankTransferDetails: BankTransferDetails;
  deliveryAddress: Record<string, any>;
  deliveryNotes: string | null;
  trackingHistory: any[];
  createdAt: string;
  updatedAt: string;
}

export interface InitializeBankTransferInput {
  orderId?: string;
  orderNumber?: string;
  userId?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: Record<string, any>;
  deliveryNotes?: string;
  items: any[];
  subtotal?: number;
  deliveryFee?: number;
  discountAmount?: number;
  installationFee?: number;
  totalAmount: number;
  promoCode?: string;
  expiryMinutes?: number;
}

export interface PaystackRuntimeDeps {
  paystackSecretKey?: string;
  supabaseAdmin?: SupabaseClient | null;
  fetchImpl?: typeof fetch;
}

// In-memory store indexed by both orderNumber and reference so webhook verification
// and status checks stay synchronized alongside Supabase persistence.
const ordersByNumber = new Map<string, ServerOrderRecord>();
const ordersByReference = new Map<string, ServerOrderRecord>();

export function clearPaystackServerStoreForTests() {
  ordersByNumber.clear();
  ordersByReference.clear();
}

function saveToMemoryRegistry(record: ServerOrderRecord) {
  ordersByNumber.set(record.orderNumber, record);
  ordersByReference.set(record.reference, record);
}

export function getPaystackSecretKey(override?: string): string {
  return (
    override ||
    process.env.PAYSTACK_SECRET_KEY ||
    ''
  ).trim();
}

export function getSupabaseAdminClient(override?: SupabaseClient | null): SupabaseClient | null {
  if (override !== undefined) return override;
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).trim();
  const serviceRoleKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !supabaseUrl.startsWith('https://') || !serviceRoleKey || serviceRoleKey.length < 20) {
    return null;
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function verifyPaystackSignature(
  rawBody: Buffer | string,
  signatureHeader: string | string[] | undefined,
  secretKey: string
): boolean {
  if (!secretKey || !signatureHeader) return false;
  const sig = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
  if (!sig || typeof sig !== 'string') return false;

  const cleanSig = sig.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(cleanSig)) return false;

  const expectedHex = crypto
    .createHmac('sha512', secretKey)
    .update(rawBody)
    .digest('hex')
    .toLowerCase();

  const sigBuf = Buffer.from(cleanSig, 'utf8');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

function generateUniqueOrderNumber(): string {
  const year = new Date().getFullYear();
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const entropy = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `AJM-${year}-${randomSuffix}${entropy}`;
}

function generateUniqueTransferReference(): string {
  return `AJM_BT_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function isMissingColumnError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('column') && (msg.includes('does not exist') || msg.includes('schema cache'));
}

async function persistOrderInsert(
  supabaseAdmin: SupabaseClient | null,
  record: ServerOrderRecord
): Promise<{ persisted: boolean; error?: string }> {
  if (!supabaseAdmin) return { persisted: false };

  const fullRow: Record<string, any> = {
    id: record.id,
    user_id: record.userId,
    order_number: record.orderNumber,
    reference: record.reference,
    customer_name: record.customerName,
    customer_email: record.customerEmail,
    customer_phone: record.customerPhone,
    items: record.items,
    total_amount: record.totalAmount,
    amount: record.totalAmount,
    delivery_fee: record.deliveryFee,
    installation_fee: record.installationFee,
    payment_method: 'bank_transfer',
    payment_status: record.paymentStatus,
    payment_channel: record.paymentChannel,
    paid_at: record.paidAt,
    payment_expires_at: record.paymentExpiresAt,
    bank_transfer_details: record.bankTransferDetails,
    delivery_address: record.deliveryAddress,
    delivery_notes: record.deliveryNotes,
    status: record.status,
    tracking_history: record.trackingHistory,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  };

  let { error } = await supabaseAdmin.from('orders').insert([fullRow]);
  if (error && isMissingColumnError(error)) {
    const coreRow: Record<string, any> = {
      id: record.id,
      user_id: record.userId,
      order_number: record.orderNumber,
      reference: record.reference,
      customer_name: record.customerName,
      customer_email: record.customerEmail,
      customer_phone: record.customerPhone,
      items: record.items,
      total_amount: record.totalAmount,
      amount: record.totalAmount,
      delivery_fee: record.deliveryFee,
      installation_fee: record.installationFee,
      payment_method: 'bank_transfer',
      payment_status: record.paymentStatus,
      delivery_address: record.deliveryAddress,
      delivery_notes: record.deliveryNotes,
      status: record.status,
      tracking_history: record.trackingHistory,
      created_at: record.createdAt,
      updated_at: record.updatedAt,
    };
    const retry = await supabaseAdmin.from('orders').insert([coreRow]);
    error = retry.error;
  }

  if (error) {
    console.error('[Paystack Server] Supabase order insert error:', error.message);
    return { persisted: false, error: error.message };
  }
  return { persisted: true };
}

async function persistOrderUpdate(
  supabaseAdmin: SupabaseClient | null,
  orderNumber: string,
  reference: string,
  updates: Record<string, any>
): Promise<boolean> {
  if (!supabaseAdmin) return false;

  const fullUpdates: Record<string, any> = {
    ...updates,
    updated_at: new Date().toISOString(),
  };
  let res = await supabaseAdmin
    .from('orders')
    .update(fullUpdates)
    .eq('order_number', orderNumber)
    .select('id, order_number');

  if (res.error && isMissingColumnError(res.error)) {
    const {
      payment_channel: _pc,
      paid_at: _pa,
      payment_expires_at: _pe,
      bank_transfer_details: _btd,
      ...coreUpdates
    } = fullUpdates;
    res = await supabaseAdmin
      .from('orders')
      .update(coreUpdates)
      .eq('order_number', orderNumber)
      .select('id, order_number');
  }

  if ((!res.data || res.data.length === 0) && reference) {
    let refRes = await supabaseAdmin
      .from('orders')
      .update(fullUpdates)
      .eq('reference', reference)
      .select('id, order_number');

    if (refRes.error && isMissingColumnError(refRes.error)) {
      const {
        payment_channel: _pc,
        paid_at: _pa,
        payment_expires_at: _pe,
        bank_transfer_details: _btd,
        ...coreUpdates
      } = fullUpdates;
      refRes = await supabaseAdmin
        .from('orders')
        .update(coreUpdates)
        .eq('reference', reference)
        .select('id, order_number');
    }
    return Boolean(refRes.data && refRes.data.length > 0);
  }

  return Boolean(res.data && res.data.length > 0);
}

async function findOrderByReference(
  supabaseAdmin: SupabaseClient | null,
  reference: string
): Promise<ServerOrderRecord | null> {
  const mem = ordersByReference.get(reference);
  if (mem) return mem;

  if (!supabaseAdmin || !reference) return null;
  const { data, error } = await supabaseAdmin
    .from('orders')
    .select('*')
    .eq('reference', reference)
    .maybeSingle();

  if (error || !data) return null;
  const mapped = mapSupabaseRowToRecord(data);
  saveToMemoryRegistry(mapped);
  return mapped;
}

async function findOrderByNumber(
  supabaseAdmin: SupabaseClient | null,
  orderNumber: string
): Promise<ServerOrderRecord | null> {
  const mem = ordersByNumber.get(orderNumber);
  if (mem) return mem;

  if (!supabaseAdmin || !orderNumber) return null;
  const { data, error } = await supabaseAdmin
    .from('orders')
    .select('*')
    .eq('order_number', orderNumber)
    .maybeSingle();

  if (error || !data) return null;
  const mapped = mapSupabaseRowToRecord(data);
  saveToMemoryRegistry(mapped);
  return mapped;
}

function mapSupabaseRowToRecord(row: any): ServerOrderRecord {
  const totalAmount = Number(row.total_amount ?? row.amount ?? 0);
  const bt = row.bank_transfer_details || null;
  return {
    id: String(row.id),
    userId: row.user_id || null,
    orderNumber: String(row.order_number),
    reference: String(row.reference || bt?.reference || ''),
    customerName: String(row.customer_name || 'Customer'),
    customerEmail: String(row.customer_email || ''),
    customerPhone: String(row.customer_phone || ''),
    items: Array.isArray(row.items) ? row.items : [],
    deliveryFee: Number(row.delivery_fee || 0),
    installationFee: Number(row.installation_fee || 0),
    totalAmount,
    expectedAmountKobo: bt?.amountKobo ? Number(bt.amountKobo) : Math.round(totalAmount * 100),
    status: String(row.status || 'placed'),
    paymentMethod: String(row.payment_method || 'bank_transfer'),
    paymentStatus: (row.payment_status || 'pending') as GatewayTransferStatus | 'verified',
    paymentChannel: String(row.payment_channel || 'Paystack Bank Transfer'),
    paidAt: row.paid_at ? String(row.paid_at) : null,
    paymentExpiresAt: String(row.payment_expires_at || bt?.expiresAt || ''),
    bankTransferDetails: bt || {
      bankName: '',
      accountNumber: '',
      accountName: '',
      reference: String(row.reference || ''),
      amount: totalAmount,
      amountKobo: Math.round(totalAmount * 100),
      currency: 'NGN',
      expiresAt: String(row.payment_expires_at || ''),
      gatewayStatus: (row.payment_status || 'pending') as GatewayTransferStatus,
      assignedAt: String(row.created_at || new Date().toISOString()),
      updatedAt: String(row.updated_at || new Date().toISOString()),
    },
    deliveryAddress: row.delivery_address || {},
    deliveryNotes: row.delivery_notes || null,
    trackingHistory: Array.isArray(row.tracking_history) ? row.tracking_history : [],
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function buildPendingTrackingHistory(reference: string, createdLabel: string) {
  return [
    {
      status: 'placed',
      title: 'Order Placed',
      description: 'Order logged and temporary Paystack virtual bank account issued.',
      timestamp: createdLabel,
      completed: true,
    },
    {
      status: 'confirmed',
      title: 'Awaiting Bank Transfer Confirmation',
      description: `Waiting for Paystack webhook confirmation (Ref: ${reference}).`,
      timestamp: 'Pending',
      completed: false,
    },
    {
      status: 'processing',
      title: 'Quality Testing & Packaging',
      description: 'Bench testing lights and secure packaging.',
      timestamp: 'Pending',
      completed: false,
    },
    {
      status: 'dispatched',
      title: 'Dispatched',
      description: 'Item assigned to courier transit route.',
      timestamp: 'Pending',
      completed: false,
    },
    {
      status: 'out_for_delivery',
      title: 'Out for Delivery',
      description: 'Courier delivery agent on the way to your address.',
      timestamp: 'Pending',
      completed: false,
    },
    {
      status: 'delivered',
      title: 'Delivered',
      description: 'Order handed over successfully.',
      timestamp: 'Pending',
      completed: false,
    },
  ];
}

export async function createPaystackBankTransferOrder(
  input: InitializeBankTransferInput,
  deps: PaystackRuntimeDeps = {}
): Promise<{
  statusCode: number;
  success: boolean;
  error?: string;
  errorCode?: string;
  order?: ServerOrderRecord;
  bankTransfer?: BankTransferDetails;
  persistedToSupabase?: boolean;
}> {
  const secretKey = getPaystackSecretKey(deps.paystackSecretKey);
  if (!secretKey || !secretKey.startsWith('sk_')) {
    return {
      statusCode: 503,
      success: false,
      error:
        'Paystack secret key (PAYSTACK_SECRET_KEY) is not configured on the server. Add your Paystack sk_test_ or sk_live_ key to environment variables.',
    };
  }

  const supabaseAdmin = getSupabaseAdminClient(deps.supabaseAdmin);
  const fetchFn = deps.fetchImpl || fetch;

  const cleanEmail = String(input.customerEmail || '').trim();
  const cleanName = String(input.customerName || '').trim();
  const cleanPhone = String(input.customerPhone || '').trim();
  if (!cleanEmail || !cleanEmail.includes('@') || !cleanName) {
    return {
      statusCode: 400,
      success: false,
      error: 'Valid customer name and email address are required for Paystack Bank Transfer.',
    };
  }

  let existingOrder: ServerOrderRecord | null = null;
  if (input.orderNumber) {
    existingOrder = await findOrderByNumber(supabaseAdmin, String(input.orderNumber).trim());
    if (existingOrder && (existingOrder.paymentStatus === 'paid' || existingOrder.paymentStatus === 'verified')) {
      return {
        statusCode: 409,
        success: false,
        error: `Order #${existingOrder.orderNumber} has already been paid.`,
      };
    }
  }

  const authoritativeAmount = existingOrder
    ? existingOrder.totalAmount
    : Number(input.totalAmount || 0);

  if (!Number.isFinite(authoritativeAmount) || authoritativeAmount <= 0) {
    return {
      statusCode: 400,
      success: false,
      error: 'Order total amount must be greater than zero.',
    };
  }

  const amountKobo = Math.round(authoritativeAmount * 100);
  if (amountKobo < 10000) {
    return {
      statusCode: 400,
      success: false,
      error: 'Minimum Paystack bank transfer amount is ₦100.',
    };
  }

  if (!existingOrder && (!Array.isArray(input.items) || input.items.length === 0)) {
    return {
      statusCode: 400,
      success: false,
      error: 'Order must contain at least one item.',
    };
  }

  const orderId = existingOrder?.id || input.orderId || crypto.randomUUID();
  const orderNumber = existingOrder?.orderNumber || generateUniqueOrderNumber();
  const reference = generateUniqueTransferReference();

  // Paystack enforces 15 minutes minimum to 8 hours maximum for bank_transfer expiry.
  const boundedMinutes = Math.min(480, Math.max(15, Number(input.expiryMinutes || 30)));
  const requestedExpiresAt = new Date(Date.now() + boundedMinutes * 60 * 1000).toISOString();

  const paystackRes = await fetchFn('https://api.paystack.co/charge', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: cleanEmail,
      amount: amountKobo,
      currency: 'NGN',
      reference,
      bank_transfer: {
        account_expires_at: requestedExpiresAt,
      },
      metadata: {
        order_id: orderId,
        order_number: orderNumber,
        customer_name: cleanName,
        customer_phone: cleanPhone,
        channel: 'paystack_bank_transfer',
      },
    }),
  });

  const paystackPayload: any = await paystackRes.json().catch(() => null);
  if (!paystackRes.ok || !paystackPayload?.status) {
    const gatewayCode = String(
      paystackPayload?.code || paystackPayload?.type || `HTTP_${paystackRes.status}`
    ).trim();
    const gatewayMsg =
      paystackPayload?.message ||
      paystackPayload?.data?.message ||
      `Paystack charge initialization failed (HTTP ${paystackRes.status}).`;

    console.error('[Paystack Charge Error]', {
      requestedUrl: 'https://api.paystack.co/charge',
      httpStatus: paystackRes.status,
      errorCode: gatewayCode,
      message: gatewayMsg,
      orderNumber,
      reference,
      amountKobo,
    });

    return {
      statusCode: paystackRes.status >= 400 && paystackRes.status < 500 ? paystackRes.status : 502,
      success: false,
      error: gatewayMsg,
      errorCode: gatewayCode,
    };
  }

  const data = paystackPayload.data || {};
  const bt = data.bank_transfer || data;

  const accountNumber = String(bt?.account_number || data?.account_number || '').trim();
  const bankName = String(
    bt?.bank?.name || data?.bank?.name || bt?.bank_name || data?.bank_name || ''
  ).trim();
  const accountName = String(
    bt?.account_name || data?.account_name || ''
  ).trim();
  const returnedReference = String(data?.reference || reference).trim();
  const expiresAt = String(
    bt?.account_expires_at || data?.account_expires_at || requestedExpiresAt
  ).trim();
  const note = String(bt?.note || data?.display_text || '').trim();

  if (!accountNumber || !bankName) {
    console.error('[Paystack Charge Missing Virtual Account]', {
      endpoint: 'POST /charge',
      httpStatus: paystackRes.status,
      gatewayStatus: data?.status,
      gatewayResponse: data?.gateway_response,
      orderNumber,
      reference,
    });
    return {
      statusCode: 502,
      success: false,
      error:
        data?.gateway_response ||
        'Paystack did not return temporary virtual bank account details. Confirm "Pay with Bank Transfer" is enabled in your Paystack Dashboard.',
      errorCode: 'MISSING_BANK_TRANSFER_DETAILS',
    };
  }

  const nowIso = new Date().toISOString();
  const bankTransferDetails: BankTransferDetails = {
    bankName,
    accountNumber,
    accountName: accountName || 'Paystack Checkout',
    reference: returnedReference,
    amount: authoritativeAmount,
    amountKobo,
    currency: 'NGN',
    expiresAt,
    gatewayStatus: 'pending',
    note: note || undefined,
    assignedAt: nowIso,
    updatedAt: nowIso,
  };

  const createdTimeLabel = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (existingOrder) {
    const updatedRecord: ServerOrderRecord = {
      ...existingOrder,
      reference: returnedReference,
      paymentMethod: 'bank_transfer',
      paymentStatus: 'pending',
      paymentChannel: 'Paystack Bank Transfer',
      paymentExpiresAt: expiresAt,
      bankTransferDetails,
      updatedAt: nowIso,
    };
    saveToMemoryRegistry(updatedRecord);
    const updatedDb = await persistOrderUpdate(supabaseAdmin, orderNumber, returnedReference, {
      reference: returnedReference,
      payment_method: 'bank_transfer',
      payment_status: 'pending',
      payment_channel: 'Paystack Bank Transfer',
      payment_expires_at: expiresAt,
      bank_transfer_details: bankTransferDetails,
    });
    return {
      statusCode: 200,
      success: true,
      order: updatedRecord,
      bankTransfer: bankTransferDetails,
      persistedToSupabase: updatedDb,
    };
  }

  const newRecord: ServerOrderRecord = {
    id: orderId,
    userId: input.userId ?? null,
    orderNumber,
    reference: returnedReference,
    customerName: cleanName,
    customerEmail: cleanEmail,
    customerPhone: cleanPhone,
    items: input.items,
    subtotal: Number(input.subtotal ?? authoritativeAmount),
    deliveryFee: Number(input.deliveryFee ?? 0),
    discountAmount: Number(input.discountAmount ?? 0),
    installationFee: Number(input.installationFee ?? 0),
    totalAmount: authoritativeAmount,
    expectedAmountKobo: amountKobo,
    status: 'placed',
    paymentMethod: 'bank_transfer',
    paymentStatus: 'pending',
    paymentChannel: 'Paystack Bank Transfer',
    paidAt: null,
    paymentExpiresAt: expiresAt,
    bankTransferDetails,
    deliveryAddress: input.deliveryAddress || {},
    deliveryNotes: input.deliveryNotes || null,
    trackingHistory: buildPendingTrackingHistory(returnedReference, createdTimeLabel),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  saveToMemoryRegistry(newRecord);
  const insertRes = await persistOrderInsert(supabaseAdmin, newRecord);

  return {
    statusCode: 200,
    success: true,
    order: newRecord,
    bankTransfer: bankTransferDetails,
    persistedToSupabase: insertRes.persisted,
  };
}

export async function handlePaystackWebhook(
  params: {
    rawBody: Buffer | string;
    signatureHeader: string | string[] | undefined;
    parsedBody: any;
  },
  deps: PaystackRuntimeDeps = {}
): Promise<{
  statusCode: number;
  body: Record<string, any>;
  matchedOrder?: ServerOrderRecord;
}> {
  const secretKey = getPaystackSecretKey(deps.paystackSecretKey);
  if (!secretKey) {
    return {
      statusCode: 500,
      body: { error: 'Paystack secret key is not configured on server.' },
    };
  }

  const isSignatureValid = verifyPaystackSignature(
    params.rawBody,
    params.signatureHeader,
    secretKey
  );
  if (!isSignatureValid) {
    return {
      statusCode: 401,
      body: { error: 'Invalid Paystack webhook signature.' },
    };
  }

  const payload = params.parsedBody || {};
  const event = String(payload.event || '').trim();
  const data = payload.data || {};
  const reference = String(data.reference || '').trim();

  if (!reference) {
    return {
      statusCode: 200,
      body: { received: true, ignored: true, reason: 'Webhook missing transaction reference.' },
    };
  }

  const supabaseAdmin = getSupabaseAdminClient(deps.supabaseAdmin);
  if (!supabaseAdmin && deps.supabaseAdmin === undefined) {
    console.warn(
      '[Paystack Webhook] SUPABASE_SERVICE_ROLE_KEY or SUPABASE_URL missing; falling back to in-memory registry.'
    );
  }
  const order = await findOrderByReference(supabaseAdmin, reference);

  if (!order) {
    return {
      statusCode: 200,
      body: { received: true, ignored: true, reason: `No matching order found for reference ${reference}.` },
    };
  }

  if (order.reference !== reference) {
    return {
      statusCode: 200,
      body: { received: true, ignored: true, reason: 'Reference mismatch.' },
    };
  }

  const nowIso = new Date().toISOString();

  if (event === 'charge.success') {
    if (order.paymentStatus === 'paid' || order.paymentStatus === 'verified') {
      return {
        statusCode: 200,
        body: { received: true, alreadyProcessed: true, orderNumber: order.orderNumber },
        matchedOrder: order,
      };
    }

    const txStatus = String(data.status || '').toLowerCase();
    const currency = String(data.currency || '').toUpperCase();
    const paidAmountKobo = Number(data.amount);

    if (txStatus !== 'success') {
      return {
        statusCode: 200,
        body: { received: true, ignored: true, reason: `Unexpected transaction status: ${txStatus}` },
      };
    }

    if (currency !== 'NGN') {
      return {
        statusCode: 400,
        body: { error: `Currency mismatch: expected NGN, received ${currency}` },
      };
    }

    if (!Number.isFinite(paidAmountKobo) || paidAmountKobo !== order.expectedAmountKobo) {
      const mismatchReason = `Amount mismatch: expected ${order.expectedAmountKobo} kobo, received ${paidAmountKobo} kobo.`;
      const flaggedDetails: BankTransferDetails = {
        ...order.bankTransferDetails,
        gatewayStatus: 'failed',
        failureReason: mismatchReason,
        updatedAt: nowIso,
      };
      const updatedMismatch: ServerOrderRecord = {
        ...order,
        paymentStatus: 'failed',
        bankTransferDetails: flaggedDetails,
        updatedAt: nowIso,
      };
      saveToMemoryRegistry(updatedMismatch);
      await persistOrderUpdate(supabaseAdmin, order.orderNumber, reference, {
        payment_status: 'failed',
        bank_transfer_details: flaggedDetails,
      });

      return {
        statusCode: 400,
        body: { error: mismatchReason, orderNumber: order.orderNumber },
        matchedOrder: updatedMismatch,
      };
    }

    const paidAtIso = data.paid_at ? String(data.paid_at) : nowIso;
    const confirmedLabel = new Date(paidAtIso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    const updatedHistory = (order.trackingHistory || []).map((step: any) =>
      step.status === 'confirmed'
        ? {
            ...step,
            title: 'Payment Confirmed & Verified',
            description: `Paystack bank transfer verified via webhook (Ref: ${reference}).`,
            timestamp: confirmedLabel,
            completed: true,
          }
        : step
    );

    const paidDetails: BankTransferDetails = {
      ...order.bankTransferDetails,
      gatewayStatus: 'paid',
      failureReason: undefined,
      updatedAt: nowIso,
    };

    const updatedOrder: ServerOrderRecord = {
      ...order,
      paymentStatus: 'paid',
      status: order.status === 'placed' || order.status === 'pending' ? 'confirmed' : order.status,
      paymentChannel: 'Paystack Bank Transfer',
      paidAt: paidAtIso,
      bankTransferDetails: paidDetails,
      trackingHistory: updatedHistory,
      updatedAt: nowIso,
    };

    saveToMemoryRegistry(updatedOrder);
    await persistOrderUpdate(supabaseAdmin, order.orderNumber, reference, {
      payment_status: 'paid',
      status: updatedOrder.status,
      payment_channel: 'Paystack Bank Transfer',
      paid_at: paidAtIso,
      bank_transfer_details: paidDetails,
      tracking_history: updatedHistory,
    });

    return {
      statusCode: 200,
      body: {
        received: true,
        verified: true,
        orderNumber: updatedOrder.orderNumber,
        reference,
        paymentStatus: 'paid',
      },
      matchedOrder: updatedOrder,
    };
  }

  if (event === 'charge.failed' || event === 'charge.expired' || event === 'charge.abandoned') {
    if (order.paymentStatus === 'paid' || order.paymentStatus === 'verified') {
      return {
        statusCode: 200,
        body: { received: true, alreadyProcessed: true, orderNumber: order.orderNumber },
        matchedOrder: order,
      };
    }

    const mappedStatus: GatewayTransferStatus =
      event === 'charge.expired'
        ? 'expired'
        : event === 'charge.abandoned'
        ? 'abandoned'
        : 'failed';

    const reason = String(data.gateway_response || data.message || `Paystack event: ${event}`);
    const updatedDetails: BankTransferDetails = {
      ...order.bankTransferDetails,
      gatewayStatus: mappedStatus,
      failureReason: reason,
      updatedAt: nowIso,
    };

    const updatedOrder: ServerOrderRecord = {
      ...order,
      paymentStatus: mappedStatus,
      bankTransferDetails: updatedDetails,
      updatedAt: nowIso,
    };
    saveToMemoryRegistry(updatedOrder);
    await persistOrderUpdate(supabaseAdmin, order.orderNumber, reference, {
      payment_status: mappedStatus,
      bank_transfer_details: updatedDetails,
    });

    return {
      statusCode: 200,
      body: {
        received: true,
        orderNumber: updatedOrder.orderNumber,
        reference,
        paymentStatus: mappedStatus,
      },
      matchedOrder: updatedOrder,
    };
  }

  return {
    statusCode: 200,
    body: { received: true, ignored: true, event },
  };
}

export async function getPaystackTransferStatus(
  orderNumber: string,
  reference: string,
  deps: PaystackRuntimeDeps = {}
): Promise<{
  statusCode: number;
  body: Record<string, any>;
}> {
  const cleanOrderNum = String(orderNumber || '').trim();
  const cleanRef = String(reference || '').trim();

  if (!cleanOrderNum || !cleanRef) {
    return {
      statusCode: 400,
      body: { error: 'Both orderNumber and reference are required.' },
    };
  }

  const supabaseAdmin = getSupabaseAdminClient(deps.supabaseAdmin);
  const order = await findOrderByNumber(supabaseAdmin, cleanOrderNum);

  if (!order || order.reference !== cleanRef) {
    return {
      statusCode: 404,
      body: { error: 'Order transfer session not found for provided reference.' },
    };
  }

  // Only inspect Paystack Verify API while still pending to surface failed/abandoned/expired states.
  // Successful transfer confirmation ('paid') strictly waits for verified Paystack webhook events.
  let awaitingWebhookConfirmation = false;

  if (order.paymentStatus === 'pending') {
    const nowIso = new Date().toISOString();
    const expiresMs = Date.parse(order.bankTransferDetails?.expiresAt || order.paymentExpiresAt || '');

    const secretKey = getPaystackSecretKey(deps.paystackSecretKey);
    const fetchFn = deps.fetchImpl || fetch;

    if (secretKey && secretKey.startsWith('sk_')) {
      try {
        const verifyRes = await fetchFn(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(cleanRef)}`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${secretKey}`,
            },
          }
        );
        const verifyPayload: any = await verifyRes.json().catch(() => null);
        const gatewayState = String(verifyPayload?.data?.status || '').toLowerCase();

        if (gatewayState === 'failed' || gatewayState === 'abandoned') {
          const nextState: GatewayTransferStatus =
            gatewayState === 'failed' ? 'failed' : 'abandoned';
          const reason = String(
            verifyPayload?.data?.gateway_response || `Transaction ${nextState} at Paystack.`
          );
          const updatedDetails: BankTransferDetails = {
            ...order.bankTransferDetails,
            gatewayStatus: nextState,
            failureReason: reason,
            updatedAt: nowIso,
          };
          const updatedOrder: ServerOrderRecord = {
            ...order,
            paymentStatus: nextState,
            bankTransferDetails: updatedDetails,
            updatedAt: nowIso,
          };
          saveToMemoryRegistry(updatedOrder);
          await persistOrderUpdate(supabaseAdmin, order.orderNumber, cleanRef, {
            payment_status: nextState,
            bank_transfer_details: updatedDetails,
          });
          return {
            statusCode: 200,
            body: {
              orderNumber: updatedOrder.orderNumber,
              reference: updatedOrder.reference,
              paymentStatus: updatedOrder.paymentStatus,
              orderStatus: updatedOrder.status,
              paymentChannel: updatedOrder.paymentChannel,
              paidAt: updatedOrder.paidAt,
              bankTransferDetails: updatedOrder.bankTransferDetails,
              awaitingWebhookConfirmation: false,
            },
          };
        }

        if (gatewayState === 'success') {
          awaitingWebhookConfirmation = true;
        }
      } catch {
        // Non-fatal: continue with local expiry & database state check
      }
    }

    if (!awaitingWebhookConfirmation && Number.isFinite(expiresMs) && Date.now() > expiresMs) {
      const expiredDetails: BankTransferDetails = {
        ...order.bankTransferDetails,
        gatewayStatus: 'expired',
        failureReason: 'This temporary virtual account has expired before payment confirmation.',
        updatedAt: nowIso,
      };
      const expiredOrder: ServerOrderRecord = {
        ...order,
        paymentStatus: 'expired',
        bankTransferDetails: expiredDetails,
        updatedAt: nowIso,
      };
      saveToMemoryRegistry(expiredOrder);
      await persistOrderUpdate(supabaseAdmin, order.orderNumber, cleanRef, {
        payment_status: 'expired',
        bank_transfer_details: expiredDetails,
      });

      return {
        statusCode: 200,
        body: {
          orderNumber: expiredOrder.orderNumber,
          reference: expiredOrder.reference,
          paymentStatus: expiredOrder.paymentStatus,
          orderStatus: expiredOrder.status,
          paymentChannel: expiredOrder.paymentChannel,
          paidAt: expiredOrder.paidAt,
          bankTransferDetails: expiredOrder.bankTransferDetails,
          awaitingWebhookConfirmation: false,
        },
      };
    }
  }

  return {
    statusCode: 200,
    body: {
      orderNumber: order.orderNumber,
      reference: order.reference,
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
      paymentChannel: order.paymentChannel,
      paidAt: order.paidAt,
      bankTransferDetails: order.bankTransferDetails,
      awaitingWebhookConfirmation,
    },
  };
}
