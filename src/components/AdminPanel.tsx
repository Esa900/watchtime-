import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  doc,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Lock,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  formatBdt,
  formatDate,
  formatDateTime,
  MAX_ADMIN_NOTE_LENGTH,
  PLAN_MAP,
} from '../lib/constants';
import { db, handleFirestoreError, isQuotaExceededError, OperationType } from '../lib/firebase';
import type { MembershipDoc, PaymentDoc, PaymentStatus } from '../types';

interface AdminPanelProps {
  user: User;
  payments: PaymentDoc[];
  memberships: MembershipDoc[];
  onLockPanel: () => void;
}

export function AdminPanel({ user, payments, memberships, onLockPanel }: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<'payments' | 'members'>('payments');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const approvedRevenue = payments
      .filter((p) => p.status === 'approved')
      .reduce((sum, p) => sum + p.amountBdt, 0);
    const pendingCount = payments.filter((p) => p.status === 'pending').length;
    const activeMembers = memberships.filter((m) => {
      if (m.status !== 'active') return false;
      if (!m.expiresAt) return true;
      return m.expiresAt.toDate().getTime() > Date.now();
    }).length;
    return { approvedRevenue, pendingCount, activeMembers, totalSubmissions: payments.length };
  }, [payments, memberships]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.userEmail.toLowerCase().includes(q) ||
        p.userName.toLowerCase().includes(q) ||
        p.trxId.toLowerCase().includes(q) ||
        p.senderNumber.includes(q)
      );
    });
  }, [payments, statusFilter, searchQuery]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memberships.filter((m) => {
      if (!q) return true;
      return (
        m.userEmail.toLowerCase().includes(q) ||
        m.planId.toLowerCase().includes(q) ||
        m.uid.toLowerCase().includes(q)
      );
    });
  }, [memberships, searchQuery]);

  const handleApprovePayment = async (payment: PaymentDoc) => {
    setBusyId(payment.id);
    setActionError(null);
    setActionSuccess(null);

    const plan = PLAN_MAP[payment.planId];
    const expiresAt =
      plan.durationDays === null
        ? null
        : Timestamp.fromDate(new Date(Date.now() + plan.durationDays * 24 * 60 * 60 * 1000));

    try {
      const batch = writeBatch(db);
      const membershipRef = doc(db, 'memberships', payment.userId);
      const paymentRef = doc(db, 'payments', payment.id);

      batch.set(membershipRef, {
        uid: payment.userId,
        userEmail: payment.userEmail,
        planId: payment.planId,
        status: 'active',
        approvedPaymentId: payment.id,
        activatedAt: serverTimestamp(),
        expiresAt,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });

      batch.update(paymentRef, {
        status: 'approved',
        adminNote: 'Payment verified and membership unlocked.',
        reviewedBy: user.uid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setActionSuccess(
        `${payment.userEmail} এর ${plan.nameEn} পেমেন্ট অনুমোদিত হয়েছে এবং স্টুডিও আনলক হয়েছে।`
      );
    } catch (error) {
      if (isQuotaExceededError(error)) {
        setActionError('ডেটাবেস কোটা শেষ হয়ে গেছে।');
      } else {
        handleFirestoreError(error, OperationType.WRITE, `payments/${payment.id}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (payment: PaymentDoc) => {
    setBusyId(payment.id);
    setActionError(null);
    setActionSuccess(null);
    const note = (rejectNote.trim() || 'Transaction ID could not be verified.').slice(
      0,
      MAX_ADMIN_NOTE_LENGTH
    );

    try {
      await updateDoc(doc(db, 'payments', payment.id), {
        status: 'rejected',
        adminNote: note,
        reviewedBy: user.uid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setRejectingId(null);
      setRejectNote('');
      setActionSuccess(`${payment.userEmail} এর পেমেন্ট বাতিল করা হয়েছে।`);
    } catch (error) {
      if (isQuotaExceededError(error)) {
        setActionError('ডেটাবেস কোটা শেষ হয়ে গেছে।');
      } else {
        handleFirestoreError(error, OperationType.UPDATE, `payments/${payment.id}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleMembership = async (member: MembershipDoc) => {
    setBusyId(member.uid);
    setActionError(null);
    setActionSuccess(null);
    const nextStatus = member.status === 'active' ? 'revoked' : 'active';

    try {
      await updateDoc(doc(db, 'memberships', member.uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      setActionSuccess(
        `${member.userEmail} এর মেম্বারশিপ ${
          nextStatus === 'active' ? 'পুনরায় চালু' : 'বন্ধ (Revoked)'
        } করা হয়েছে।`
      );
    } catch (error) {
      if (isQuotaExceededError(error)) {
        setActionError('ডেটাবেস কোটা শেষ হয়ে গেছে।');
      } else {
        handleFirestoreError(error, OperationType.UPDATE, `memberships/${member.uid}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <p className="text-xs text-neutral-400">অ্যাডমিন অ্যাকাউন্ট · {user.email}</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            অ্যাডমিন পেমেন্ট ও মেম্বারশিপ প্যানেল
          </h1>
        </div>
        <button
          type="button"
          onClick={onLockPanel}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-neutral-200 bg-[#1A1E26] hover:bg-[#242934] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>প্যানেল লক করুন</span>
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-white/10 border border-white/10 rounded-xl overflow-hidden">
        <div className="bg-[#13161C] px-6 py-5 space-y-1">
          <p className="text-xs text-neutral-400">মোট অনুমোদিত আয়</p>
          <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {formatBdt(metrics.approvedRevenue)}
          </p>
        </div>
        <div className="bg-[#13161C] px-6 py-5 space-y-1">
          <p className="text-xs text-neutral-400">অপেক্ষমাণ পেমেন্ট</p>
          <p className="font-mono text-2xl font-bold text-amber-400 tabular-nums">
            {metrics.pendingCount}
          </p>
        </div>
        <div className="bg-[#13161C] px-6 py-5 space-y-1">
          <p className="text-xs text-neutral-400">সক্রিয় মেম্বার</p>
          <p className="font-mono text-2xl font-bold text-white tabular-nums">
            {metrics.activeMembers}
          </p>
        </div>
        <div className="bg-[#13161C] px-6 py-5 space-y-1">
          <p className="text-xs text-neutral-400">মোট সাবমিশন</p>
          <p className="font-mono text-2xl font-bold text-white tabular-nums">
            {metrics.totalSubmissions}
          </p>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div
          role="status"
          className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Controls Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Primary view switch */}
          <div className="inline-flex p-1 bg-[#13161C] border border-white/10 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('payments')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'payments'
                  ? 'bg-[#222733] text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              পেমেন্ট রিকোয়েস্ট ({payments.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('members')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'members'
                  ? 'bg-[#222733] text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              মেম্বার লিস্ট ({memberships.length})
            </button>
          </div>

          {activeTab === 'payments' && (
            <div className="inline-flex p-1 bg-[#13161C] border border-white/10 rounded-lg">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === status
                      ? 'bg-rose-600 text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {status === 'pending'
                    ? 'Pending'
                    : status === 'approved'
                      ? 'Approved'
                      : status === 'rejected'
                        ? 'Rejected'
                        : 'All'}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ইমেইল, নম্বর বা TrxID খুঁজুন..."
            className="w-full pl-9 pr-3 py-2 bg-[#13161C] border border-white/10 focus:border-rose-500 rounded-lg text-xs text-white placeholder:text-neutral-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Table Container */}
      <div className="bg-[#13161C] border border-white/10 rounded-xl overflow-hidden">
        {activeTab === 'payments' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-neutral-400 bg-[#101318]">
                  <th className="py-3 px-4 font-medium">ইউজার</th>
                  <th className="py-3 px-4 font-medium">প্ল্যান</th>
                  <th className="py-3 px-4 font-medium text-right">টাকা</th>
                  <th className="py-3 px-4 font-medium">মাধ্যম ও নম্বর</th>
                  <th className="py-3 px-4 font-medium">TrxID</th>
                  <th className="py-3 px-4 font-medium">তারিখ</th>
                  <th className="py-3 px-4 font-medium">স্ট্যাটাস</th>
                  <th className="py-3 px-4 font-medium text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-xs">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-neutral-500">
                      এই ফিল্টারে কোনো পেমেন্ট রিকোয়েস্ট পাওয়া যায়নি।
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((payment) => (
                    <tr key={payment.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-white">{payment.userName}</p>
                        <p className="text-neutral-400">{payment.userEmail}</p>
                      </td>
                      <td className="py-3.5 px-4 text-neutral-200 whitespace-nowrap">
                        {PLAN_MAP[payment.planId]?.nameEn ?? payment.planId}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-white tabular-nums whitespace-nowrap">
                        {formatBdt(payment.amountBdt)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="uppercase font-medium text-neutral-200">
                          {payment.method}
                        </span>
                        <p className="font-mono text-neutral-400 tabular-nums">
                          {payment.senderNumber}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-white tabular-nums whitespace-nowrap">
                        {payment.trxId}
                      </td>
                      <td className="py-3.5 px-4 text-neutral-400 whitespace-nowrap font-mono tabular-nums">
                        {formatDateTime(payment.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {payment.status === 'approved' && (
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approved</span>
                          </span>
                        )}
                        {payment.status === 'pending' && (
                          <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Pending</span>
                          </span>
                        )}
                        {payment.status === 'rejected' && (
                          <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Rejected</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {rejectingId === payment.id ? (
                          <div className="flex items-center justify-end gap-2">
                            <input
                              type="text"
                              value={rejectNote}
                              onChange={(e) => setRejectNote(e.target.value)}
                              placeholder="কারণ লিখুন..."
                              maxLength={MAX_ADMIN_NOTE_LENGTH}
                              className="w-36 px-2 py-1 bg-[#0B0D10] border border-white/15 rounded text-xs text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleConfirmReject(payment)}
                              disabled={busyId === payment.id}
                              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded font-medium cursor-pointer disabled:opacity-50"
                            >
                              নিশ্চিত
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingId(null);
                                setRejectNote('');
                              }}
                              className="px-2 py-1 text-neutral-400 hover:text-white cursor-pointer"
                            >
                              বাতিল
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            {payment.status !== 'approved' && (
                              <button
                                type="button"
                                onClick={() => handleApprovePayment(payment)}
                                disabled={busyId === payment.id}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Approve
                              </button>
                            )}
                            {payment.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingId(payment.id);
                                  setRejectNote('');
                                }}
                                disabled={busyId === payment.id}
                                className="px-3 py-1.5 bg-[#1E232E] hover:bg-rose-500/20 hover:text-rose-300 text-neutral-300 border border-white/10 rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Reject
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-neutral-400 bg-[#101318]">
                  <th className="py-3 px-4 font-medium">ইউজার ইমেইল</th>
                  <th className="py-3 px-4 font-medium">প্ল্যান</th>
                  <th className="py-3 px-4 font-medium">মেয়াদ শেষ</th>
                  <th className="py-3 px-4 font-medium">স্ট্যাটাস</th>
                  <th className="py-3 px-4 font-medium text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-xs">
                {filteredMembers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-neutral-500">
                      এখনও কোনো সক্রিয় মেম্বার নেই। পেমেন্ট অ্যাপ্রুভ করলে এখানে দেখা যাবে।
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((member) => (
                    <tr key={member.uid} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3.5 px-4 text-white font-medium">{member.userEmail}</td>
                      <td className="py-3.5 px-4 text-neutral-300 whitespace-nowrap">
                        {PLAN_MAP[member.planId]?.nameEn ?? member.planId}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-neutral-400 tabular-nums whitespace-nowrap">
                        {formatDate(member.expiresAt)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {member.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Active</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Revoked</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleMembership(member)}
                          disabled={busyId === member.uid}
                          className="px-3 py-1.5 bg-[#1E232E] hover:bg-[#2A3140] text-neutral-200 border border-white/10 rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {member.status === 'active' ? 'Revoke Access' : 'Restore Access'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
