import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';

interface AdminLockGateProps {
  onUnlocked: (token: string) => void;
  onBackHome: () => void;
}

interface AdminStatusResponse {
  configured: boolean;
  needsSetup: boolean;
  authenticated: boolean;
}

export function AdminLockGate({ onUnlocked, onBackHome }: AdminLockGateProps) {
  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadStatus() {
      try {
        const res = await fetch(`/api/admin/status?_=${Date.now()}`, { cache: 'no-store' });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          throw new Error('BACKEND_UNAVAILABLE');
        }
        const data = (await res.json()) as AdminStatusResponse;
        if (active) {
          setNeedsSetup(Boolean(data.needsSetup));
        }
      } catch (err) {
        if (active) {
          const isBackendMissing = err instanceof Error && err.message === 'BACKEND_UNAVAILABLE';
          setError(
            isBackendMissing
              ? 'এই হোস্টিংয়ে ব্যাকএন্ড সার্ভার (server.ts) চালু নেই। স্ট্যাটিক Vercel ডিপ্লয়মেন্টে /api কাজ করে না — সম্পূর্ণ অ্যাডমিন ও লগইন সিস্টেম চালাতে Node.js সার্ভারে বা AI Studio Publish লিংকে চালান।'
              : 'অ্যাডমিন সার্ভারের সাথে সংযোগ করা যায়নি। পেজ রিলোড করুন।'
          );
        }
      } finally {
        if (active) {
          setChecking(false);
        }
      }
    }

    void loadStatus();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsSetup) {
      if (passcode.length < 6) {
        setError('কমপক্ষে ৬ অক্ষরের অ্যাডমিন পাসওয়ার্ড দিন।');
        return;
      }
      if (passcode !== confirmPasscode) {
        setError('দুটি পাসওয়ার্ড এক হয়নি। আবার চেক করুন।');
        return;
      }
    } else if (!passcode) {
      setError('অ্যাডমিন পাসওয়ার্ড দিন।');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/admin/claim' : '/api/admin/verify';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const payload = (await res.json()) as {
        token?: string;
        error?: string;
        needsSetup?: boolean;
      };

      if (!res.ok) {
        if (payload.needsSetup) {
          setNeedsSetup(true);
        }
        setError(
          res.status === 401
            ? 'ভুল অ্যাডমিন পাসওয়ার্ড! সঠিক পাসওয়ার্ড দিয়ে চেষ্টা করুন।'
            : payload.error || 'ভেরিফিকেশন ব্যর্থ হয়েছে।'
        );
        return;
      }

      if (payload.token) {
        setPasscode('');
        setConfirmPasscode('');
        onUnlocked(payload.token);
      }
    } catch {
      setError('সার্ভারে সংযোগ সমস্যা হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-16 sm:py-24">
      <div className="bg-[#13161C] border border-white/10 rounded-xl p-7 sm:p-8 space-y-6">
        <div className="space-y-3 text-center">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#1C2029] border border-white/10 flex items-center justify-center">
            {needsSetup ? (
              <KeyRound className="w-5 h-5 text-amber-400" />
            ) : (
              <Lock className="w-5 h-5 text-rose-400" />
            )}
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-white">
              {needsSetup ? 'অ্যাডমিন পাসওয়ার্ড সেটআপ' : 'অ্যাডমিন প্যানেল লকড'}
            </h1>
            <p className="text-xs text-neutral-400 leading-relaxed">
              {needsSetup
                ? 'প্রথমবারের জন্য আপনার /admin পাসওয়ার্ড সেট করুন। স্থায়ীভাবে সংরক্ষণ করতে Settings → Secrets-এ ADMIN_PASSCODE সেট করুন।'
                : '/admin অ্যাক্সেস করতে অনুগ্রহ করে অ্যাডমিন পাসওয়ার্ড দিন।'}
            </p>
          </div>
        </div>

        {checking ? (
          <div className="py-8 text-center text-xs text-neutral-400">যাচাই করা হচ্ছে...</div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="adminPasscode" className="block text-xs font-medium text-neutral-300">
                {needsSetup ? 'নতুন অ্যাডমিন পাসওয়ার্ড' : 'অ্যাডমিন পাসওয়ার্ড'}
              </label>
              <div className="relative">
                <input
                  id="adminPasscode"
                  type={showPasscode ? 'text' : 'password'}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  placeholder="••••••••"
                  maxLength={128}
                  required
                  className="w-full pl-3.5 pr-10 py-2.5 bg-[#0B0D10] border border-white/15 focus:border-rose-500 rounded-lg text-sm font-mono text-white placeholder:text-neutral-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((prev) => !prev)}
                  aria-label={showPasscode ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-500 hover:text-neutral-200 cursor-pointer"
                >
                  {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div className="space-y-1.5">
                <label
                  htmlFor="confirmAdminPasscode"
                  className="block text-xs font-medium text-neutral-300"
                >
                  পাসওয়ার্ড নিশ্চিত করুন
                </label>
                <input
                  id="confirmAdminPasscode"
                  type={showPasscode ? 'text' : 'password'}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  maxLength={128}
                  required
                  className="w-full px-3.5 py-2.5 bg-[#0B0D10] border border-white/15 focus:border-rose-500 rounded-lg text-sm font-mono text-white placeholder:text-neutral-600 focus:outline-none"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? 'যাচাই হচ্ছে...'
                : needsSetup
                  ? 'পাসওয়ার্ড সেট করে আনলক করুন'
                  : 'আনলক করুন'}
            </button>
          </form>
        )}

        <div className="pt-2 border-t border-white/10 text-center">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>হোম পেজে ফিরে যান</span>
          </button>
        </div>
      </div>
    </div>
  );
}
