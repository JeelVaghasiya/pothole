import React, { useEffect, useRef } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

function ToastItem({ toast, onDismiss }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    try {
      if (typeof el.showPopover === 'function' && !el.matches(':popover-open')) {
        el.showPopover();
      }
    } catch {
      // Progressive enhancement fallback if popover API is unavailable
    }
  }, []);

  const palette =
    toast.type === 'error'
      ? 'border-red-500/40 bg-red-950/90 text-red-50'
      : toast.type === 'warning'
      ? 'border-amber-500/40 bg-amber-950/90 text-amber-50'
      : toast.type === 'success'
      ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-50'
      : 'border-slate-400/35 bg-slate-900/90 text-slate-50';

  const Icon =
    toast.type === 'error' || toast.type === 'warning'
      ? AlertTriangle
      : toast.type === 'success'
      ? CheckCircle2
      : Info;

  return (
    <div
      ref={ref}
      popover="manual"
      role="status"
      className={`toast-popover pointer-events-auto relative m-0 w-full max-w-sm rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur-md ${palette}`}
      style={{ position: 'relative' }}
    >
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          {toast.title && <p className="text-sm font-semibold leading-snug">{toast.title}</p>}
          {toast.message && <p className="mt-0.5 text-xs text-slate-200/90">{toast.message}</p>}
        </div>
        <button
          type="button"
          onClick={() => onDismiss(toast.id)}
          aria-label="Dismiss notification"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export default function ToastRegion({ toasts, onDismiss }) {
  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2.5 sm:bottom-6 sm:right-6"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
