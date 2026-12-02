import React, { useEffect, useId, useRef, useState } from 'react';
import { Phone, ShieldAlert, X, Save, Smartphone } from 'lucide-react';

export default function EmergencyContactDialog({
  open,
  initialContact,
  motionSupported,
  motionPermission,
  onRequestMotionPermission,
  onSave,
  onClose,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [form, setForm] = useState(initialContact);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(initialContact);
    setErrors({});
  }, [initialContact, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback for browsers lacking <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => onClose?.();
    dialog.addEventListener('close', handleClose);

    let pressedOutside = false;
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [onClose]);

  const validateField = (name, value) => {
    if (name === 'driver_name' && !value.trim()) return 'Driver name is required.';
    if (name === 'primary_name' && !value.trim()) return 'Contact name is required.';
    if (name === 'primary_phone') {
      const digits = value.replace(/\D/g, '');
      if (digits.length < 7) return 'Enter a valid phone number (at least 7 digits).';
    }
    return '';
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      const nextErr = validateField(name, value);
      setErrors((prev) => ({ ...prev, [name]: nextErr }));
    }
  };

  const handleBlur = (e) => {
    const { name, value } = e.target;
    const err = validateField(name, value);
    if (err) {
      setErrors((prev) => ({ ...prev, [name]: err }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {
      driver_name: validateField('driver_name', form.driver_name || ''),
      primary_name: validateField('primary_name', form.primary_name || ''),
      primary_phone: validateField('primary_phone', form.primary_phone || ''),
    };
    setErrors(nextErrors);

    const firstInvalid = Object.keys(nextErrors).find((k) => nextErrors[k]);
    if (firstInvalid) {
      document.getElementById(`ec-${firstInvalid}`)?.focus();
      return;
    }

    setSaving(true);
    try {
      await onSave(form);
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      closedby="any"
      className="w-full max-w-lg rounded-3xl shadow-2xl"
    >
      <div className="glass-panel-strong rounded-3xl bg-white p-6 text-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-500/12 text-red-600">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 id={titleId} className="text-lg font-bold text-slate-900">
                Emergency Contact &amp; Crash Detection
              </h1>
              <p className="text-xs text-slate-600">
                Automatically alerted when an impact or sudden collision stop is detected.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close emergency settings"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <div>
            <label htmlFor="ec-driver_name" className="mb-1 block text-sm font-semibold text-slate-800">
              Your Name (Driver) <span aria-hidden="true" className="text-red-600">*</span>
            </label>
            <input
              id="ec-driver_name"
              name="driver_name"
              type="text"
              autoComplete="name"
              required
              value={form.driver_name || ''}
              onChange={handleChange}
              onBlur={handleBlur}
              aria-invalid={Boolean(errors.driver_name)}
              aria-describedby={errors.driver_name ? 'ec-driver-err' : undefined}
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900"
            />
            {errors.driver_name && (
              <p id="ec-driver-err" className="mt-1 text-xs font-medium text-red-600">
                {errors.driver_name}
              </p>
            )}
          </div>

          <fieldset className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <legend className="px-2 text-xs font-bold uppercase tracking-wider text-slate-700">
              Primary Emergency Contact
            </legend>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ec-primary_name" className="mb-1 block text-sm font-semibold text-slate-800">
                  Contact Name <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <input
                  id="ec-primary_name"
                  name="primary_name"
                  type="text"
                  required
                  value={form.primary_name || ''}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  aria-invalid={Boolean(errors.primary_name)}
                  aria-describedby={errors.primary_name ? 'ec-pname-err' : undefined}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900"
                />
                {errors.primary_name && (
                  <p id="ec-pname-err" className="mt-1 text-xs font-medium text-red-600">
                    {errors.primary_name}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="ec-primary_relation" className="mb-1 block text-sm font-semibold text-slate-800">
                  Relationship
                </label>
                <select
                  id="ec-primary_relation"
                  name="primary_relation"
                  value={form.primary_relation || 'Family'}
                  onChange={handleChange}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900"
                >
                  <option value="Family">Family</option>
                  <option value="Spouse / Partner">Spouse / Partner</option>
                  <option value="Friend">Friend</option>
                  <option value="Roadside Assistance">Roadside Assistance</option>
                  <option value="Emergency Dispatch">Emergency Dispatch</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ec-primary_phone" className="mb-1 block text-sm font-semibold text-slate-800">
                  Phone Number <span aria-hidden="true" className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <input
                    id="ec-primary_phone"
                    name="primary_phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={form.primary_phone || ''}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    aria-invalid={Boolean(errors.primary_phone)}
                    aria-describedby={errors.primary_phone ? 'ec-pphone-err' : undefined}
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900"
                  />
                </div>
                {errors.primary_phone && (
                  <p id="ec-pphone-err" className="mt-1 text-xs font-medium text-red-600">
                    {errors.primary_phone}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="ec-primary_email" className="mb-1 block text-sm font-semibold text-slate-800">
                  Email (Optional)
                </label>
                <input
                  id="ec-primary_email"
                  name="primary_email"
                  type="email"
                  autoComplete="email"
                  spellCheck={false}
                  value={form.primary_email || ''}
                  onChange={handleChange}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900"
                />
              </div>
            </div>
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ec-countdown" className="mb-1 block text-sm font-semibold text-slate-800">
                SOS Countdown (seconds)
              </label>
              <select
                id="ec-countdown"
                name="auto_sos_countdown_sec"
                value={form.auto_sos_countdown_sec || 15}
                onChange={handleChange}
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900"
              >
                <option value={10}>10 seconds</option>
                <option value={15}>15 seconds (Recommended)</option>
                <option value={20}>20 seconds</option>
                <option value={30}>30 seconds</option>
              </select>
            </div>

            <div>
              <label htmlFor="ec-threshold" className="mb-1 block text-sm font-semibold text-slate-800">
                Crash Sensitivity (G-Force)
              </label>
              <select
                id="ec-threshold"
                name="impact_threshold_g"
                value={form.impact_threshold_g || 3.2}
                onChange={handleChange}
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900"
              >
                <option value={2.5}>High Sensitivity (2.5G)</option>
                <option value={3.2}>Balanced (3.2G)</option>
                <option value={4.2}>Heavy Impact Only (4.2G)</option>
              </select>
            </div>
          </div>

          {motionSupported && motionPermission === 'prompt-required' && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-3.5">
              <div className="flex items-center gap-2.5 text-xs text-blue-900">
                <Smartphone className="h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
                <span>Enable device accelerometer access for automatic crash G-force detection.</span>
              </div>
              <button
                type="button"
                onClick={onRequestMotionPermission}
                className="min-h-11 shrink-0 cursor-pointer rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Enable Sensors
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="min-h-11 cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save Emergency Contact'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
