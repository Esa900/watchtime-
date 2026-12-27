import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, Eye, EyeOff, LogIn, UserPlus } from 'lucide-react';
import { SENDER_NUMBER_REGEX, USERNAME_REGEX } from '../lib/constants';
import type {
  AuthUser,
  MembershipRecord,
  PaymentRecord,
  VideoSessionRecord,
} from '../types';

interface AuthSuccessPayload {
  token: string;
  user: AuthUser;
  membership: MembershipRecord | null;
  payments: PaymentRecord[];
  savedSessions: VideoSessionRecord[];
}

interface AuthViewProps {
  initialMode?: 'login' | 'register';
  contextMessage?: string | null;
  onAuthenticated: (payload: AuthSuccessPayload) => void;
  onBackHome: () => void;
}

export function AuthView({
  initialMode = 'login',
  contextMessage,
  onAuthenticated,
  onBackHome,
}: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUsername = username.trim().toLowerCase();

    if (!USERNAME_REGEX.test(cleanUsername)) {
      setError('ইউজারনেম ৩–৩০ অক্ষরের হতে হবে (ইংরেজি ছোট হাতের অক্ষর, সংখ্যা, _ . -)।');
      return;
    }

    if (password.length < 6) {
      setError('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        setError('আপনার পুরো নাম লিখুন।');
        return;
      }
      const cleanPhone = phone.replace(/[\s-]/g, '');
      if (cleanPhone.length > 0 && !SENDER_NUMBER_REGEX.test(cleanPhone)) {
        setError('সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX), অথবা খালি রাখুন।');
        return;
      }
      if (password !== confirmPassword) {
        setError('দুটি পাসওয়ার্ড এক হয়নি। আবার মিলিয়ে দেখুন।');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body =
        mode === 'register'
          ? {
              fullName: fullName.trim(),
              username: cleanUsername,
              phone: phone.replace(/[\s-]/g, ''),
              password,
            }
          : {
              username: cleanUsername,
              password,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const payload = (await res.json()) as Partial<AuthSuccessPayload> & { error?: string };
      if (!res.ok || !payload.token || !payload.user) {
        setError(payload.error || 'অনুরোধ সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।');
        return;
      }

      onAuthenticated({
        token: payload.token,
        user: payload.user,
        membership: payload.membership ?? null,
        payments: payload.payments ?? [],
        savedSessions: payload.savedSessions ?? [],
      });
    } catch {
      setError('সার্ভারে সংযোগ করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-12 sm:py-16">
      <div className="bg-[#13161C] border border-white/10 rounded-xl p-7 sm:p-8 space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            {mode === 'login' ? 'অ্যাকাউন্টে লগইন করুন' : 'নতুন অ্যাকাউন্ট তৈরি করুন'}
          </h1>
          <p className="text-xs text-neutral-400 leading-relaxed">
            {contextMessage ||
              (mode === 'login'
                ? 'আপনার ইউজারনেম ও পাসওয়ার্ড দিয়ে প্রবেশ করুন।'
                : 'রেজিস্ট্রেশন করলে আপনার অ্যাকাউন্ট অ্যাডমিন ইউজার লিস্টে যুক্ত হবে।')}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 p-1 bg-[#0B0D10] border border-white/10 rounded-lg">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-[#1F2430] text-white'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            লগইন (Login)
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-rose-600 text-white'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            রেজিস্ট্রেশন (Register)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div className="space-y-1.5">
              <label htmlFor="fullName" className="block text-xs font-medium text-neutral-300">
                আপনার পুরো নাম
              </label>
              <input
                id="fullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="যেমন: Md. Rakib Hasan"
                maxLength={80}
                required
                className="w-full px-3.5 py-2.5 bg-[#0B0D10] border border-white/15 focus:border-rose-500 rounded-lg text-sm text-white placeholder:text-neutral-600 focus:outline-none"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="username" className="block text-xs font-medium text-neutral-300">
              ইউজারনেম (Username)
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
              placeholder="যেমন: rakib123"
              maxLength={30}
              required
              className="w-full px-3.5 py-2.5 bg-[#0B0D10] border border-white/15 focus:border-rose-500 rounded-lg text-sm font-mono text-white placeholder:text-neutral-600 focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <div className="space-y-1.5">
              <label htmlFor="phone" className="block text-xs font-medium text-neutral-300">
                মোবাইল নম্বর (ঐচ্ছিক)
              </label>
              <input
                id="phone"
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                maxLength={11}
                className="w-full px-3.5 py-2.5 bg-[#0B0D10] border border-white/15 focus:border-rose-500 rounded-lg text-sm font-mono text-white placeholder:text-neutral-600 focus:outline-none tabular-nums"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="password" className="block text-xs font-medium text-neutral-300">
              পাসওয়ার্ড
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="কমপক্ষে ৬ অক্ষর"
                maxLength={128}
                required
                className="w-full pl-3.5 pr-10 py-2.5 bg-[#0B0D10] border border-white/15 focus:border-rose-500 rounded-lg text-sm font-mono text-white placeholder:text-neutral-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-500 hover:text-neutral-200 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mode === 'register' && (
            <div className="space-y-1.5">
              <label
                htmlFor="confirmPassword"
                className="block text-xs font-medium text-neutral-300"
              >
                পাসওয়ার্ড নিশ্চিত করুন
              </label>
              <input
                id="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="আবার একই পাসওয়ার্ড দিন"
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
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {mode === 'register' ? (
              <UserPlus className="w-4 h-4" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            <span>
              {submitting
                ? 'অপেক্ষা করুন...'
                : mode === 'register'
                  ? 'রেজিস্ট্রেশন করুন'
                  : 'লগইন করুন'}
            </span>
          </button>
        </form>

        <div className="pt-3 border-t border-white/10 text-center">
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
