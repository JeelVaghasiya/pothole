import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Crosshair,
  Database,
  Download,
  Edit3,
  LocateFixed,
  Lock,
  LogOut,
  Map as MapIcon,
  MapPin,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles,
  Table2,
  Trash2,
} from 'lucide-react';
import LeafletMap from '../components/LeafletMap';
import AdminDeleteDialog from '../components/AdminDeleteDialog';
import ToastRegion from '../components/ToastRegion';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { SEVERITY_META, STATUS_META } from '../lib/geo';
import {
  createPothole,
  DEFAULT_COORDS,
  DEFAULT_SETTINGS,
  deletePothole,
  fetchAccidents,
  fetchPotholes,
  getSystemSettings,
  saveSystemSettings,
  seedPotholesAroundLocation,
  subscribeToAccidents,
  subscribeToPotholes,
  updateAccidentStatus,
  updatePothole,
} from '../services/dataService';

const ADMIN_SESSION_KEY = 'roadpulse_admin_unlocked';
const FALLBACK_PASSCODE = import.meta.env.VITE_ADMIN_ACCESS_KEY?.trim() || 'roadpulse-admin-2026';

const EMPTY_FORM = {
  title: '',
  road_name: '',
  latitude: DEFAULT_COORDS.lat,
  longitude: DEFAULT_COORDS.lng,
  severity: 'severe',
  status: 'active',
  recommended_speed_kmh: 20,
  warning_radius_m: 280,
  depth_cm: 8.5,
  diameter_cm: 55,
  lane_info: 'Center Lane',
  description: '',
};

const ACCIDENT_STATUS_BADGE = {
  active_sos: 'bg-red-500/15 text-red-700 border-red-500/30',
  acknowledged: 'bg-amber-500/15 text-amber-800 border-amber-500/30',
  dispatched: 'bg-blue-500/15 text-blue-700 border-blue-500/30',
  resolved: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
  false_alarm: 'bg-slate-500/15 text-slate-700 border-slate-500/30',
};

export default function AdminPage() {
  // Authentication state
  const [authorized, setAuthorized] = useState(() => sessionStorage.getItem(ADMIN_SESSION_KEY) === '1');
  const [hasSupabaseSession, setHasSupabaseSession] = useState(false);
  const [isSignUpMode, setIsSignUpMode] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authInfo, setAuthInfo] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Data state
  const [potholes, setPotholes] = useState([]);
  const [accidents, setAccidents] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('studio'); // studio | inventory | accidents | analytics

  // Map & Form state
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [pinDropMode, setPinDropMode] = useState(true);
  const [adminMapTheme, setAdminMapTheme] = useState('light');
  const [draftPin, setDraftPin] = useState({ lat: DEFAULT_COORDS.lat, lng: DEFAULT_COORDS.lng });
  const [flyToTarget, setFlyToTarget] = useState(null);
  const [selectedPotholeId, setSelectedPotholeId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Table Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSeverity, setFilterSeverity] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  const [toasts, setToasts] = useState([]);
  const rootRef = useRef(null);

  const pushToast = useCallback((toast) => {
    const id = `at-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, ...toast }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Check existing Supabase session if configured
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      if (data?.session) {
        setHasSupabaseSession(true);
        setAuthorized(true);
      }
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setHasSupabaseSession(Boolean(session));
      if (session) setAuthorized(true);
    });
    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ph, acc, cfg] = await Promise.all([
        fetchPotholes(),
        fetchAccidents(),
        getSystemSettings(),
      ]);
      setPotholes(ph);
      setAccidents(acc);
      setSettings(cfg);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Failed to load data',
        message: err?.message || 'Check your Supabase connection or RLS policies.',
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    if (!authorized) return;
    refreshAll();
    const unsubPotholes = subscribeToPotholes(() => {
      fetchPotholes().then(setPotholes).catch(() => {});
    });
    const unsubAccidents = subscribeToAccidents(() => {
      fetchAccidents().then(setAccidents).catch(() => {});
    });
    return () => {
      unsubPotholes();
      unsubAccidents();
    };
  }, [authorized, refreshAll]);

  // Antigravity staggered card animation
  useEffect(() => {
    if (!authorized || !rootRef.current) return;
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      gsap.from('.ag-kpi', {
        y: 18,
        opacity: 0,
        duration: 0.48,
        stagger: 0.1,
        ease: 'power3.out',
      });
    }, rootRef);
    return () => ctx.revert();
  }, [authorized]);

  const handleUnlock = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthInfo('');
    setAuthLoading(true);

    try {
      if (isSupabaseConfigured && supabase && authEmail.trim()) {
        if (isSignUpMode) {
          const { data, error } = await supabase.auth.signUp({
            email: authEmail.trim(),
            password: authPassword,
          });
          if (error) throw error;
          if (data?.session) {
            sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
            setHasSupabaseSession(true);
            setAuthorized(true);
          } else {
            setAuthInfo(
              'Account created! Check your email to confirm (or confirm the user in Supabase Dashboard → Authentication → Users) and then sign in.'
            );
            setIsSignUpMode(false);
          }
        } else {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: authEmail.trim(),
            password: authPassword,
          });
          if (error) throw error;
          sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
          setHasSupabaseSession(Boolean(data?.session));
          setAuthorized(true);
        }
      } else {
        if (passcode.trim() !== FALLBACK_PASSCODE) {
          setAuthError('Invalid admin access passcode.');
          return;
        }
        sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
        setAuthorized(true);
      }
    } catch (err) {
      setAuthError(err?.message || 'Authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setHasSupabaseSession(false);
    setAuthorized(false);
  };

  const handleMapClick = useCallback((lat, lng) => {
    setDraftPin({ lat, lng });
    setForm((prev) => ({ ...prev, latitude: lat, longitude: lng }));
  }, []);

  const handleSeverityChange = (severity) => {
    const suggested = SEVERITY_META[severity]?.defaultSpeed || 25;
    setForm((prev) => ({
      ...prev,
      severity,
      recommended_speed_kmh: suggested,
    }));
  };

  const handleSubmitPothole = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      pushToast({ type: 'warning', title: 'Missing title', message: 'Enter a pothole title or landmark.' });
      document.getElementById('ph-title')?.focus();
      return;
    }

    setSubmitting(true);
    try {
      if (editingId) {
        await updatePothole(editingId, {
          ...form,
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
          recommended_speed_kmh: Number(form.recommended_speed_kmh),
          warning_radius_m: Number(form.warning_radius_m),
          depth_cm: Number(form.depth_cm),
          diameter_cm: Number(form.diameter_cm),
        });
        pushToast({ type: 'success', title: 'Pothole Updated', message: form.title });
        setEditingId(null);
      } else {
        const created = await createPothole(form);
        pushToast({
          type: 'success',
          title: 'Pothole Added to Map',
          message: `${created.title} is now live for drivers.`,
        });
        setFlyToTarget({ lat: created.latitude, lng: created.longitude, zoom: 16, ts: Date.now() });
      }
      setForm({
        ...EMPTY_FORM,
        latitude: draftPin.lat,
        longitude: draftPin.lng,
      });
      await refreshAll();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Save Failed',
        message: err?.message || 'Could not save pothole.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const startEditPothole = (ph) => {
    setActiveTab('studio');
    setEditingId(ph.id);
    setSelectedPotholeId(ph.id);
    setForm({
      title: ph.title,
      road_name: ph.road_name,
      latitude: ph.latitude,
      longitude: ph.longitude,
      severity: ph.severity,
      status: ph.status,
      recommended_speed_kmh: ph.recommended_speed_kmh,
      warning_radius_m: ph.warning_radius_m,
      depth_cm: ph.depth_cm,
      diameter_cm: ph.diameter_cm,
      lane_info: ph.lane_info,
      description: ph.description || '',
    });
    setDraftPin({ lat: ph.latitude, lng: ph.longitude });
    setFlyToTarget({ lat: ph.latitude, lng: ph.longitude, zoom: 17, ts: Date.now() });
  };

  const handleConfirmDelete = async (ph) => {
    try {
      await deletePothole(ph.id);
      setDeleteTarget(null);
      if (editingId === ph.id) {
        setEditingId(null);
        setForm(EMPTY_FORM);
      }
      pushToast({ type: 'info', title: 'Pothole Deleted', message: ph.title });
      await refreshAll();
    } catch (err) {
      pushToast({ type: 'error', title: 'Delete Failed', message: err?.message });
    }
  };

  const handleQuickStatusChange = async (id, nextStatus) => {
    try {
      await updatePothole(id, { status: nextStatus });
      pushToast({
        type: 'success',
        title: 'Status Updated',
        message: `Marked as ${STATUS_META[nextStatus]?.label || nextStatus}.`,
      });
      await refreshAll();
    } catch (err) {
      pushToast({ type: 'error', title: 'Update Failed', message: err?.message });
    }
  };

  const handleCenterMyGps = () => {
    if (!('geolocation' in navigator)) {
      pushToast({ type: 'warning', title: 'GPS Unavailable', message: 'Browser geolocation not supported.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setDraftPin({ lat, lng });
        setForm((prev) => ({ ...prev, latitude: lat, longitude: lng }));
        setFlyToTarget({ lat, lng, zoom: 16, ts: Date.now() });
        pushToast({ type: 'success', title: 'Map Centered', message: `${lat}, ${lng}` });
      },
      (err) => {
        pushToast({ type: 'error', title: 'GPS Error', message: err.message });
      },
      { enableHighAccuracy: true }
    );
  };

  const handleSeedHere = async () => {
    try {
      await seedPotholesAroundLocation(draftPin.lat, draftPin.lng);
      await refreshAll();
      pushToast({
        type: 'success',
        title: 'Demo Hazards Seeded',
        message: 'Added 5 realistic potholes around the current pin.',
      });
    } catch (err) {
      pushToast({ type: 'error', title: 'Seed Failed', message: err?.message });
    }
  };

  const handleExport = (format) => {
    let content = '';
    let mime = 'application/json';
    let filename = `roadpulse-potholes-${new Date().toISOString().slice(0, 10)}.json`;

    if (format === 'json') {
      content = JSON.stringify(potholes, null, 2);
    } else {
      const headers = [
        'id',
        'title',
        'road_name',
        'latitude',
        'longitude',
        'severity',
        'status',
        'recommended_speed_kmh',
        'depth_cm',
        'diameter_cm',
        'lane_info',
        'warning_radius_m',
        'created_at',
      ];
      const rows = potholes.map((p) =>
        headers.map((h) => `"${String(p[h] ?? '').replace(/"/g, '""')}"`).join(',')
      );
      content = [headers.join(','), ...rows].join('\n');
      mime = 'text/csv;charset=utf-8;';
      filename = filename.replace('.json', '.csv');
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ type: 'success', title: 'Export Ready', message: `Downloaded ${filename}` });
  };

  const handleAccidentStatus = async (id, status, notes) => {
    try {
      await updateAccidentStatus(id, { status, ...(notes !== undefined ? { dispatch_notes: notes } : {}) });
      await refreshAll();
      pushToast({ type: 'success', title: 'Incident Updated', message: `Status set to ${status}` });
    } catch (err) {
      pushToast({ type: 'error', title: 'Update Failed', message: err?.message });
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      const saved = await saveSystemSettings(settings);
      setSettings(saved);
      pushToast({ type: 'success', title: 'Settings Saved', message: 'Driver alert thresholds updated.' });
    } catch (err) {
      pushToast({ type: 'error', title: 'Save Failed', message: err?.message });
    }
  };

  // Derived KPI metrics & filtered table rows
  const stats = useMemo(() => {
    const total = potholes.length;
    const active = potholes.filter((p) => p.status !== 'resolved').length;
    const critical = potholes.filter(
      (p) => p.status !== 'resolved' && (p.severity === 'critical' || p.severity === 'severe')
    ).length;
    const resolved = potholes.filter((p) => p.status === 'resolved').length;
    const activeSos = accidents.filter((a) => a.status === 'active_sos' || a.status === 'acknowledged').length;
    return {
      total,
      active,
      critical,
      resolved,
      repairRate: total > 0 ? Math.round((resolved / total) * 100) : 0,
      activeSos,
    };
  }, [potholes, accidents]);

  const filteredPotholes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return potholes
      .filter((p) => {
        if (filterSeverity !== 'all' && p.severity !== filterSeverity) return false;
        if (filterStatus !== 'all' && p.status !== filterStatus) return false;
        if (
          q &&
          !`${p.title} ${p.road_name} ${p.description} ${p.lane_info}`.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'severity') {
          return (SEVERITY_META[b.severity]?.rank || 0) - (SEVERITY_META[a.severity]?.rank || 0);
        }
        if (sortBy === 'speed') {
          return (a.recommended_speed_kmh || 0) - (b.recommended_speed_kmh || 0);
        }
        return new Date(b.created_at) - new Date(a.created_at);
      });
  }, [potholes, searchQuery, filterSeverity, filterStatus, sortBy]);

  // ---------------- RENDER AUTH GATE ----------------
  if (!authorized) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-slate-950 p-4 text-slate-100">
        <div className="glass-panel-strong w-full max-w-md rounded-3xl border border-slate-700/60 bg-slate-900/90 p-7 text-slate-100 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/30">
              <Lock className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold">RoadKavachIndia Gov Ops Console</h1>
              <p className="text-xs text-slate-400">Private link-only administration portal</p>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="mt-6 space-y-4">
            {isSupabaseConfigured ? (
              <>
                <div>
                  <label htmlFor="adm-email" className="mb-1 block text-sm font-semibold text-slate-200">
                    Admin Email (Supabase Auth)
                  </label>
                  <input
                    id="adm-email"
                    type="email"
                    autoComplete="username"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="admin@yourdomain.com"
                    className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-base text-white"
                  />
                </div>
                <div>
                  <label htmlFor="adm-pwd" className="mb-1 block text-sm font-semibold text-slate-200">
                    Password
                  </label>
                  <input
                    id="adm-pwd"
                    type="password"
                    autoComplete="current-password"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-base text-white"
                  />
                </div>
                <div className="relative py-1 text-center text-xs text-slate-500">
                  <span>or enter fallback access key</span>
                </div>
              </>
            ) : null}

            {(!isSupabaseConfigured || !authEmail.trim()) && (
              <div>
                <label htmlFor="adm-code" className="mb-1 block text-sm font-semibold text-slate-200">
                  Admin Access Passcode
                </label>
                <input
                  id="adm-code"
                  type="password"
                  autoComplete="current-password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter admin passcode"
                  className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-base text-white"
                />
                {!isSupabaseConfigured && (
                  <p className="mt-1.5 text-xs text-slate-400">
                    Sandbox default passcode: <code className="text-sky-400">{FALLBACK_PASSCODE}</code>
                  </p>
                )}
              </div>
            )}

            {authError && (
              <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                {authError}
              </p>
            )}

            {authInfo && (
              <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                {authInfo}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-blue-500 disabled:opacity-60"
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
              {authLoading
                ? 'Verifying...'
                : isSignUpMode
                ? 'Create Admin Account'
                : 'Unlock Command Center'}
            </button>

            {isSupabaseConfigured && (
              <button
                type="button"
                onClick={() => {
                  setIsSignUpMode((v) => !v);
                  setAuthError('');
                  setAuthInfo('');
                }}
                className="w-full cursor-pointer pt-1 text-center text-xs font-medium text-sky-400 hover:underline"
              >
                {isSignUpMode
                  ? 'Already have an admin account? Sign in'
                  : 'First time? Create Supabase Admin account'}
              </button>
            )}
          </form>
        </div>
      </div>
    );
  }

  // ---------------- RENDER COMMAND CENTER ----------------
  return (
    <div ref={rootRef} className="min-h-[100dvh] bg-slate-100 text-slate-900">
      {/* Top Floating Admin Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
              <Shield className="h-5 w-5 text-sky-400" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold leading-tight text-slate-900">
                  RoadKavachIndia Command Center
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    isSupabaseConfigured
                      ? 'bg-emerald-500/15 text-emerald-700'
                      : 'bg-amber-500/15 text-amber-800'
                  }`}
                >
                  <Database className="h-3 w-3" aria-hidden="true" />
                  {isSupabaseConfigured ? 'Supabase Live' : 'Local Sandbox Mode'}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Manage hazard markers, speed advisories, and live accident SOS dispatches
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refreshAll}
              className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Sync</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {isSupabaseConfigured && !hasSupabaseSession && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/60 bg-amber-50 px-4 py-3 text-xs text-amber-950"
          >
            <span>
              <strong>Supabase Auth required for writes:</strong> You unlocked with the local passcode, so
              Row-Level Security will block adding/editing potholes until you sign in with a Supabase Auth
              admin account.
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-9 shrink-0 cursor-pointer rounded-xl bg-amber-900 px-3 py-1.5 font-semibold text-white hover:bg-amber-800"
            >
              Sign in with Supabase
            </button>
          </div>
        )}

        {/* Antigravity KPI Cards */}
        <section aria-label="Operational metrics" className="antigravity-perspective grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="ag-kpi antigravity-card glass-panel-strong rounded-2xl p-4 hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Active Hazards
              </span>
              <MapPin className="h-5 w-5 text-blue-600" aria-hidden="true" />
            </div>
            <p className="font-mono mt-2 text-3xl font-bold text-slate-900">{stats.active}</p>
            <p className="mt-1 text-xs text-slate-600">{stats.total} total markers recorded</p>
          </div>

          <div className="ag-kpi antigravity-card glass-panel-strong rounded-2xl p-4 hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Severe / Critical
              </span>
              <AlertTriangle className="h-5 w-5 text-orange-600" aria-hidden="true" />
            </div>
            <p className="font-mono mt-2 text-3xl font-bold text-orange-600">{stats.critical}</p>
            <p className="mt-1 text-xs text-slate-600">Priority slow-down enforcement zones</p>
          </div>

          <div className="ag-kpi antigravity-card glass-panel-strong rounded-2xl p-4 hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Active SOS Alerts
              </span>
              <AlertOctagon className="h-5 w-5 text-red-600" aria-hidden="true" />
            </div>
            <p className="font-mono mt-2 text-3xl font-bold text-red-600">{stats.activeSos}</p>
            <p className="mt-1 text-xs text-slate-600">{accidents.length} total incidents logged</p>
          </div>

          <div className="ag-kpi antigravity-card glass-panel-strong rounded-2xl p-4 hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Repair Completion
              </span>
              <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="font-mono mt-2 text-3xl font-bold text-emerald-600">{stats.repairRate}%</p>
            <p className="mt-1 text-xs text-slate-600">{stats.resolved} potholes marked resolved</p>
          </div>
        </section>

        {/* Section Tabs */}
        <nav aria-label="Admin sections" className="flex flex-wrap gap-2">
          {[
            { id: 'studio', label: 'Map & Add Pothole', icon: MapIcon },
            { id: 'inventory', label: `Pothole Inventory (${potholes.length})`, icon: Table2 },
            { id: 'accidents', label: `Accident & SOS Monitor (${accidents.length})`, icon: AlertOctagon },
            { id: 'analytics', label: 'Analytics & Settings', icon: BarChart3 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* TAB 1: MAP & POTHOLE STUDIO */}
        {activeTab === 'studio' && (
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Interactive Map Pin Dropper */}
            <div className="glass-panel-strong overflow-hidden rounded-3xl lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Crosshair className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  <span>
                    {pinDropMode
                      ? 'Click anywhere on the map to place pothole pin (or drag blue pin)'
                      : 'Map pan mode'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-xl border border-slate-300 bg-slate-100 p-0.5">
                    {[
                      { id: 'light', label: 'Map' },
                      { id: 'satellite', label: 'Satellite' },
                      { id: 'dark', label: 'Night' },
                    ].map((layer) => (
                      <button
                        key={layer.id}
                        type="button"
                        onClick={() => setAdminMapTheme(layer.id)}
                        aria-pressed={adminMapTheme === layer.id}
                        className={`min-h-9 cursor-pointer rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                          adminMapTheme === layer.id
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {layer.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPinDropMode((v) => !v)}
                    aria-pressed={pinDropMode}
                    className={`min-h-10 cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold ${
                      pinDropMode
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {pinDropMode ? 'Pin Drop: ON' : 'Pin Drop: OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCenterMyGps}
                    className="flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <LocateFixed className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                    My GPS
                  </button>
                  <button
                    type="button"
                    onClick={handleSeedHere}
                    className="flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border border-amber-400/50 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    Seed 5 Here
                  </button>
                </div>
              </div>

              <div className="h-[460px] w-full lg:h-[580px]">
                <LeafletMap
                  center={[draftPin.lat, draftPin.lng]}
                  zoom={15}
                  mapTheme={adminMapTheme}
                  potholes={potholes}
                  accidentMarkers={accidents}
                  selectedPotholeId={selectedPotholeId}
                  onSelectPothole={(ph) => {
                    setSelectedPotholeId(ph.id);
                    startEditPothole(ph);
                  }}
                  interactiveAddMode={pinDropMode}
                  draftPin={draftPin}
                  onMapClick={handleMapClick}
                  onDraftDragEnd={handleMapClick}
                  flyToTarget={flyToTarget}
                />
              </div>
            </div>

            {/* Add / Edit Pothole Form */}
            <div className="glass-panel-strong rounded-3xl p-5 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="text-base font-bold text-slate-900">
                  {editingId ? 'Edit Pothole Marker' : 'Add New Pothole to Map'}
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setSelectedPotholeId(null);
                      setForm({ ...EMPTY_FORM, latitude: draftPin.lat, longitude: draftPin.lng });
                    }}
                    className="cursor-pointer text-xs font-semibold text-blue-600 hover:underline"
                  >
                    + New Pothole
                  </button>
                )}
              </div>

              <form onSubmit={handleSubmitPothole} className="mt-4 space-y-3.5">
                <div>
                  <label htmlFor="ph-title" className="mb-1 block text-xs font-semibold text-slate-700">
                    Hazard Title <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="ph-title"
                    type="text"
                    required
                    placeholder="e.g., Deep Asphalt Crater near Bridge"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="ph-road" className="mb-1 block text-xs font-semibold text-slate-700">
                    Road / Landmark Name
                  </label>
                  <input
                    id="ph-road"
                    type="text"
                    placeholder="e.g., Ashram Road Northbound"
                    value={form.road_name}
                    onChange={(e) => setForm((p) => ({ ...p, road_name: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ph-lat" className="mb-1 block text-xs font-semibold text-slate-700">
                      Latitude
                    </label>
                    <input
                      id="ph-lat"
                      type="number"
                      step="0.000001"
                      required
                      value={form.latitude}
                      onChange={(e) => {
                        const lat = Number(e.target.value);
                        setForm((p) => ({ ...p, latitude: lat }));
                        setDraftPin((d) => ({ ...d, lat }));
                      }}
                      className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="ph-lng" className="mb-1 block text-xs font-semibold text-slate-700">
                      Longitude
                    </label>
                    <input
                      id="ph-lng"
                      type="number"
                      step="0.000001"
                      required
                      value={form.longitude}
                      onChange={(e) => {
                        const lng = Number(e.target.value);
                        setForm((p) => ({ ...p, longitude: lng }));
                        setDraftPin((d) => ({ ...d, lng }));
                      }}
                      className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <fieldset>
                  <legend className="mb-1.5 text-xs font-semibold text-slate-700">Severity Level</legend>
                  <div className="grid grid-cols-4 gap-1.5">
                    {Object.entries(SEVERITY_META).map(([key, meta]) => (
                      <label
                        key={key}
                        className={`flex min-h-10 cursor-pointer items-center justify-center rounded-xl border text-xs font-bold transition-colors ${
                          form.severity === key
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="severity"
                          value={key}
                          checked={form.severity === key}
                          onChange={() => handleSeverityChange(key)}
                          className="visually-hidden"
                        />
                        {meta.label}
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ph-speed" className="mb-1 block text-xs font-semibold text-slate-700">
                      Safe Speed Limit (km/h)
                    </label>
                    <input
                      id="ph-speed"
                      type="number"
                      min={5}
                      max={80}
                      value={form.recommended_speed_kmh}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, recommended_speed_kmh: Number(e.target.value) }))
                      }
                      className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ph-radius" className="mb-1 block text-xs font-semibold text-slate-700">
                      Alert Radius (meters)
                    </label>
                    <input
                      id="ph-radius"
                      type="number"
                      min={50}
                      max={1000}
                      step={10}
                      value={form.warning_radius_m}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, warning_radius_m: Number(e.target.value) }))
                      }
                      className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label htmlFor="ph-depth" className="mb-1 block text-xs font-semibold text-slate-700">
                      Depth (cm)
                    </label>
                    <input
                      id="ph-depth"
                      type="number"
                      step="0.5"
                      min={1}
                      value={form.depth_cm}
                      onChange={(e) => setForm((p) => ({ ...p, depth_cm: Number(e.target.value) }))}
                      className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ph-diam" className="mb-1 block text-xs font-semibold text-slate-700">
                      Width (cm)
                    </label>
                    <input
                      id="ph-diam"
                      type="number"
                      step="1"
                      min={5}
                      value={form.diameter_cm}
                      onChange={(e) => setForm((p) => ({ ...p, diameter_cm: Number(e.target.value) }))}
                      className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ph-status" className="mb-1 block text-xs font-semibold text-slate-700">
                      Status
                    </label>
                    <select
                      id="ph-status"
                      value={form.status}
                      onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
                    >
                      {Object.entries(STATUS_META).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="ph-lane" className="mb-1 block text-xs font-semibold text-slate-700">
                    Lane / Direction
                  </label>
                  <select
                    id="ph-lane"
                    value={form.lane_info}
                    onChange={(e) => setForm((p) => ({ ...p, lane_info: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Left Lane">Left Lane</option>
                    <option value="Center Lane">Center Lane</option>
                    <option value="Right Lane">Right Lane</option>
                    <option value="All Lanes">All Lanes</option>
                    <option value="Shoulder">Shoulder</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="ph-desc" className="mb-1 block text-xs font-semibold text-slate-700">
                    Notes / Repair Context
                  </label>
                  <textarea
                    id="ph-desc"
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Additional hazard context for drivers or road crews..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-md shadow-blue-600/25 transition-colors hover:bg-blue-700 disabled:opacity-60"
                >
                  {editingId ? <Edit3 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {submitting
                    ? 'Publishing...'
                    : editingId
                    ? 'Save Pothole Changes'
                    : 'Publish Pothole to Driver Map'}
                </button>
              </form>
            </div>
          </section>
        )}

        {/* TAB 2: POTHOLE INVENTORY TABLE */}
        {activeTab === 'inventory' && (
          <section className="glass-panel-strong rounded-3xl p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <search className="flex flex-1 flex-wrap items-center gap-2.5">
                <div className="relative min-w-[220px] flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <label htmlFor="inv-search" className="visually-hidden">
                    Search potholes
                  </label>
                  <input
                    id="inv-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by title, road, lane, or notes..."
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-3 pl-10 text-sm"
                  />
                </div>

                <select
                  aria-label="Filter by severity"
                  value={filterSeverity}
                  onChange={(e) => setFilterSeverity(e.target.value)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  <option value="all">All Severities</option>
                  <option value="critical">Critical</option>
                  <option value="severe">Severe</option>
                  <option value="moderate">Moderate</option>
                  <option value="low">Low</option>
                </select>

                <select
                  aria-label="Filter by status"
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  <option value="all">All Statuses</option>
                  {Object.entries(STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sort potholes"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  <option value="newest">Sort: Newest</option>
                  <option value="severity">Sort: Highest Severity</option>
                  <option value="speed">Sort: Lowest Speed Limit</option>
                </select>
              </search>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby="inv-table-caption"
              className="table-wrapper rounded-2xl border border-slate-200 bg-white"
            >
              <table className="rp-table text-left text-sm">
                <caption id="inv-table-caption" className="visually-hidden">
                  Managed pothole hazards inventory
                </caption>
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="border-b border-slate-200 px-4 py-3">Hazard &amp; Road</th>
                    <th className="border-b border-slate-200 px-4 py-3">Severity</th>
                    <th className="border-b border-slate-200 px-4 py-3">Max Speed</th>
                    <th className="border-b border-slate-200 px-4 py-3">Dimensions</th>
                    <th className="border-b border-slate-200 px-4 py-3">Status</th>
                    <th className="border-b border-slate-200 px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPotholes.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                        No potholes match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredPotholes.map((ph) => {
                      const sev = SEVERITY_META[ph.severity] || SEVERITY_META.moderate;
                      return (
                        <tr key={ph.id} className="transition-colors hover:bg-slate-50/80">
                          <th scope="row" className="px-4 py-3 font-medium text-slate-900">
                            <p className="font-bold">{ph.title}</p>
                            <p className="text-xs font-normal text-slate-600">
                              {ph.road_name} · {ph.lane_info}
                            </p>
                            <p className="font-mono mt-0.5 text-[11px] text-slate-400">
                              {Number(ph.latitude).toFixed(5)}, {Number(ph.longitude).toFixed(5)}
                            </p>
                          </th>
                          <td data-label="Severity" className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${sev.bgClass}`}
                            >
                              {sev.label}
                            </span>
                          </td>
                          <td data-label="Max Speed" className="font-mono px-4 py-3 text-xs font-bold text-slate-800">
                            {ph.recommended_speed_kmh} km/h
                            <span className="block font-sans text-[11px] font-normal text-slate-500">
                              {ph.warning_radius_m}m cone
                            </span>
                          </td>
                          <td data-label="Dimensions" className="font-mono px-4 py-3 text-xs text-slate-700">
                            {ph.depth_cm}cm × {ph.diameter_cm}cm
                          </td>
                          <td data-label="Status" className="px-4 py-3">
                            <select
                              aria-label={`Change status for ${ph.title}`}
                              value={ph.status}
                              onChange={(e) => handleQuickStatusChange(ph.id, e.target.value)}
                              className="min-h-10 cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
                            >
                              {Object.entries(STATUS_META).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td data-label="Actions" className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEditPothole(ph)}
                                aria-label={`Edit ${ph.title}`}
                                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                              >
                                <Edit3 className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(ph)}
                                aria-label={`Delete ${ph.title}`}
                                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 3: ACCIDENT & SOS MONITOR */}
        {activeTab === 'accidents' && (
          <section className="glass-panel-strong rounded-3xl p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Live Accident Detection &amp; Emergency SOS Feed
                </h2>
                <p className="text-xs text-slate-600">
                  Every accelerometer impact or manual SOS triggered by drivers appears here in real time.
                </p>
              </div>
            </div>

            {accidents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                <AlertOctagon className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-slate-700">No accident alerts logged yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  When a driver experiences an impact spike or triggers SOS on the main map, it will appear here
                  with GPS coordinates and emergency contact details.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {accidents.map((acc) => (
                  <article
                    key={acc.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            ACCIDENT_STATUS_BADGE[acc.status] || ACCIDENT_STATUS_BADGE.active_sos
                          }`}
                        >
                          {acc.status.replace('_', ' ')}
                        </span>
                        <span className="text-sm font-bold text-slate-900">{acc.driver_name}</span>
                        <span className="font-mono text-xs text-slate-500">
                          {new Date(acc.triggered_at).toLocaleString()}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700">
                        Impact: <strong className="text-red-600">{acc.impact_g_force}G</strong> · Pre-impact
                        speed: <strong>{acc.speed_before_kmh} km/h</strong> · Source:{' '}
                        <span className="uppercase">{acc.detection_source}</span>
                      </p>

                      <p className="text-xs text-slate-600">
                        Emergency Contact: <strong>{acc.emergency_contact_name}</strong> (
                        <a
                          href={`tel:${String(acc.emergency_contact_phone).replace(/[^\d+]/g, '')}`}
                          className="font-mono font-semibold text-blue-600 hover:underline"
                        >
                          {acc.emergency_contact_phone}
                        </a>
                        ) · Coords:{' '}
                        <span className="font-mono">
                          {Number(acc.latitude).toFixed(5)}, {Number(acc.longitude).toFixed(5)}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('studio');
                          setFlyToTarget({ lat: acc.latitude, lng: acc.longitude, zoom: 17, ts: Date.now() });
                        }}
                        className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <MapPin className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                        Locate
                      </button>

                      <a
                        href={`tel:${String(acc.emergency_contact_phone).replace(/[^\d+]/g, '')}`}
                        className="flex min-h-10 items-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700"
                      >
                        <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                        Call ICE
                      </a>

                      <select
                        aria-label={`Update incident status for ${acc.driver_name}`}
                        value={acc.status}
                        onChange={(e) => handleAccidentStatus(acc.id, e.target.value)}
                        className="min-h-10 cursor-pointer rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold"
                      >
                        <option value="active_sos">Active SOS</option>
                        <option value="acknowledged">Acknowledged</option>
                        <option value="dispatched">Responder Dispatched</option>
                        <option value="resolved">Resolved</option>
                        <option value="false_alarm">False Alarm</option>
                      </select>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 4: ANALYTICS & GLOBAL SETTINGS */}
        {activeTab === 'analytics' && (
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Severity & Repair Breakdown */}
            <div className="glass-panel-strong space-y-5 rounded-3xl p-5">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                <BarChart3 className="h-5 w-5 text-blue-600" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">Hazard Distribution Analytics</h2>
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">By Severity</h3>
                {Object.entries(SEVERITY_META).map(([key, meta]) => {
                  const count = potholes.filter((p) => p.severity === key).length;
                  const pct = potholes.length > 0 ? Math.round((count / potholes.length) * 100) : 0;
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold">
                        <span>{meta.label}</span>
                        <span className="font-mono">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: meta.badgeHex }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3 border-t border-slate-200 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  By Maintenance Status
                </h3>
                {Object.entries(STATUS_META).map(([key, meta]) => {
                  const count = potholes.filter((p) => p.status === key).length;
                  const pct = potholes.length > 0 ? Math.round((count / potholes.length) * 100) : 0;
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold">
                        <span>{meta.label}</span>
                        <span className="font-mono">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: meta.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Global Driver Alert Thresholds & Supabase Diagnostics */}
            <div className="glass-panel-strong space-y-5 rounded-3xl p-5">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                <Settings className="h-5 w-5 text-blue-600" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">
                  Driver Alert Thresholds &amp; Backend Status
                </h2>
              </div>

              <form onSubmit={handleSaveSettings} className="space-y-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cfg-warn" className="mb-1 block text-xs font-semibold text-slate-700">
                      Default Warning Radius (m)
                    </label>
                    <input
                      id="cfg-warn"
                      type="number"
                      min={100}
                      max={1000}
                      value={settings.default_warning_radius_m}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, default_warning_radius_m: Number(e.target.value) }))
                      }
                      className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-crit" className="mb-1 block text-xs font-semibold text-slate-700">
                      Critical Close Alert (m)
                    </label>
                    <input
                      id="cfg-crit"
                      type="number"
                      min={30}
                      max={300}
                      value={settings.critical_alert_radius_m}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, critical_alert_radius_m: Number(e.target.value) }))
                      }
                      className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cfg-spd" className="mb-1 block text-xs font-semibold text-slate-700">
                      Default Speed Advisory (km/h)
                    </label>
                    <input
                      id="cfg-spd"
                      type="number"
                      min={10}
                      max={60}
                      value={settings.default_speed_limit_kmh}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, default_speed_limit_kmh: Number(e.target.value) }))
                      }
                      className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-g" className="mb-1 block text-xs font-semibold text-slate-700">
                      Global Crash Threshold (G)
                    </label>
                    <input
                      id="cfg-g"
                      type="number"
                      step="0.1"
                      min={2.0}
                      max={6.0}
                      value={settings.accident_g_threshold}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, accident_g_threshold: Number(e.target.value) }))
                      }
                      className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <input
                    id="cfg-voice"
                    type="checkbox"
                    checked={Boolean(settings.enable_voice_alerts)}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, enable_voice_alerts: e.target.checked }))
                    }
                    className="h-5 w-5 cursor-pointer accent-blue-600"
                  />
                  <label htmlFor="cfg-voice" className="cursor-pointer text-sm font-medium text-slate-800">
                    Enable spoken &quot;Reduce Speed&quot; voice advisories by default
                  </label>
                </div>

                <button
                  type="submit"
                  className="min-h-11 cursor-pointer rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700"
                >
                  Save Global Settings
                </button>
              </form>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
                <p className="font-bold text-slate-900">
                  Backend Mode:{' '}
                  {isSupabaseConfigured ? 'Connected to Supabase' : 'Local Sandbox (Pre-Supabase)'}
                </p>
                <p className="mt-1">
                  {isSupabaseConfigured
                    ? 'Potholes and accident SOS events are syncing live with your Supabase PostgreSQL & Realtime channels.'
                    : 'Currently persisting changes in browser storage so you can test everything immediately. When ready, run supabase/schema.sql in Supabase and add VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY to .env / Vercel.'}
                </p>
              </div>
            </div>
          </section>
        )}
      </main>

      <AdminDeleteDialog
        pothole={deleteTarget}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
