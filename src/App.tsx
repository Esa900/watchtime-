import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminLockGate } from './components/AdminLockGate';
import { AdminPanel } from './components/AdminPanel';
import { AuthView } from './components/AuthView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { LandingView } from './components/LandingView';
import { PaymentSection } from './components/PaymentSection';
import { StudioView } from './components/StudioView';
import { PAYMENT_NUMBER } from './lib/constants';
import type {
  AppView,
  AuthUser,
  MembershipRecord,
  PaymentRecord,
  PlanId,
  VideoSessionRecord,
} from './types';

function getInitialRoute(): { view: AppView; authMode: 'login' | 'register' } {
  const rawHash = window.location.hash.replace(/^#\/?/, '').replace(/\/+$/, '');
  const pathname = (window.location.pathname.replace(/\/+$/, '') || '/').toLowerCase();
  const target = rawHash ? `/${rawHash.toLowerCase()}` : pathname;
  if (target === '/admin') return { view: 'admin', authMode: 'login' };
  if (target === '/payment') return { view: 'payment', authMode: 'login' };
  if (target === '/studio') return { view: 'studio', authMode: 'login' };
  if (target === '/register') return { view: 'auth', authMode: 'register' };
  if (target === '/login') return { view: 'auth', authMode: 'login' };
  return { view: 'home', authMode: 'login' };
}

function getPathForView(view: AppView, authMode: 'login' | 'register' = 'login'): string {
  if (view === 'admin') return '/admin';
  if (view === 'payment') return '/payment';
  if (view === 'studio') return '/studio';
  if (view === 'auth') return authMode === 'register' ? '/register' : '/login';
  return '/';
}

function WatchGridApp() {
  const initialRoute = useMemo(() => getInitialRoute(), []);
  const [currentView, setCurrentView] = useState<AppView>(initialRoute.view);
  const [authMode, setAuthMode] = useState<'login' | 'register'>(initialRoute.authMode);
  const [authContextMessage, setAuthContextMessage] = useState<string | null>(null);
  const [returnAfterAuth, setReturnAfterAuth] = useState<AppView>('home');
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('1_year');

  // Bearer tokens held strictly in JS/React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [membership, setMembership] = useState<MembershipRecord | null>(null);
  const [userPayments, setUserPayments] = useState<PaymentRecord[]>([]);
  const [savedSessions, setSavedSessions] = useState<VideoSessionRecord[]>([]);

  const hasAccess = useMemo(() => {
    if (!membership || membership.status !== 'active') return false;
    if (!membership.expiresAt) return true;
    return new Date(membership.expiresAt).getTime() > Date.now();
  }, [membership]);

  const navigateTo = useCallback(
    (view: AppView, options?: { mode?: 'login' | 'register'; message?: string; returnTo?: AppView }) => {
      const nextMode = options?.mode ?? 'login';
      if (view === 'auth') {
        setAuthMode(nextMode);
        setAuthContextMessage(options?.message ?? null);
        setReturnAfterAuth(options?.returnTo ?? 'home');
      } else {
        setAuthContextMessage(null);
      }

      const nextPath = getPathForView(view, nextMode);
      if (window.location.pathname !== nextPath) {
        window.history.pushState({ view, authMode: nextMode }, '', nextPath);
      }
      setCurrentView(view);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  // Sync browser back/forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const route = getInitialRoute();
      setCurrentView(route.view);
      setAuthMode(route.authMode);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Poll /api/auth/me every 5s while logged in and locked/pending so admin approval unlocks studio automatically
  useEffect(() => {
    if (!authToken || hasAccess) return;
    let active = true;

    const refreshMe = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/auth/me', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) {
          if (res.status === 401 && active) {
            setAuthToken(null);
            setUser(null);
            setMembership(null);
            setUserPayments([]);
            setSavedSessions([]);
          }
          return;
        }
        const data = (await res.json()) as {
          user: AuthUser;
          membership: MembershipRecord | null;
          payments: PaymentRecord[];
          savedSessions: VideoSessionRecord[];
        };
        if (active) {
          setUser(data.user);
          setMembership(data.membership);
          setUserPayments(data.payments);
          setSavedSessions(data.savedSessions);
        }
      } catch {
        // ignore transient network errors during background poll
      }
    };

    const id = window.setInterval(() => void refreshMe(), 5000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [authToken, hasAccess]);

  const handleLockAdmin = useCallback(async () => {
    const token = adminToken;
    setAdminToken(null);
    if (token) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // already cleared locally
      }
    }
  }, [adminToken]);

  const handleSignOut = async () => {
    const token = authToken;
    setAuthToken(null);
    setUser(null);
    setMembership(null);
    setUserPayments([]);
    setSavedSessions([]);
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // already cleared locally
      }
    }
    navigateTo('home');
  };

  const handleSelectPlan = (planId: PlanId) => {
    setSelectedPlan(planId);
    if (!user) {
      navigateTo('auth', {
        mode: 'register',
        message: 'পেমেন্ট করতে প্রথমে আপনার নাম, ইউজারনেম ও পাসওয়ার্ড দিয়ে রেজিস্ট্রেশন বা লগইন করুন।',
        returnTo: 'payment',
      });
      return;
    }
    navigateTo('payment');
  };

  const pendingPaymentCount = userPayments.filter((p) => p.status === 'pending').length;

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0D10] text-neutral-100">
      <Header
        currentView={currentView}
        onNavigate={(view) => navigateTo(view)}
        user={user}
        hasAccess={hasAccess}
        onOpenAuth={() => navigateTo('auth', { mode: 'login', returnTo: 'home' })}
        onSignOut={handleSignOut}
      />

      <main className="flex-1">
        {currentView === 'home' && (
          <LandingView
            hasAccess={hasAccess}
            membership={membership}
            pendingPaymentCount={pendingPaymentCount}
            onSelectPlan={handleSelectPlan}
            onOpenStudio={() => navigateTo('studio')}
          />
        )}

        {currentView === 'auth' && (
          <AuthView
            initialMode={authMode}
            contextMessage={authContextMessage}
            onAuthenticated={(payload) => {
              setAuthToken(payload.token);
              setUser(payload.user);
              setMembership(payload.membership);
              setUserPayments(payload.payments);
              setSavedSessions(payload.savedSessions);
              const nextActive =
                payload.membership?.status === 'active' &&
                (!payload.membership.expiresAt ||
                  new Date(payload.membership.expiresAt).getTime() > Date.now());
              navigateTo(returnAfterAuth === 'home' && nextActive ? 'studio' : returnAfterAuth);
            }}
            onBackHome={() => navigateTo('home')}
          />
        )}

        {currentView === 'payment' && (
          <PaymentSection
            user={user}
            authToken={authToken}
            selectedPlan={selectedPlan}
            onSelectPlan={setSelectedPlan}
            userPayments={userPayments}
            hasAccess={hasAccess}
            onPaymentSubmitted={(payment) => setUserPayments((prev) => [payment, ...prev])}
            onOpenAuth={() =>
              navigateTo('auth', {
                mode: 'login',
                message: 'পেমেন্ট সাবমিট করতে লগইন বা রেজিস্ট্রেশন করুন।',
                returnTo: 'payment',
              })
            }
            onOpenStudio={() => navigateTo('studio')}
          />
        )}

        {currentView === 'studio' && (
          <StudioView
            user={user}
            authToken={authToken}
            hasAccess={hasAccess}
            membership={membership}
            savedSessions={savedSessions}
            onSessionAdded={(session) => setSavedSessions((prev) => [session, ...prev])}
            onSessionDeleted={(sessionId) =>
              setSavedSessions((prev) => prev.filter((s) => s.id !== sessionId))
            }
            onGoToPayment={() => navigateTo('payment')}
            onOpenAuth={() =>
              navigateTo('auth', {
                mode: 'login',
                message: 'স্টুডিও অ্যাক্সেস করতে লগইন বা রেজিস্ট্রেশন করুন।',
                returnTo: 'studio',
              })
            }
          />
        )}

        {currentView === 'admin' && !adminToken && (
          <AdminLockGate
            onUnlocked={(token) => setAdminToken(token)}
            onBackHome={() => navigateTo('home')}
          />
        )}

        {currentView === 'admin' && adminToken && (
          <AdminPanel
            adminToken={adminToken}
            onLockPanel={handleLockAdmin}
            onSessionExpired={() => setAdminToken(null)}
          />
        )}
      </main>

      <footer className="border-t border-white/10 py-8 px-4 sm:px-6 lg:px-8 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-neutral-500">
          <div className="space-y-1">
            <p className="font-display font-semibold text-neutral-300">WatchGrid</p>
            <p>
              bKash / Nagad Personal:{' '}
              <span className="font-mono text-neutral-300 tabular-nums">{PAYMENT_NUMBER}</span> ·
              ব্যবহারের আগে VPN কানেক্ট করুন
            </p>
          </div>
          <p>© {new Date().getFullYear()} WatchGrid. সর্বস্বত্ব সংরক্ষিত।</p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WatchGridApp />
    </ErrorBoundary>
  );
}
