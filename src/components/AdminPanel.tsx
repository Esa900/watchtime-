import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import {
  formatBdt,
  formatDate,
  formatDateTime,
  MAX_ADMIN_NOTE_LENGTH,
  PLAN_MAP,
  PLANS,
} from '../lib/constants';
import type {
  AdminOverviewResponse,
  AdminUserSummary,
  MembershipRecord,
  PaymentRecord,
  PaymentStatus,
  PlanId,
} from '../types';

interface AdminPanelProps {
  adminToken: string;
  onLockPanel: () => void;
  onSessionExpired: () => void;
}

export function AdminPanel({ adminToken, onLockPanel, onSessionExpired }: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<'payments' | 'users' | 'members'>('payments');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [grantPlanMap, setGrantPlanMap] = useState<Record<string, PlanId>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [memberships, setMemberships] = useState<MembershipRecord[]>([]);
  const [metrics, setMetrics] = useState({
    approvedRevenue: 0,
    pendingCount: 0,
    activeMembers: 0,
    totalUsers: 0,
  });

  const applyOverview = useCallback((data: AdminOverviewResponse) => {
    setUsers(data.users);
    setPayments(data.payments);
    setMemberships(data.memberships);
    setMetrics(data.metrics);
  }, []);

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!silent) setActionError(null);
      try {
        const res = await fetch(`/api/admin/overview?_=${Date.now()}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (res.status === 401) {
          onSessionExpired();
          return;
        }
        if (!res.ok) {
          throw new Error('Failed to load overview');
        }
        const data = (await res.json()) as AdminOverviewResponse;
        applyOverview(data);
      } catch {
        if (!silent) {
          setActionError('ডেটা লোড করা যায়নি। রিফ্রেশ বাটনে ক্লিক করুন।');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [adminToken, applyOverview, onSessionExpired]
  );

  useEffect(() => {
    void fetchOverview(false);
  }, [fetchOverview, activeTab]);

  // Fast live sync every 3s while admin panel is visible so new users & payments appear immediately
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) {
        void fetchOverview(true);
      }
    }, 3000);
    return () => window.clearInterval(id);
  }, [fetchOverview]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.username.toLowerCase().includes(q) ||
        p.fullName.toLowerCase().includes(q) ||
        p.trxId.toLowerCase().includes(q) ||
        p.senderNumber.includes(q)
      );
    });
  }, [payments, statusFilter, searchQuery]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.phone.includes(q)
      );
    });
  }, [users, searchQuery]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memberships.filter((m) => {
      if (!q) return true;
      return (
        m.username.toLowerCase().includes(q) ||
        m.fullName.toLowerCase().includes(q) ||
        m.planId.toLowerCase().includes(q)
      );
    });
  }, [memberships, searchQuery]);

  const runAdminAction = async (
    busyKey: string,
    url: string,
    method: 'POST' | 'DELETE',
    body: Record<string, unknown> | undefined,
    successMessage: string
  ) => {
    setBusyId(busyKey);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await fetch(url, {
        method,
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          Authorization: `Bearer ${adminToken}`,
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      if (res.status === 401) {
        onSessionExpired();
        return false;
      }

      const data = (await res.json()) as AdminOverviewResponse & { error?: string };
      if (!res.ok) {
        setActionError(data.error || 'অ্যাকশন সম্পন্ন করা যায়নি।');
        return false;
      }

      applyOverview(data);
      setActionSuccess(successMessage);
      return true;
    } catch {
      setActionError('সার্ভারের সাথে সংযোগ সমস্যা হয়েছে।');
      return false;
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <p className="text-xs text-neutral-400">WatchGrid কন্ট্রোল রুম · /admin</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            অ্যাডমিন প্যানেল ও ইউজার লিস্ট
          </h1>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void fetchOverview(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-200 bg-[#1A1E26] hover:bg-[#242934] border border-white/10 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>রিফ্রেশ</span>
          </button>
          <button
            type="button"
            onClick={onLockPanel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-200 bg-[#1A1E26] hover:bg-[#242934] border border-white/10 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>প্যানেল লক করুন</span>
          </button>
        </div>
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
          <p className="text-xs text-neutral-400">মোট রেজিস্টার্ড ইউজার</p>
          <p className="font-mono text-2xl font-bold text-white tabular-nums">
            {metrics.totalUsers}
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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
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
              পেমেন্ট ({payments.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'users'
                  ? 'bg-[#222733] text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>ইউজার লিস্ট ({users.length})</span>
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
              মেম্বার ({memberships.length})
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

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="নাম, ইউজারনেম, নম্বর বা TrxID..."
            className="w-full pl-9 pr-3 py-2 bg-[#13161C] border border-white/10 focus:border-rose-500 rounded-lg text-xs text-white placeholder:text-neutral-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Tables */}
      <div className="bg-[#13161C] border border-white/10 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-neutral-400">লোড হচ্ছে...</div>
        ) : activeTab === 'payments' ? (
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
                        <p className="font-medium text-white">{payment.fullName}</p>
                        <p className="font-mono text-neutral-400">@{payment.username}</p>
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
                              disabled={busyId === payment.id}
                              onClick={async () => {
                                const ok = await runAdminAction(
                                  payment.id,
                                  `/api/admin/payments/${encodeURIComponent(payment.id)}/reject`,
                                  'POST',
                                  { note: rejectNote },
                                  `@${payment.username} এর পেমেন্ট বাতিল করা হয়েছে।`
                                );
                                if (ok) {
                                  setRejectingId(null);
                                  setRejectNote('');
                                }
                              }}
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
                        ) : confirmDeletePaymentId === payment.id ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === payment.id}
                              onClick={async () => {
                                const ok = await runAdminAction(
                                  payment.id,
                                  `/api/admin/payments/${encodeURIComponent(payment.id)}`,
                                  'DELETE',
                                  undefined,
                                  `পেমেন্ট রেকর্ডটি মুছে ফেলা হয়েছে।`
                                );
                                if (ok) setConfirmDeletePaymentId(null);
                              }}
                              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded font-medium cursor-pointer disabled:opacity-50"
                            >
                              Delete?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePaymentId(null)}
                              className="px-2 py-1 text-neutral-400 hover:text-white cursor-pointer"
                            >
                              না
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            {payment.status !== 'approved' && (
                              <button
                                type="button"
                                disabled={busyId === payment.id}
                                onClick={() =>
                                  void runAdminAction(
                                    payment.id,
                                    `/api/admin/payments/${encodeURIComponent(payment.id)}/approve`,
                                    'POST',
                                    undefined,
                                    `@${payment.username} এর পেমেন্ট অনুমোদিত হয়েছে ও স্টুডিও আনলক হয়েছে।`
                                  )
                                }
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Approve
                              </button>
                            )}
                            {payment.status !== 'rejected' && (
                              <button
                                type="button"
                                disabled={busyId === payment.id}
                                onClick={() => {
                                  setRejectingId(payment.id);
                                  setRejectNote('');
                                }}
                                className="px-3 py-1.5 bg-[#1E232E] hover:bg-rose-500/20 hover:text-rose-300 text-neutral-300 border border-white/10 rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Reject
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePaymentId(payment.id)}
                              aria-label="Delete payment"
                              className="p-1.5 text-neutral-500 hover:text-rose-400 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : activeTab === 'users' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-neutral-400 bg-[#101318]">
                  <th className="py-3 px-4 font-medium">নাম ও ইউজারনেম</th>
                  <th className="py-3 px-4 font-medium">মোবাইল</th>
                  <th className="py-3 px-4 font-medium">রেজিস্ট্রেশন তারিখ</th>
                  <th className="py-3 px-4 font-medium text-right">পেমেন্ট</th>
                  <th className="py-3 px-4 font-medium">মেম্বারশিপ</th>
                  <th className="py-3 px-4 font-medium text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-xs">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-neutral-500">
                      এখনও কোনো ইউজার রেজিস্ট্রেশন করেনি।
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const selectedGrantPlan = grantPlanMap[u.id] ?? '6_months';
                    const active =
                      u.membership?.status === 'active' &&
                      (!u.membership.expiresAt ||
                        new Date(u.membership.expiresAt).getTime() > Date.now());
                    return (
                      <tr key={u.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-white">{u.fullName}</p>
                          <p className="font-mono text-neutral-400">@{u.username}</p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-neutral-300 tabular-nums whitespace-nowrap">
                          {u.phone || '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-neutral-400 tabular-nums whitespace-nowrap">
                          {formatDateTime(u.createdAt)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-neutral-300 tabular-nums">
                          {u.paymentCount}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {active && u.membership ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{PLAN_MAP[u.membership.planId]?.nameEn}</span>
                            </span>
                          ) : u.membership?.status === 'revoked' ? (
                            <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Revoked</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-neutral-500 font-medium">
                              <Lock className="w-3.5 h-3.5" />
                              <span>Locked</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {confirmDeleteUserId === u.id ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === u.id}
                                onClick={async () => {
                                  const ok = await runAdminAction(
                                    u.id,
                                    `/api/admin/users/${encodeURIComponent(u.id)}`,
                                    'DELETE',
                                    undefined,
                                    `@${u.username} অ্যাকাউন্টটি মুছে ফেলা হয়েছে।`
                                  );
                                  if (ok) setConfirmDeleteUserId(null);
                                }}
                                className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded font-medium cursor-pointer disabled:opacity-50"
                              >
                                Delete?
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUserId(null)}
                                className="px-2 py-1 text-neutral-400 hover:text-white cursor-pointer"
                              >
                                না
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <select
                                value={selectedGrantPlan}
                                onChange={(e) =>
                                  setGrantPlanMap((prev) => ({
                                    ...prev,
                                    [u.id]: e.target.value as PlanId,
                                  }))
                                }
                                aria-label={`Select plan for ${u.username}`}
                                className="px-2 py-1.5 bg-[#0B0D10] border border-white/15 rounded-md text-xs text-white focus:outline-none"
                              >
                                {PLANS.map((plan) => (
                                  <option key={plan.id} value={plan.id}>
                                    {plan.nameEn}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={busyId === u.id}
                                onClick={() =>
                                  void runAdminAction(
                                    u.id,
                                    `/api/admin/memberships/${encodeURIComponent(u.id)}/grant`,
                                    'POST',
                                    { planId: selectedGrantPlan },
                                    `@${u.username} এর জন্য ${PLAN_MAP[selectedGrantPlan].nameEn} আনলক করা হয়েছে।`
                                  )
                                }
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Unlock
                              </button>
                              <button
                                type="button"
                                disabled={busyId === u.id}
                                onClick={() =>
                                  void runAdminAction(
                                    u.id,
                                    `/api/admin/memberships/${encodeURIComponent(u.id)}/lock`,
                                    'POST',
                                    undefined,
                                    `@${u.username} এর অ্যাকাউন্ট লক করা হয়েছে।`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-600/20 hover:bg-amber-600/35 text-amber-300 border border-amber-500/40 rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Lock className="w-3 h-3" />
                                <span>Lock</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUserId(u.id)}
                                aria-label={`Delete user ${u.username}`}
                                className="p-1.5 text-neutral-500 hover:text-rose-400 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-neutral-400 bg-[#101318]">
                  <th className="py-3 px-4 font-medium">ইউজার</th>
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
                      এখনও কোনো সক্রিয় মেম্বার নেই। পেমেন্ট অ্যাপ্রুভ বা ইউজার লিস্ট থেকে আনলক করুন।
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((member) => (
                    <tr key={member.userId} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3.5 px-4">
                        <p className="text-white font-medium">{member.fullName}</p>
                        <p className="font-mono text-neutral-400">@{member.username}</p>
                      </td>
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
                          disabled={busyId === member.userId}
                          onClick={() =>
                            void runAdminAction(
                              member.userId,
                              `/api/admin/memberships/${encodeURIComponent(member.userId)}/toggle`,
                              'POST',
                              undefined,
                              `@${member.username} এর মেম্বারশিপ আপডেট হয়েছে।`
                            )
                          }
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
