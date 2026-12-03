import React from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

function ToastItem({ toast, onDismiss }) {
  const palette =
    toast.type === 'error'
      ? 'border-danger-border bg-bg-surface text-text-primary'
      : toast.type === 'warning'
      ? 'border-warning-border bg-bg-surface text-text-primary'
      : toast.type === 'success'
      ? 'border-success-border bg-bg-surface text-text-primary'
      : 'border-border-default bg-bg-surface text-text-primary';

  const iconPalette =
    toast.type === 'error'
      ? 'bg-danger-subtle text-danger-text'
      : toast.type === 'warning'
      ? 'bg-warning-subtle text-warning-text'
      : toast.type === 'success'
      ? 'bg-success-subtle text-success-text'
      : 'bg-accent-subtle text-accent-text';

  const Icon =
    toast.type === 'error' || toast.type === 'warning'
      ? AlertTriangle
      : toast.type === 'success'
      ? CheckCircle2
      : Info;

  return (
    <div
      role="status"
      className={`pointer-events-auto w-full rounded-2xl border px-3.5 py-3 shadow-lg ${palette}`}
    >
      <div className="flex items-start gap-2.5">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${iconPalette}`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          {toast.title && <p className="text-xs font-bold leading-snug sm:text-sm">{toast.title}</p>}
          {toast.message && (
            <p className="mt-0.5 text-[11px] leading-snug text-text-secondary sm:text-xs">
              {toast.message}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onDismiss(toast.id)}
          aria-label="Dismiss notification"
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-bg-sunken hover:text-text-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export default function ToastRegion({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      className="pointer-events-none fixed top-[68px] right-3 left-3 z-50 flex flex-col gap-2 sm:top-20 sm:right-5 sm:left-auto sm:w-full sm:max-w-sm"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
