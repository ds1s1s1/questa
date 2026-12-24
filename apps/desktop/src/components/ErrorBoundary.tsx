import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode; fallbackTitle?: string },
  State
> {
  constructor(props: { children: React.ReactNode; fallbackTitle?: string }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected render error' };
  }

  render() {
    const isAr = document.documentElement.lang !== 'en';
    if (this.state.hasError) {
      return (
        <div className="khatma-glass mx-auto my-8 flex max-w-lg flex-col items-center gap-3 rounded-2xl border border-rose-500/35 p-6 text-center">
          <AlertTriangle className="h-7 w-7 text-rose-400" />
          <h2 className="text-base font-black text-white">
            {this.props.fallbackTitle ||
              (isAr ? 'حدث خطأ غير متوقع في عرض هذه الصفحة' : 'This page hit an unexpected error')}
          </h2>
          <p className="text-xs text-slate-400">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="pressable inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black"
            style={{
              backgroundColor: 'var(--khatma-accent)',
              color: 'var(--khatma-accent-fg)',
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {isAr ? 'إعادة المحاولة' : 'Try again'}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
