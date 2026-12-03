import React, { useEffect, useId, useRef, useState } from 'react';
import { Car, Landmark, Ambulance, ShieldCheck, X, ArrowRight } from 'lucide-react';

const ROLE_META = {
  driver: {
    title: 'Driver Portal',
    subtitle: 'Navigation, 100m pothole alerts & Shield SOS',
    Icon: Car,
    iconClasses: 'bg-accent-solid text-text-on-accent',
  },
  gov_admin: {
    title: 'Government Admin Portal',
    subtitle: 'Complaints, issue resolution & road hazard map',
    Icon: Landmark,
    iconClasses: 'bg-bg-dark text-text-inverse',
  },
  emergency_services: {
    title: 'Emergency Services Portal',
    subtitle: 'PIN-verified rescue dispatch & crash alerts',
    Icon: Ambulance,
    iconClasses: 'bg-danger-solid text-text-on-danger',
  },
};

export default function RoleAuthDialog({ open, role, onSuccess, onClose }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [mode, setMode] = useState('signup');
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    vehicle_info: '',
    blood_group: '',
    station_name: '',
    location_sharing_enabled: true,
    sms_permission_enabled: true,
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const meta = ROLE_META[role] || ROLE_META.driver;
  const RoleIcon = meta.Icon;

  useEffect(() => {
    setError('');
    setMode('signup');
    setForm((prev) => ({
      ...prev,
      full_name: '',
      email: '',
      phone: '',
      vehicle_info: '',
      blood_group: '',
      station_name: '',
    }));
  }, [role, open]);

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

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onDialogClose = () => onClose?.();
    dialog.addEventListener('close', onDialogClose);
    return () => dialog.removeEventListener('close', onDialogClose);
  }, [onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (mode === 'signup' && !form.full_name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!form.phone.trim() && !form.email.trim()) {
      setError('Enter a mobile number or email address.');
      return;
    }

    setLoading(true);
    try {
      await onSuccess({ ...form, mode, role });
      dialogRef.current?.close();
    } catch (err) {
      setError(err?.message || 'Could not complete sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoEnter = async () => {
    setLoading(true);
    try {
      await onSuccess({
        mode: 'demo',
        role,
        full_name:
          role === 'driver'
            ? 'Aarav Patel'
            : role === 'gov_admin'
            ? 'Officer R. Sharma'
            : 'EMS Unit 108',
        email: `${role}@roadkavach.demo`,
        phone: '+91 98765 43210',
        vehicle_info: role === 'driver' ? 'GJ-01-RK-2026' : '',
        blood_group: role === 'driver' ? 'O+' : '',
        station_name: role === 'emergency_services' ? 'Civil Hospital Trauma 108' : '',
        location_sharing_enabled: true,
        sms_permission_enabled: true,
      });
      dialogRef.current?.close();
    } finally {
      setLoading(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      closedby="any"
      className="w-full max-w-lg rounded-3xl shadow-2xl"
    >
      <div className="glass-panel-strong rounded-3xl bg-bg-surface p-6 text-text-primary">
        <div className="flex items-start justify-between gap-4 border-b border-separator pb-4">
          <div className="flex items-center gap-3">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${meta.iconClasses}`}>
              <RoleIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id={titleId} className="text-lg font-bold text-text-primary">
                {meta.title}
              </h1>
              <p className="text-xs text-text-secondary">{meta.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close sign up dialog"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-text-muted hover:bg-bg-sunken hover:text-text-primary"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-bg-sunken p-1">
          {[
            { id: 'signup', label: 'Sign Up' },
            { id: 'signin', label: 'Sign In' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setError('');
              }}
              className={`min-h-10 cursor-pointer rounded-xl text-xs font-bold transition-colors ${
                mode === tab.id ? 'bg-bg-surface text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label htmlFor="ra-name" className="mb-1 block text-xs font-semibold text-text-secondary">
                Full Name <span className="text-danger-text">*</span>
              </label>
              <input
                id="ra-name"
                type="text"
                autoComplete="name"
                value={form.full_name}
                onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                placeholder={role === 'emergency_services' ? 'Unit Lead Vikram' : 'Aarav Patel'}
                className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-text-primary"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ra-phone" className="mb-1 block text-xs font-semibold text-text-secondary">
                Registered Mobile Number
              </label>
              <input
                id="ra-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+91 98765 43210"
                className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-text-primary"
              />
            </div>
            <div>
              <label htmlFor="ra-email" className="mb-1 block text-xs font-semibold text-text-secondary">
                Email Address
              </label>
              <input
                id="ra-email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="name@example.com"
                className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-text-primary"
              />
            </div>
          </div>

          {mode === 'signup' && role === 'driver' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ra-vehicle" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Vehicle Number
                </label>
                <input
                  id="ra-vehicle"
                  type="text"
                  value={form.vehicle_info}
                  onChange={(e) => setForm((f) => ({ ...f, vehicle_info: e.target.value }))}
                  placeholder="GJ-01-XX-1234"
                  className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-text-primary"
                />
              </div>
              <div>
                <label htmlFor="ra-blood" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Blood Group
                </label>
                <select
                  id="ra-blood"
                  value={form.blood_group}
                  onChange={(e) => setForm((f) => ({ ...f, blood_group: e.target.value }))}
                  className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
                >
                  <option value="">Select</option>
                  {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {mode === 'signup' && role === 'emergency_services' && (
            <div>
              <label htmlFor="ra-station" className="mb-1 block text-xs font-semibold text-text-secondary">
                Emergency Station Name
              </label>
              <input
                id="ra-station"
                type="text"
                value={form.station_name}
                onChange={(e) => setForm((f) => ({ ...f, station_name: e.target.value }))}
                placeholder="108 Trauma Unit"
                className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-text-primary"
              />
            </div>
          )}

          {mode === 'signup' && role === 'driver' && (
            <div className="space-y-2 rounded-2xl border border-border-subtle bg-bg-sunken p-3 text-xs text-text-primary">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={form.location_sharing_enabled}
                  onChange={(e) => setForm((f) => ({ ...f, location_sharing_enabled: e.target.checked }))}
                  className="h-4 w-4 accent-accent-solid"
                />
                <span>Allow live GPS location sharing for pothole alerts &amp; Shield</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={form.sms_permission_enabled}
                  onChange={(e) => setForm((f) => ({ ...f, sms_permission_enabled: e.target.checked }))}
                  className="h-4 w-4 accent-accent-solid"
                />
                <span>Allow automated emergency SMS alerts with verification code</span>
              </label>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-danger-border bg-danger-subtle px-3 py-2 text-xs text-danger-text">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="submit"
              disabled={loading}
              className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 py-3 text-sm font-bold text-text-on-accent transition-colors hover:bg-accent-solid-hover disabled:opacity-60"
            >
              <span>{loading ? 'Connecting...' : mode === 'signup' ? 'Create Account & Continue' : 'Sign In'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleDemoEnter}
              className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-default bg-bg-sunken px-4 text-xs font-semibold text-text-secondary transition-colors hover:text-text-primary"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
              <span>Quick Demo Access ({meta.title.replace(' Portal', '')})</span>
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
