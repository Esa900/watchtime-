import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Lock, LogOut, Menu, X } from 'lucide-react';
import type { AppView } from '../types';

interface HeaderProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  user: User | null;
  hasAccess: boolean;
  isAdmin: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  authLoading: boolean;
}

export function Header({
  currentView,
  onNavigate,
  user,
  hasAccess,
  isAdmin,
  onSignIn,
  onSignOut,
  authLoading,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { id: AppView; label: string; showLock?: boolean }[] = [
    { id: 'home', label: 'প্ল্যান' },
    { id: 'payment', label: 'পেমেন্ট' },
    { id: 'studio', label: 'স্টুডিও', showLock: !hasAccess },
  ];

  const handleNav = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#0B0D10]/95 backdrop-blur-md border-b border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-sm"
        >
          WatchGrid
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-8" aria-label="Primary navigation">
          {navItems.map((item) => {
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`relative inline-flex items-center gap-1.5 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-sm ${
                  active ? 'text-white' : 'text-neutral-400 hover:text-white'
                }`}
              >
                {item.showLock && <Lock className="w-3.5 h-3.5 text-neutral-500 shrink-0" />}
                <span>{item.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[19px] h-0.5 bg-rose-500"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              disabled={authLoading}
              title={user.email ?? 'Sign out'}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-neutral-200 bg-[#1A1E26] hover:bg-[#232833] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>লগআউট</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {authLoading ? 'অপেক্ষা করুন...' : 'গুগল লগইন'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle menu"
            className="md:hidden inline-flex items-center justify-center w-10 h-10 text-neutral-300 hover:text-white rounded-lg border border-white/10 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-white/10 bg-[#0B0D10] px-4 py-3 space-y-1">
          {navItems.map((item) => {
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                  active ? 'bg-[#1A1E26] text-white' : 'text-neutral-300 hover:bg-white/5'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  {item.showLock && <Lock className="w-3.5 h-3.5 text-neutral-500" />}
                  {item.label}
                </span>
              </button>
            );
          })}
          {user && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onSignOut();
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-medium text-neutral-300 hover:bg-white/5 rounded-lg border-t border-white/10 mt-2 pt-3 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="truncate">{user.email} — লগআউট</span>
            </button>
          )}
        </div>
      )}
    </header>
  );
}
