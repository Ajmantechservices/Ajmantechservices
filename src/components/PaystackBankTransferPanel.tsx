import React, { useState, useEffect, useCallback } from 'react';
import {
  Building,
  Clock,
  Copy,
  CheckCircle2,
  RefreshCw,
  AlertTriangle,
  XCircle,
  ShieldCheck,
  ArrowRight,
  Info,
} from 'lucide-react';
import { BankTransferDetails, Order } from '../types';
import { useStore } from '../context/StoreContext';

interface PaystackBankTransferPanelProps {
  order: Order;
  onPaymentConfirmed?: () => void;
  onRegenerateTransfer?: (
    updatedDetails: BankTransferDetails,
    newReference: string
  ) => void;
}

export const PaystackBankTransferPanel: React.FC<PaystackBankTransferPanelProps> = ({
  order,
  onPaymentConfirmed,
  onRegenerateTransfer,
}) => {
  const { formatNaira, showToast, syncOrderTransferState } = useStore();
  const [details, setDetails] = useState<BankTransferDetails | undefined>(
    order.bankTransferDetails
  );
  const [paymentStatus, setPaymentStatus] = useState<Order['paymentStatus']>(
    order.paymentStatus
  );
  const [awaitingWebhook, setAwaitingWebhook] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [copiedField, setCopiedField] = useState<'account' | 'reference' | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    setDetails(order.bankTransferDetails);
    setPaymentStatus(order.paymentStatus);
  }, [order.bankTransferDetails, order.paymentStatus]);

  // Compute remaining countdown directly from Paystack's expiresAt timestamp
  useEffect(() => {
    const computeRemaining = () => {
      const expiresIso = details?.expiresAt || order.paymentExpiresAt;
      if (!expiresIso) {
        setSecondsLeft(0);
        return;
      }
      const diff = Math.floor((Date.parse(expiresIso) - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, Number.isFinite(diff) ? diff : 0));
    };

    computeRemaining();
    if (paymentStatus !== 'pending') return;

    const timer = setInterval(computeRemaining, 1000);
    return () => clearInterval(timer);
  }, [details?.expiresAt, order.paymentExpiresAt, paymentStatus]);

  const checkTransferStatus = useCallback(
    async (manual = false) => {
      const ref = details?.reference || order.paymentReference;
      if (!order.orderNumber || !ref) return;

      if (manual) setIsChecking(true);
      try {
        const res = await fetch(
          `/api/paystack/transfer-status?orderNumber=${encodeURIComponent(
            order.orderNumber
          )}&reference=${encodeURIComponent(ref)}`
        );
        const data = await res.json();
        if (!res.ok) {
          if (manual) {
            showToast(data?.error || 'Could not refresh transfer status.', 'error');
          }
          return;
        }

        const nextPaymentStatus = (data.paymentStatus || 'pending') as Order['paymentStatus'];
        const nextDetails: BankTransferDetails | undefined =
          data.bankTransferDetails || details;

        setPaymentStatus(nextPaymentStatus);
        if (nextDetails) setDetails(nextDetails);
        setAwaitingWebhook(Boolean(data.awaitingWebhookConfirmation));

        syncOrderTransferState(order.orderNumber, {
          paymentStatus: nextPaymentStatus,
          orderStatus: data.orderStatus,
          paymentReference: data.reference || ref,
          paymentChannel: data.paymentChannel || 'Paystack Bank Transfer',
          paidAt: data.paidAt || null,
          bankTransferDetails: nextDetails,
        });

        if (nextPaymentStatus === 'paid' || nextPaymentStatus === 'verified') {
          showToast(`Payment verified for Order #${order.orderNumber}!`, 'success');
          onPaymentConfirmed?.();
        } else if (manual) {
          if (nextPaymentStatus === 'expired') {
            showToast('Temporary bank account expired. Generate a new one below.', 'error');
          } else if (nextPaymentStatus === 'failed' || nextPaymentStatus === 'abandoned') {
            showToast(
              nextDetails?.failureReason || `Transfer marked as ${nextPaymentStatus}.`,
              'error'
            );
          } else if (data.awaitingWebhookConfirmation) {
            showToast('Transfer received — waiting for final Paystack webhook verification.', 'info');
          } else {
            showToast('Transfer still pending confirmation.', 'info');
          }
        }
      } catch {
        if (manual) {
          showToast('Network error while checking transfer status.', 'error');
        }
      } finally {
        if (manual) setIsChecking(false);
      }
    },
    [
      details,
      order.orderNumber,
      order.paymentReference,
      showToast,
      syncOrderTransferState,
      onPaymentConfirmed,
    ]
  );

  // Poll automatically while pending
  useEffect(() => {
    if (paymentStatus !== 'pending' || !(details?.reference || order.paymentReference)) {
      return;
    }
    const interval = setInterval(() => {
      void checkTransferStatus(false);
    }, 5000);
    return () => clearInterval(interval);
  }, [paymentStatus, details?.reference, order.paymentReference, checkTransferStatus]);

  const handleGenerateNewAccount = async () => {
    setIsRegenerating(true);
    try {
      const amount = order.total ?? order.totalAmount ?? details?.amount ?? 0;
      const compactItems = (order.items || []).map((item) => ({
        ...item,
        image: item.image?.startsWith('data:') ? '' : item.image,
        productImage: item.productImage?.startsWith('data:') ? '' : item.productImage,
      }));
      const res = await fetch('/api/paystack/bank-transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          orderNumber: order.orderNumber,
          userId: order.userId || null,
          customerName: order.customer?.fullName || order.customerName || 'Valued Customer',
          customerEmail: order.customer?.email || order.customerEmail || '',
          customerPhone: order.customer?.phone || order.customerPhone || '',
          deliveryAddress: order.deliveryAddress || order.customer || {},
          items: compactItems,
          totalAmount: amount,
        }),
      });
      const rawText = await res.text().catch(() => '');
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }
      if (!res.ok || !data?.success || !data?.bankTransfer) {
        showToast(
          data?.error ||
            `Could not generate a new temporary virtual account (HTTP ${res.status}).`,
          'error'
        );
        return;
      }

      const freshDetails = data.bankTransfer as BankTransferDetails;
      setDetails(freshDetails);
      setPaymentStatus('pending');
      setAwaitingWebhook(false);

      syncOrderTransferState(order.orderNumber, {
        paymentStatus: 'pending',
        paymentReference: freshDetails.reference,
        paymentChannel: 'Paystack Bank Transfer',
        bankTransferDetails: freshDetails,
      });

      onRegenerateTransfer?.(freshDetails, freshDetails.reference);
      showToast('A new temporary virtual bank account has been generated.', 'success');
    } catch {
      showToast('Failed to request a new Paystack bank transfer account.', 'error');
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleCopy = (value: string, field: 'account' | 'reference', label: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedField(field);
    showToast(`${label} copied to clipboard!`);
    setTimeout(() => setCopiedField(null), 2500);
  };

  const formatCountdown = (totalSeconds: number) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const formatExpiryTimestamp = (iso?: string) => {
    if (!iso) return 'N/A';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const amountPayable = order.total ?? order.totalAmount ?? details?.amount ?? 0;
  const isPaid = paymentStatus === 'paid' || paymentStatus === 'verified';
  const isInactive =
    paymentStatus === 'expired' ||
    paymentStatus === 'failed' ||
    paymentStatus === 'abandoned';

  if (isPaid) {
    return (
      <div className="p-6 rounded-3xl bg-emerald-50 border border-emerald-200 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-emerald-900 font-bold text-sm sm:text-base">
            <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
            <span>Bank Transfer Verified & Confirmed</span>
          </div>
          <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-mono font-bold uppercase">
            PAID
          </span>
        </div>
        <p className="text-xs text-emerald-800 leading-relaxed">
          Paystack confirmed your transfer of <strong>{formatNaira(amountPayable)}</strong> for Order{' '}
          <strong className="font-mono">#{order.orderNumber}</strong>.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-white rounded-2xl border border-emerald-200 text-xs">
          <div>
            <span className="text-slate-400 block text-[11px]">Transaction Reference</span>
            <strong className="font-mono text-slate-900 break-all">
              {details?.reference || order.paymentReference}
            </strong>
          </div>
          <div>
            <span className="text-slate-400 block text-[11px]">Bank Used</span>
            <strong className="text-slate-900">{details?.bankName || 'Paystack Bank Transfer'}</strong>
          </div>
          <div>
            <span className="text-slate-400 block text-[11px]">Verified At</span>
            <strong className="text-slate-900">
              {order.paidAt ? new Date(order.paidAt).toLocaleString() : 'Just now'}
            </strong>
          </div>
        </div>
        {onPaymentConfirmed && (
          <button
            type="button"
            onClick={onPaymentConfirmed}
            className="w-full sm:w-auto py-3 px-6 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <span>Continue to Official Receipt</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-7 space-y-5 shadow-xs">
      {/* Header Status Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-50 text-[#0047AB] flex items-center justify-center shrink-0">
            <Building className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-extrabold text-[#002D72] text-sm sm:text-base">
              Paystack Temporary Bank Transfer Account
            </h3>
            <p className="text-xs text-slate-500">
              Order <strong className="font-mono text-[#002D72]">#{order.orderNumber}</strong> • Single-use dynamic account
            </p>
          </div>
        </div>

        {isInactive ? (
          <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 text-[11px] font-mono font-bold uppercase flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5" />
            {paymentStatus}
          </span>
        ) : (
          <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-mono font-bold flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            Expires in {formatCountdown(secondsLeft)}
          </span>
        )}
      </div>

      {/* Inactive (Expired / Failed / Abandoned) State */}
      {isInactive && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 space-y-3 text-xs">
          <div className="flex items-start gap-2.5 text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold uppercase tracking-wide">
                Transfer Session {paymentStatus}
              </p>
              <p className="text-red-800 font-light">
                {details?.failureReason ||
                  'This temporary bank account is no longer active. Please generate a fresh temporary account to complete payment for this order.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isRegenerating}
            onClick={handleGenerateNewAccount}
            className="py-2.5 px-5 rounded-full bg-[#0047AB] hover:bg-[#002D72] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
            <span>
              {isRegenerating
                ? 'Generating New Paystack Account...'
                : 'Generate New Temporary Bank Account'}
            </span>
          </button>
        </div>
      )}

      {/* Paystack API Virtual Account Details */}
      {details ? (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <span className="text-[11px] text-slate-500 block">Exact Amount to Transfer</span>
              <span className="text-xl sm:text-2xl font-black text-[#002D72] font-mono">
                {formatNaira(amountPayable)}
              </span>
            </div>
            <div className="sm:text-right">
              <span className="text-[11px] text-slate-500 block">Expires At</span>
              <span className="text-xs font-bold text-slate-800">
                {formatExpiryTimestamp(details.expiresAt)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
              <span className="text-[11px] text-slate-400 block mb-0.5">Bank Name</span>
              <span className="font-extrabold text-slate-900 text-sm">{details.bankName}</span>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
              <span className="text-[11px] text-slate-400 block mb-0.5">Account Name</span>
              <span className="font-bold text-slate-900 text-sm break-words">
                {details.accountName}
              </span>
            </div>
          </div>

          {/* Account Number Copy Card */}
          <div className="bg-white p-4 rounded-xl border-2 border-[#0047AB]/25 flex items-center justify-between gap-3">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                Temporary Account Number
              </span>
              <span className="font-mono text-2xl sm:text-3xl font-black text-[#0047AB] tracking-wider">
                {details.accountNumber}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(details.accountNumber, 'account', 'Account number')}
              className="py-2.5 px-4 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#002D72] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedField === 'account' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          {/* Transaction Reference */}
          <div className="flex items-center justify-between gap-2 text-xs bg-white px-3.5 py-2.5 rounded-xl border border-slate-200/80">
            <div className="min-w-0">
              <span className="text-[10px] text-slate-400 block">Paystack Transaction Reference</span>
              <span className="font-mono font-bold text-slate-800 break-all">
                {details.reference}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(details.reference, 'reference', 'Transaction reference')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Copy className="w-3 h-3" />
              <span>{copiedField === 'reference' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
          <p className="font-semibold">
            No active temporary virtual account is attached to this order yet.
          </p>
          <button
            type="button"
            disabled={isRegenerating}
            onClick={handleGenerateNewAccount}
            className="py-2.5 px-4 rounded-full bg-[#0047AB] hover:bg-[#002D72] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
          >
            {isRegenerating ? 'Generating Account...' : 'Generate Temporary Bank Account'}
          </button>
        </div>
      )}

      {/* Customer Transfer Instructions */}
      <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-100 text-xs space-y-2 text-slate-700">
        <div className="flex items-center gap-1.5 font-bold text-[#002D72]">
          <Info className="w-4 h-4 text-[#0047AB]" />
          <span>Transfer Instructions</span>
        </div>
        <ol className="list-decimal list-inside space-y-1 text-[11px] sm:text-xs text-slate-600 leading-relaxed">
          <li>Open your Nigerian banking app, mobile wallet, or USSD transfer menu.</li>
          <li>
            Transfer the <strong>exact amount ({formatNaira(amountPayable)})</strong> to the account details displayed above before the timer expires.
          </li>
          <li>
            This virtual account is generated uniquely for Order <strong>#{order.orderNumber}</strong> only. Never reuse it for another order.
          </li>
          <li>
            Keep this page open—once Paystack verifies your transfer webhook, your order is automatically confirmed.
          </li>
        </ol>
      </div>

      {/* Live Status Actions */}
      {!isInactive && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
          <div className="text-[11px] text-slate-500 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse inline-block" />
            <span>
              {awaitingWebhook
                ? 'Transfer detected — awaiting final Paystack webhook confirmation...'
                : 'Listening for Paystack webhook confirmation automatically...'}
            </span>
          </div>

          <button
            type="button"
            disabled={isChecking}
            onClick={() => checkTransferStatus(true)}
            className="w-full sm:w-auto py-3 px-5 rounded-full bg-[#0047AB] hover:bg-[#002D72] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
            <span>{isChecking ? 'Checking...' : "I've Sent the Transfer — Check Status"}</span>
          </button>
        </div>
      )}
    </div>
  );
};
