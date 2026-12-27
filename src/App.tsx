import { useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { Lock } from 'lucide-react';
import { AdminLockGate } from './components/AdminLockGate';
import { AdminPanel } from './components/AdminPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { LandingView } from './components/LandingView';
import { PaymentSection } from './components/PaymentSection';
import { StudioView } from './components/StudioView';
import { ADMIN_EMAIL, PAYMENT_NUMBER } from './lib/constants';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isAdminUser,
  OperationType,
} from './lib/firebase';
import type {
  AppView,
  MembershipDoc,
  PaymentDoc,
  PlanId,
  VideoSessionDoc,
} from './types';

function getInitialViewFromPath(): AppView {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/admin') return 'admin';
  if (pathname === '/payment') return 'payment';
  if (pathname === '/studio') return 'studio';
  return 'home';
}

function getPathForView(view: AppView): string {
  if (view === 'admin') return '/admin';
  if (view === 'payment') return '/payment';
  if (view === 'studio') return '/studio';
  return '/';
}

function WatchGridApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [currentView, setCurrentView] = useState<AppView>(() => getInitialViewFromPath());
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('1_year');
  // Server-issued admin session token held strictly in JS/React memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [membership, setMembership] = useState<MembershipDoc | null>(null);
  const [userPayments, setUserPayments] = useState<PaymentDoc[]>([]);
  const [savedSessions, setSavedSessions] = useState<VideoSessionDoc[]>([]);
  const [adminPayments, setAdminPayments] = useState<PaymentDoc[]>([]);
  const [adminMemberships, setAdminMemberships] = useState<MembershipDoc[]>([]);

  const isAdmin = useMemo(
    () => isAdminUser(user?.email, user?.emailVerified),
    [user?.email, user?.emailVerified]
  );

  const hasActiveMembership = useMemo(() => {
    if (!membership || membership.status !== 'active') return false;
    if (!membership.expiresAt) return true;
    return membership.expiresAt.toDate().getTime() > Date.now();
  }, [membership]);

  const hasAccess = isAdmin || hasActiveMembership;

  const navigateTo = (view: AppView) => {
    const nextPath = getPathForView(view);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ view }, '', nextPath);
    }
    setCurrentView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Sync browser back/forward navigation
  useEffect(() => {
    const handlePopState = () => {
      setCurrentView(getInitialViewFromPath());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Verify held in-memory admin token when switching back to /admin
  useEffect(() => {
    if (currentView !== 'admin' || !adminToken) return;
    let active = true;

    async function verifySession() {
      try {
        const res = await fetch('/api/admin/status', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (!res.ok) {
          if (active) setAdminToken(null);
          return;
        }
        const data = (await res.json()) as { authenticated?: boolean };
        if (active && !data.authenticated) {
          setAdminToken(null);
        }
      } catch {
        if (active) setAdminToken(null);
      }
    }

    void verifySession();
    return () => {
      active = false;
    };
  }, [currentView, adminToken]);

  // Auth readiness listener + profile upsert
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setMembership(null);
        setUserPayments([]);
        setSavedSessions([]);
        setAdminPayments([]);
        setAdminMemberships([]);
        return;
      }

      if (nextUser.emailVerified && nextUser.email) {
        const userRef = doc(db, 'users', nextUser.uid);
        try {
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: nextUser.uid,
              email: nextUser.email,
              displayName: (
                nextUser.displayName ||
                nextUser.email.split('@')[0] ||
                'Creator'
              ).slice(0, 100),
              photoURL: nextUser.photoURL ? nextUser.photoURL.slice(0, 500) : null,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${nextUser.uid}`);
        }
      }
    });

    return unsubscribe;
  }, []);

  // Live listener for current user's membership (unlocks studio immediately upon admin approval!)
  const uid = user?.uid ?? null;
  const emailVerified = Boolean(user?.emailVerified);

  useEffect(() => {
    if (!authReady || !uid || !emailVerified) return;

    const membershipPath = `memberships/${uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'memberships', uid),
      (snap) => {
        if (snap.exists()) {
          setMembership(snap.data() as MembershipDoc);
        } else {
          setMembership(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, membershipPath);
      }
    );

    return unsubscribe;
  }, [authReady, uid, emailVerified]);

  // Live listener for current user's payments
  useEffect(() => {
    if (!authReady || !uid || !emailVerified) return;

    const path = 'payments';
    const q = query(collection(db, path), where('userId', '==', uid), limit(30));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as PaymentDoc);
        list.sort((a, b) => {
          const ta = a.createdAt?.toDate?.()?.getTime?.() ?? 0;
          const tb = b.createdAt?.toDate?.()?.getTime?.() ?? 0;
          return tb - ta;
        });
        setUserPayments(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [authReady, uid, emailVerified]);

  // Live listener for current user's saved video sessions
  useEffect(() => {
    if (!authReady || !uid || !emailVerified) return;

    const path = 'videoSessions';
    const q = query(collection(db, path), where('userId', '==', uid), limit(25));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as VideoSessionDoc);
        list.sort((a, b) => {
          const ta = a.createdAt?.toDate?.()?.getTime?.() ?? 0;
          const tb = b.createdAt?.toDate?.()?.getTime?.() ?? 0;
          return tb - ta;
        });
        setSavedSessions(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [authReady, uid, emailVerified]);

  // Admin-only listeners (requires both unlocked /admin passcode session AND verified admin Google account)
  useEffect(() => {
    if (!authReady || !uid || !isAdmin || !adminToken) return;

    const unsubPayments = onSnapshot(
      query(collection(db, 'payments'), limit(100)),
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as PaymentDoc);
        list.sort((a, b) => {
          const ta = a.createdAt?.toDate?.()?.getTime?.() ?? 0;
          const tb = b.createdAt?.toDate?.()?.getTime?.() ?? 0;
          return tb - ta;
        });
        setAdminPayments(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'payments');
      }
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'memberships'), limit(100)),
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as MembershipDoc);
        list.sort((a, b) => {
          const ta = a.updatedAt?.toDate?.()?.getTime?.() ?? 0;
          const tb = b.updatedAt?.toDate?.()?.getTime?.() ?? 0;
          return tb - ta;
        });
        setAdminMemberships(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'memberships');
      }
    );

    return () => {
      unsubPayments();
      unsubMembers();
    };
  }, [authReady, uid, isAdmin, adminToken]);

  const handleLockAdmin = async () => {
    const token = adminToken;
    setAdminToken(null);
    setAdminPayments([]);
    setAdminMemberships([]);
    if (token) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // local token is already cleared
      }
    }
  };

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Login failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('গুগল লগইন সম্পন্ন হয়নি। আবার চেষ্টা করুন।');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    try {
      await handleLockAdmin();
      await signOut(auth);
      navigateTo('home');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSelectPlan = (planId: PlanId) => {
    setSelectedPlan(planId);
    navigateTo('payment');
  };

  const pendingPaymentCount = userPayments.filter((p) => p.status === 'pending').length;

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0D10] text-neutral-100">
      <Header
        currentView={currentView}
        onNavigate={navigateTo}
        user={user}
        hasAccess={hasAccess}
        isAdmin={isAdmin}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        authLoading={authLoading}
      />

      {authError && (
        <div className="bg-rose-500/10 border-b border-rose-500/30 px-4 py-2.5 text-center text-xs text-rose-300">
          {authError}
        </div>
      )}

      <main className="flex-1">
        {currentView === 'home' && (
          <LandingView
            hasAccess={hasAccess}
            isAdmin={isAdmin}
            membership={membership}
            pendingPaymentCount={pendingPaymentCount}
            onSelectPlan={handleSelectPlan}
            onOpenStudio={() => navigateTo('studio')}
            onOpenAdmin={() => navigateTo('admin')}
          />
        )}

        {currentView === 'payment' && (
          <PaymentSection
            user={user}
            selectedPlan={selectedPlan}
            onSelectPlan={setSelectedPlan}
            userPayments={userPayments}
            hasAccess={hasAccess}
            onSignIn={handleSignIn}
            onOpenStudio={() => navigateTo('studio')}
          />
        )}

        {currentView === 'studio' && (
          <StudioView
            user={user}
            hasAccess={hasAccess}
            isAdmin={isAdmin}
            membership={membership}
            savedSessions={savedSessions}
            onGoToPayment={() => navigateTo('payment')}
            onSignIn={handleSignIn}
          />
        )}

        {currentView === 'admin' && !adminToken && (
          <AdminLockGate
            onUnlocked={(token) => setAdminToken(token)}
            onBackHome={() => navigateTo('home')}
          />
        )}

        {currentView === 'admin' && adminToken && (!user || !isAdmin) && (
          <div className="max-w-lg mx-auto px-4 sm:px-6 py-20">
            <div className="bg-[#13161C] border border-white/10 rounded-xl p-8 text-center space-y-5">
              <div className="w-12 h-12 mx-auto rounded-xl bg-[#1C2029] border border-white/10 flex items-center justify-center">
                <Lock className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="space-y-2">
                <h1 className="font-display text-xl font-bold text-white">
                  পাসওয়ার্ড আনলক হয়েছে
                </h1>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  পেমেন্ট ও মেম্বারশিপ ডেটা নিরাপদে লোড ও অ্যাপ্রুভ করতে অ্যাডমিন গুগল
                  অ্যাকাউন্ট (<span className="font-mono text-neutral-200">{ADMIN_EMAIL}</span>)
                  দিয়ে সাইন-ইন করুন।
                </p>
                {user && !isAdmin && (
                  <p className="text-xs text-rose-400 pt-1">
                    বর্তমান অ্যাকাউন্ট ({user.email}) অ্যাডমিন নয়।
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={authLoading}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {user ? 'অন্য গুগল অ্যাকাউন্ট ব্যবহার করুন' : 'গুগল লগইন করুন'}
                </button>
                <button
                  type="button"
                  onClick={handleLockAdmin}
                  className="px-4 py-2.5 text-sm font-medium text-neutral-300 bg-[#1E232E] hover:bg-[#282F3D] border border-white/10 rounded-lg transition-colors cursor-pointer"
                >
                  লক করুন
                </button>
              </div>
            </div>
          </div>
        )}

        {currentView === 'admin' && adminToken && isAdmin && user && (
          <AdminPanel
            user={user}
            payments={adminPayments}
            memberships={adminMemberships}
            onLockPanel={handleLockAdmin}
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
