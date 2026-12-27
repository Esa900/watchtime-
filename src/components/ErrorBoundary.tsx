import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message;
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string };
      if (parsed?.error) {
        readable = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#0B0D10] text-neutral-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-[#13161C] border border-white/10 rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3 text-rose-400">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h1 className="font-display text-lg font-semibold">সমস্যা হয়েছে / Something went wrong</h1>
          </div>
          <p className="text-sm text-neutral-300 leading-relaxed break-words">
            {this.state.message || 'An unexpected error occurred while loading the application.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>পেজ রিলোড করুন</span>
          </button>
        </div>
      </div>
    );
  }
}
