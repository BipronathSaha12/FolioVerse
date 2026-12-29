import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Lock,
  Clock,
  Copy,
  Check,
  Send,
  Hash,
} from 'lucide-react';
import { orderService } from '../services/api';

const MERCHANT_SEND_MONEY_NUMBER = '01305491964';

/**
 * Manual Send Money MFS Payment Modal for bKash, Nagad, and Rocket.
 * Workflow:
 * 1. Displays merchant Personal Send Money number (01305491964) with 1-click copy.
 * 2. Buyer sends exact payable amount from their bKash/Nagad/Rocket mobile app.
 * 3. Buyer enters their sender mobile number and Transaction ID (TrxID) and clicks Send/Submit.
 * 4. Order remains in 'pending' payment_status until Store Admin verifies the TrxID and approves it.
 * 5. Closing/Cancelling before submission calls gatewayCancel and restores reserved inventory.
 */
export function MfsGatewayModal({
  isOpen,
  onClose,
  order,
  provider = 'bkash',
  onPaymentSuccess,
  onPaymentCancel,
}) {
  const [step, setStep] = useState('submit_proof'); // 'submit_proof' | 'submitted'
  const [sessionId, setSessionId] = useState('');
  const [sessionData, setSessionData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [senderNumber, setSenderNumber] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [copiedMerchant, setCopiedMerchant] = useState(false);
  const [copiedTrx, setCopiedTrx] = useState(false);
  const [sessionSecondsLeft, setSessionSecondsLeft] = useState(600);
  const [paymentResult, setPaymentResult] = useState(null);

  const theme = {
    bkash: {
      name: 'bKash',
      shortCode: '16247',
      headerBg: 'bg-gradient-to-r from-[#b30e56] to-[#E2136E]',
      accentBg: 'bg-[#E2136E]/10',
      accentBorder: 'border-[#E2136E]/30',
      accentText: 'text-[#E2136E]',
      btnBg: 'bg-[#E2136E] hover:bg-[#c4105f]',
      badge: 'bKash Send Money',
    },
    nagad: {
      name: 'Nagad',
      shortCode: '16167',
      headerBg: 'bg-gradient-to-r from-[#d97c0f] to-[#F7931E]',
      accentBg: 'bg-[#F7931E]/10',
      accentBorder: 'border-[#F7931E]/30',
      accentText: 'text-[#F7931E]',
      btnBg: 'bg-[#F7931E] hover:bg-[#e07f10]',
      badge: 'Nagad Send Money',
    },
    rocket: {
      name: 'Rocket',
      shortCode: '16216',
      headerBg: 'bg-gradient-to-r from-[#6e2275] to-[#8C3494]',
      accentBg: 'bg-[#8C3494]/10',
      accentBorder: 'border-[#8C3494]/30',
      accentText: 'text-[#8C3494]',
      btnBg: 'bg-[#8C3494] hover:bg-[#77287e]',
      badge: 'Rocket Send Money',
    },
  }[provider.toLowerCase()] || {
    name: 'MFS',
    shortCode: '16247',
    headerBg: 'bg-gradient-to-r from-sky-600 to-cyan-500',
    accentBg: 'bg-cyan-500/10',
    accentBorder: 'border-cyan-500/30',
    accentText: 'text-cyan-400',
    btnBg: 'bg-cyan-600 hover:bg-cyan-500',
    badge: 'MFS Send Money',
  };

  useEffect(() => {
    if (!isOpen || !order?.id) return;

    setStep('submit_proof');
    setErrorMessage('');
    setSessionId('');
    setSessionData(null);
    setPaymentResult(null);
    setTransactionId('');
    setSenderNumber(order.customer_phone || '');
    setSessionSecondsLeft(600);

    const initGateway = async () => {
      setLoading(true);
      try {
        const res = await orderService.gatewayInitiate({
          order_id: order.id,
          payment_token: order.payment_token || '',
          provider: provider.toLowerCase(),
          phone: order.customer_phone || '',
        });
        setSessionId(res.data.session_id);
        setSessionData(res.data);
      } catch (err) {
        console.error('Failed to initiate MFS payment session:', err);
        setErrorMessage(
          err.response?.data?.error || 'Unable to establish payment session. Please try again.'
        );
      } finally {
        setLoading(false);
      }
    };

    initGateway();
  }, [isOpen, order, provider]);

  useEffect(() => {
    if (!isOpen || step === 'submitted') return;
    const interval = setInterval(() => {
      setSessionSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setErrorMessage('Payment session expired. Please close this window and retry checkout.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, step]);

  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const merchantNumber = sessionData?.merchant_number || MERCHANT_SEND_MONEY_NUMBER;
  const payableAmount = sessionData?.amount || order?.total_amount || '0.00';

  const handleCopyMerchant = () => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(merchantNumber);
      setCopiedMerchant(true);
      setTimeout(() => setCopiedMerchant(false), 2000);
    }
  };

  const handleCopyTrx = (trx) => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(trx);
      setCopiedTrx(true);
      setTimeout(() => setCopiedTrx(false), 2000);
    }
  };

  const handleSubmitProof = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanPhone = senderNumber.replace(/\D/g, '');
    if (cleanPhone.length < 11) {
      setErrorMessage('Please enter the valid 11-digit mobile number you sent money from (e.g. 017XXXXXXXX).');
      return;
    }

    const cleanTrx = transactionId.trim().toUpperCase();
    if (cleanTrx.length < 6) {
      setErrorMessage('Please enter a valid Transaction ID (at least 6 characters from your SMS/app).');
      return;
    }

    if (!sessionId) {
      setErrorMessage('Payment session is still initializing or expired. Please reopen checkout.');
      return;
    }

    setLoading(true);
    try {
      const res = await orderService.gatewaySubmitPayment({
        session_id: sessionId,
        payment_token: order?.payment_token || '',
        sender_number: cleanPhone,
        transaction_id: cleanTrx,
      });

      setPaymentResult(res.data);
      setStep('submitted');
      if (onPaymentSuccess) {
        onPaymentSuccess(res.data);
      }
    } catch (err) {
      console.error('Payment proof submission failed:', err);
      setErrorMessage(
        err.response?.data?.error || 'Could not submit Transaction ID. Please verify your details and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleClose = async () => {
    if (sessionId && step !== 'submitted') {
      try {
        await orderService.gatewayCancel({
          session_id: sessionId,
          payment_token: order?.payment_token || '',
        });
      } catch (err) {
        // silent fail on cancel
      }
      if (onPaymentCancel) {
        onPaymentCancel();
      }
    }
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      {/* Backdrop */}
      <div
        onClick={handleClose}
        className="fixed inset-0 bg-slate-950/85 backdrop-blur-md transition-opacity animate-in fade-in duration-200"
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-lg bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden z-10 animate-in zoom-in-95 duration-200 flex flex-col my-auto max-h-[92vh]">
        {/* Header with Provider Branding */}
        <div className={`${theme.headerBg} p-4 sm:p-5 text-white flex items-center justify-between shadow-md`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center font-black text-xl shadow-inner">
              {theme.name.charAt(0)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base sm:text-lg leading-tight tracking-wide">
                  {theme.name} Send Money
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-white/25 text-[10px] font-black uppercase tracking-wider backdrop-blur-sm">
                  {theme.badge}
                </span>
              </div>
              <p className="text-xs text-white/85 flex items-center gap-1.5 mt-0.5">
                <Lock className="w-3 h-3" /> Official Number: {merchantNumber}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {step !== 'submitted' && (
              <div className="px-2.5 py-1 rounded-xl bg-black/25 backdrop-blur-md text-xs font-mono font-bold flex items-center gap-1.5 text-white/90">
                <Clock className="w-3 h-3 text-white/80" />
                {formatTime(sessionSecondsLeft)}
              </div>
            )}
            <button
              onClick={handleClose}
              className="p-1.5 rounded-xl hover:bg-white/20 text-white/80 hover:text-white transition-all"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Order Summary Ribbon */}
        <div className="bg-slate-950/90 px-5 py-3 border-b border-slate-800 flex items-center justify-between text-xs sm:text-sm">
          <div>
            <span className="text-slate-400">Order ID: </span>
            <span className="font-mono font-bold text-slate-200">{order?.order_number || 'N/A'}</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="text-slate-400">Send Exact Amount: </span>
            <span className="text-base font-extrabold text-cyan-400">
              ৳{parseFloat(payableAmount || 0).toFixed(2)}
            </span>
          </div>
        </div>

        {/* Main Body */}
        <div className="overflow-y-auto p-5 space-y-5">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {step === 'submit_proof' ? (
            <form onSubmit={handleSubmitProof} className="space-y-4">
              {/* Send Money Target Box */}
              <div className={`p-4 rounded-2xl border ${theme.accentBg} ${theme.accentBorder} space-y-3`}>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      {theme.name} Personal Number (Send Money)
                    </div>
                    <div className="text-xl sm:text-2xl font-mono font-black text-white tracking-wider mt-0.5">
                      {merchantNumber}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyMerchant}
                    className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-cyan-300 flex items-center gap-1.5 transition-all active:scale-95"
                  >
                    {copiedMerchant ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Number</span>
                      </>
                    )}
                  </button>
                </div>

                <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside pt-2 border-t border-slate-800/70">
                  <li>
                    Open your <strong className="text-white">{theme.name}</strong> mobile app and tap{' '}
                    <strong className="text-white">Send Money</strong>.
                  </li>
                  <li>
                    Send <strong className="text-cyan-300">৳{parseFloat(payableAmount || 0).toFixed(2)}</strong> to{' '}
                    <strong className="font-mono text-white">{merchantNumber}</strong>.
                  </li>
                  <li>
                    Copy your <strong className="text-white">Transaction ID (TrxID)</strong> and submit it below for Admin approval.
                  </li>
                </ol>
              </div>

              {/* Sender Mobile Number Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Your {theme.name} Number (Sender Mobile) *</span>
                </label>
                <input
                  type="tel"
                  required
                  value={senderNumber}
                  onChange={(e) => setSenderNumber(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-500 text-white font-mono text-sm outline-none"
                />
              </div>

              {/* Transaction ID Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Hash className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{theme.name} Transaction ID (TrxID) *</span>
                </label>
                <input
                  type="text"
                  required
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value)}
                  placeholder="e.g. BK9X7K2M1A"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 text-white font-mono text-sm uppercase outline-none"
                />
                <p className="text-[11px] text-slate-400">
                  Enter the exact Transaction ID received via {theme.name} SMS/App after completing Send Money.
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={loading}
                  className="sm:w-1/3 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition-all"
                >
                  Cancel Order
                </button>
                <button
                  type="submit"
                  disabled={loading || !sessionId || sessionSecondsLeft === 0}
                  className={`sm:w-2/3 py-3 px-4 rounded-xl ${theme.btnBg} text-white font-extrabold text-xs sm:text-sm shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50`}
                >
                  {loading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Sending Payment Proof...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Send Payment Details for Approval</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            /* Submitted Proof Receipt - Pending Admin Approval */
            <div className="text-center space-y-4 py-2">
              <div className="w-16 h-16 rounded-full bg-amber-500/15 border-2 border-amber-400 flex items-center justify-center mx-auto text-amber-400">
                <ShieldCheck className="w-9 h-9" />
              </div>
              <div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-bold uppercase">
                  Pending Admin Verification
                </span>
                <h4 className="text-lg font-extrabold text-white mt-2">
                  Payment Details Sent!
                </h4>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  Our Store Admin has received a notification to verify your {theme.name} TrxID and approve your order.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-left text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">Sent To ({theme.name}):</span>
                  <span className="font-mono font-bold text-white">{merchantNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Sender Number:</span>
                  <span className="font-mono text-slate-200">{paymentResult?.sender_number || senderNumber}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Submitted TrxID:</span>
                  <button
                    type="button"
                    onClick={() => handleCopyTrx(paymentResult?.transaction_id || transactionId)}
                    className="font-mono font-bold text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
                  >
                    <span>{paymentResult?.transaction_id || transactionId}</span>
                    {copiedTrx ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-800">
                  <span className="text-slate-400">Payment Status:</span>
                  <span className="font-bold text-amber-400 uppercase">Awaiting Admin Approval</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-emerald-600 hover:brightness-110 text-white font-bold text-xs sm:text-sm transition-all"
              >
                Continue
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
