import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  Send,
  XCircle,
} from 'lucide-react';
import {
  formatBdt,
  formatDateTime,
  PAYMENT_NUMBER,
  PLAN_MAP,
  PLANS,
  SENDER_NUMBER_REGEX,
  TRX_ID_REGEX,
} from '../lib/constants';
import { db, handleFirestoreError, isQuotaExceededError, OperationType } from '../lib/firebase';
import type { PaymentDoc, PaymentMethod, PlanId } from '../types';

interface PaymentSectionProps {
  user: User | null;
  selectedPlan: PlanId;
  onSelectPlan: (planId: PlanId) => void;
  userPayments: PaymentDoc[];
  hasAccess: boolean;
  onSignIn: () => void;
  onOpenStudio: () => void;
}

export function PaymentSection({
  user,
  selectedPlan,
  onSelectPlan,
  userPayments,
  hasAccess,
  onSignIn,
  onOpenStudio,
}: PaymentSectionProps) {
  const [method, setMethod] = useState<PaymentMethod>('bkash');
  const [senderNumber, setSenderNumber] = useState('');
  const [trxId, setTrxId] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const activePlan = PLAN_MAP[selectedPlan];

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(PAYMENT_NUMBER);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!user) {
      setFormError('পেমেন্ট সাবমিট করার আগে অনুগ্রহ করে গুগল অ্যাকাউন্ট দিয়ে লগইন করুন।');
      return;
    }

    if (!user.emailVerified || !user.email) {
      setFormError('আপনার ইমেইল ভেরিফাইড নয়। ভেরিফাইড গুগল অ্যাকাউন্ট ব্যবহার করুন।');
      return;
    }

    const cleanSender = senderNumber.replace(/[\s-]/g, '');
    const cleanTrx = trxId.trim().toUpperCase();

    if (!SENDER_NUMBER_REGEX.test(cleanSender)) {
      setFormError('সঠিক ১১ সংখ্যার bKash বা Nagad নম্বর দিন (যেমন: 017XXXXXXXX)।');
      return;
    }

    if (!TRX_ID_REGEX.test(cleanTrx)) {
      setFormError('সঠিক Transaction ID দিন (৬ থেকে ২০ অক্ষর/সংখ্যা, কোনো স্পেস ছাড়া)।');
      return;
    }

    const hasPendingSame = userPayments.some((p) => p.status === 'pending' && p.trxId === cleanTrx);
    if (hasPendingSame) {
      setFormError('এই Transaction ID ইতিমধ্যেই জমা দেওয়া হয়েছে।');
      return;
    }

    setSubmitting(true);
    const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const path = 'payments';

    try {
      await setDoc(doc(db, path, paymentId), {
        id: paymentId,
        userId: user.uid,
        userEmail: user.email,
        userName: (user.displayName || user.email.split('@')[0] || 'Creator').slice(0, 100),
        planId: activePlan.id,
        amountBdt: activePlan.priceBdt,
        method,
        senderNumber: cleanSender,
        trxId: cleanTrx,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSenderNumber('');
      setTrxId('');
      setFormSuccess(
        'আপনার পেমেন্ট রিকোয়েস্ট সফলভাবে জমা হয়েছে! অ্যাডমিন যাচাই করে Approve করলেই সাথে সাথে আপনার স্টুডিও আনলক হয়ে যাবে।'
      );
    } catch (error) {
      if (isQuotaExceededError(error)) {
        setFormError('ডেটাবেস কোটা শেষ হয়ে গেছে। আগামীকাল আবার চেষ্টা করুন।');
      } else {
        handleFirestoreError(error, OperationType.CREATE, `${path}/${paymentId}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-neutral-400">
            bKash ও Nagad Personal · Send Money ভেরিফিকেশন
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            মেম্বারশিপ পেমেন্ট সাবমিট করুন
          </h1>
        </div>
        {hasAccess && (
          <button
            type="button"
            onClick={onOpenStudio}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>স্টুডিও আনলকড — চালু করুন</span>
          </button>
        )}
      </div>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Left: Send Money Instructions */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#13161C] border border-white/10 rounded-xl p-6 space-y-5">
            <div className="space-y-1">
              <p className="text-xs font-medium text-neutral-400">
                ধাপ ১ · Send Money নম্বর (Personal)
              </p>
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="font-mono text-2xl sm:text-3xl font-bold text-white tracking-tight tabular-nums">
                  {PAYMENT_NUMBER}
                </span>
                <button
                  type="button"
                  onClick={handleCopyNumber}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-100 bg-[#1F2430] hover:bg-[#2A3140] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>কপি হয়েছে</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>নম্বর কপি</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="border-t border-white/10 pt-5 space-y-3 text-sm text-neutral-300">
              <div className="flex items-start gap-3">
                <span className="font-mono text-xs text-neutral-500 pt-0.5 tabular-nums">01</span>
                <p>
                  আপনার bKash অথবা Nagad অ্যাপ খুলে <strong className="text-white">Send Money</strong>{' '}
                  অপশনটি সিলেক্ট করুন।
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="font-mono text-xs text-neutral-500 pt-0.5 tabular-nums">02</span>
                <p>
                  <span className="font-mono text-white tabular-nums">{PAYMENT_NUMBER}</span> নম্বরে
                  নির্বাচিত প্যাকেজের ঠিক{' '}
                  <strong className="font-mono text-white tabular-nums">
                    {formatBdt(activePlan.priceBdt)}
                  </strong>{' '}
                  টাকা পাঠান।
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="font-mono text-xs text-neutral-500 pt-0.5 tabular-nums">03</span>
                <p>
                  পেমেন্ট শেষে প্রাপ্ত <strong className="text-white">Transaction ID (TrxID)</strong>{' '}
                  ও যে নম্বর থেকে টাকা পাঠিয়েছেন তা ডান পাশের ফর্মে লিখে সাবমিট করুন।
                </p>
              </div>
            </div>
          </div>

          <div className="bg-[#13161C] border border-white/10 rounded-xl p-6 space-y-3">
            <h2 className="font-display text-sm font-semibold text-white">প্যাকেজ পরিবর্তন করুন</h2>
            <div className="space-y-2">
              {PLANS.map((plan) => {
                const selected = plan.id === selectedPlan;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => onSelectPlan(plan.id)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#1D222C] border-rose-500/70 text-white'
                        : 'bg-[#0E1117] border-white/10 text-neutral-300 hover:border-white/25'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold">{plan.nameBn}</p>
                      <p className="text-xs text-neutral-400">{plan.durationLabelBn}</p>
                    </div>
                    <span className="font-mono text-base font-bold tabular-nums">
                      {formatBdt(plan.priceBdt)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Payment Submission Form */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-[#13161C] border border-white/10 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  ট্রানজেকশন ভেরিফিকেশন ফর্ম
                </h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  নির্বাচিত প্ল্যান: {activePlan.nameBn} · পরিমাণ:{' '}
                  <span className="font-mono text-neutral-200 tabular-nums">
                    {formatBdt(activePlan.priceBdt)}
                  </span>
                </p>
              </div>
              {!hasAccess && (
                <Lock className="w-4 h-4 text-neutral-500 shrink-0" aria-hidden="true" />
              )}
            </div>

            {!user ? (
              <div className="py-10 text-center space-y-4">
                <p className="text-sm text-neutral-300 max-w-md mx-auto">
                  আপনার পেমেন্ট ও মেম্বারশিপ অ্যাকাউন্টের সাথে সংযুক্ত করতে প্রথমে গুগল
                  দিয়ে লগইন করুন।
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer"
                >
                  <span>গুগল অ্যাকাউন্ট দিয়ে লগইন করুন</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Payment Method Selector */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-neutral-300">
                    পেমেন্ট মাধ্যম নির্বাচন করুন
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setMethod('bkash')}
                      className={`px-4 py-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        method === 'bkash'
                          ? 'bg-[#D12053]/15 border-[#D12053] text-white'
                          : 'bg-[#0E1117] border-white/10 text-neutral-400 hover:text-white'
                      }`}
                    >
                      <p className="font-display text-base font-bold">bKash</p>
                      <p className="text-xs opacity-80">Send Money · Personal</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMethod('nagad')}
                      className={`px-4 py-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        method === 'nagad'
                          ? 'bg-[#F26522]/15 border-[#F26522] text-white'
                          : 'bg-[#0E1117] border-white/10 text-neutral-400 hover:text-white'
                      }`}
                    >
                      <p className="font-display text-base font-bold">Nagad</p>
                      <p className="text-xs opacity-80">Send Money · Personal</p>
                    </button>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="senderNumber"
                      className="block text-xs font-medium text-neutral-300"
                    >
                      যে নম্বর থেকে টাকা পাঠিয়েছেন
                    </label>
                    <input
                      id="senderNumber"
                      type="tel"
                      inputMode="numeric"
                      value={senderNumber}
                      onChange={(e) => setSenderNumber(e.target.value)}
                      placeholder="017XXXXXXXX"
                      maxLength={11}
                      required
                      className="w-full px-3.5 py-2.5 bg-[#0E1117] border border-white/15 focus:border-rose-500 rounded-lg text-sm font-mono text-white placeholder:text-neutral-600 focus:outline-none tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="trxId" className="block text-xs font-medium text-neutral-300">
                      Transaction ID (TrxID)
                    </label>
                    <input
                      id="trxId"
                      type="text"
                      value={trxId}
                      onChange={(e) => setTrxId(e.target.value.toUpperCase())}
                      placeholder={method === 'bkash' ? 'BJK49X2P8Q' : '72K9A1LM'}
                      maxLength={20}
                      required
                      className="w-full px-3.5 py-2.5 bg-[#0E1117] border border-white/15 focus:border-rose-500 rounded-lg text-sm font-mono uppercase text-white placeholder:text-neutral-600 focus:outline-none tabular-nums"
                    />
                  </div>
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                {formSuccess && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-300"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{formSuccess}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'সাবমিট হচ্ছে...'
                      : `${method === 'bkash' ? 'bKash' : 'Nagad'} পেমেন্ট সাবমিট করুন (${formatBdt(
                          activePlan.priceBdt
                        )})`}
                  </span>
                </button>
              </form>
            )}
          </div>

          {/* User's Payment History */}
          {user && (
            <div className="bg-[#13161C] border border-white/10 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-white">
                  আপনার সাবমিট করা পেমেন্টসমূহ
                </h3>
                <span className="font-mono text-xs text-neutral-400 tabular-nums">
                  {userPayments.length} টি
                </span>
              </div>

              {userPayments.length === 0 ? (
                <p className="text-sm text-neutral-500 py-4">
                  এখনও কোনো পেমেন্ট সাবমিট করা হয়নি। উপরের ফর্মে Send Money তথ্য দিন।
                </p>
              ) : (
                <div className="divide-y divide-white/10">
                  {userPayments.map((payment) => (
                    <div
                      key={payment.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm text-white">
                          <span className="font-semibold">
                            {PLAN_MAP[payment.planId]?.nameBn ?? payment.planId}
                          </span>
                          <span aria-hidden="true" className="text-neutral-600">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatBdt(payment.amountBdt)}
                          </span>
                          <span aria-hidden="true" className="text-neutral-600">
                            ·
                          </span>
                          <span className="text-xs uppercase text-neutral-300">
                            {payment.method}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-400 font-mono tabular-nums">
                          {payment.senderNumber} · TrxID: {payment.trxId} ·{' '}
                          {formatDateTime(payment.createdAt)}
                        </p>
                        {payment.adminNote && (
                          <p className="text-xs text-amber-300 pt-0.5">
                            অ্যাডমিন নোট: {payment.adminNote}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0 flex items-center gap-1.5 text-xs font-medium">
                        {payment.status === 'approved' && (
                          <>
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            <span className="text-emerald-400">অনুমোদিত (Approved)</span>
                          </>
                        )}
                        {payment.status === 'pending' && (
                          <>
                            <Clock className="w-4 h-4 text-amber-400" />
                            <span className="text-amber-400">যাচাই চলছে (Pending)</span>
                          </>
                        )}
                        {payment.status === 'rejected' && (
                          <>
                            <XCircle className="w-4 h-4 text-rose-400" />
                            <span className="text-rose-400">বাতিল (Rejected)</span>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
