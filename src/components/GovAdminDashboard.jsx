import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Crosshair,
  Download,
  Edit3,
  FileWarning,
  LocateFixed,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import LeafletMap from './LeafletMap';
import PlaceSearchBox from './PlaceSearchBox';
import TiltCard from './TiltCard';
import AdminDeleteDialog from './AdminDeleteDialog';
import UserRolesPanel from './UserRolesPanel';
import { requestCurrentGps } from '../lib/gps';
import { SEVERITY_META, STATUS_META } from '../lib/geo';
import {
  createPothole,
  DEFAULT_COORDS,
  DEFAULT_SETTINGS,
  deletePothole,
  fetchAccidents,
  fetchAllUsers,
  fetchPotholes,
  getSystemSettings,
  saveSystemSettings,
  seedPotholesAroundLocation,
  subscribeToAccidents,
  subscribeToPotholes,
  subscribeToUserProfiles,
  updateAccidentStatus,
  updatePothole,
} from '../services/dataService';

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

function sanitizePotholeToForm(ph) {
  return {
    title: ph.title || '',
    road_name: ph.road_name || '',
    latitude: Number(ph.latitude) || DEFAULT_COORDS.lat,
    longitude: Number(ph.longitude) || DEFAULT_COORDS.lng,
    severity: ph.severity || 'moderate',
    status: ph.status || 'active',
    recommended_speed_kmh: Number(ph.recommended_speed_kmh) || 25,
    warning_radius_m: Number(ph.warning_radius_m) || 250,
    depth_cm: Number(ph.depth_cm) || 6.5,
    diameter_cm: Number(ph.diameter_cm) || 45,
    lane_info: ph.lane_info || 'Center Lane',
    description: ph.description || '',
  };
}

export default function GovAdminDashboard({ activeSection = 'overview', onChangeSection, pushToast }) {
  const [potholes, setPotholes] = useState([]);
  const [accidents, setAccidents] = useState([]);
  const [users, setUsers] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [pinDropMode, setPinDropMode] = useState(true);
  const [adminMapTheme, setAdminMapTheme] = useState('light');
  const [draftPin, setDraftPin] = useState({ lat: DEFAULT_COORDS.lat, lng: DEFAULT_COORDS.lng });
  const [flyToTarget, setFlyToTarget] = useState(null);
  const [selectedPotholeId, setSelectedPotholeId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterSeverity, setFilterSeverity] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterSource, setFilterSource] = useState('all');
  const dashRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !dashRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.from('.gov-kpi-card', {
        y: 18,
        opacity: 0,
        duration: 0.45,
        stagger: 0.1,
        ease: 'power3.out',
      });
    }, dashRef);
    return () => ctx.revert();
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ph, acc, usr, cfg] = await Promise.all([
        fetchPotholes(),
        fetchAccidents(),
        fetchAllUsers(),
        getSystemSettings(),
      ]);
      setPotholes(ph);
      setAccidents(acc);
      setUsers(usr);
      setSettings(cfg);
    } catch (err) {
      pushToast({ type: 'error', title: 'Sync Error', message: err?.message });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    refreshAll();
    const unsubPh = subscribeToPotholes(() => fetchPotholes().then(setPotholes).catch(() => {}));
    const unsubAcc = subscribeToAccidents(() => fetchAccidents().then(setAccidents).catch(() => {}));
    const unsubUsr = subscribeToUserProfiles(() => fetchAllUsers().then(setUsers).catch(() => {}));
    return () => {
      unsubPh();
      unsubAcc();
      unsubUsr();
    };
  }, [refreshAll]);

  const stats = useMemo(() => {
    const totalIssuesRaised = potholes.length;
    const totalComplaints = potholes.filter((p) => p.source_type === 'driver_complaint').length;
    const issuesResolved = potholes.filter((p) => p.status === 'resolved').length;
    const pendingIssues = potholes.filter((p) => p.status !== 'resolved').length;
    const criticalPending = potholes.filter(
      (p) => p.status !== 'resolved' && (p.severity === 'critical' || p.severity === 'severe')
    ).length;
    const repairScheduled = potholes.filter((p) => p.status === 'repair_scheduled').length;
    const resolutionRate = totalIssuesRaised > 0 ? Math.round((issuesResolved / totalIssuesRaised) * 100) : 0;
    return {
      totalComplaints,
      totalIssuesRaised,
      issuesResolved,
      pendingIssues,
      criticalPending,
      repairScheduled,
      resolutionRate,
    };
  }, [potholes]);

  const filteredPotholes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return potholes.filter((p) => {
      if (filterSeverity !== 'all' && p.severity !== filterSeverity) return false;
      if (filterStatus !== 'all' && p.status !== filterStatus) return false;
      if (filterSource !== 'all' && (p.source_type || 'admin_entry') !== filterSource) return false;
      if (q && !`${p.title} ${p.road_name} ${p.description} ${p.reporter_name || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [potholes, searchQuery, filterSeverity, filterStatus, filterSource]);

  const handleMapClick = useCallback((lat, lng) => {
    setDraftPin({ lat, lng });
    setForm((prev) => ({ ...prev, latitude: lat, longitude: lng }));
  }, []);

  const handleSubmitPothole = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      pushToast({ type: 'warning', title: 'Missing Title', message: 'Enter a pothole title.' });
      return;
    }
    setSubmitting(true);
    try {
      if (editingId) {
        await updatePothole(editingId, {
          ...form,
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
        });
        setEditingId(null);
        pushToast({ type: 'success', title: 'Issue Updated', message: form.title });
      } else {
        const created = await createPothole({ ...form, source_type: 'admin_entry', reported_by: 'admin' });
        pushToast({ type: 'success', title: 'Pothole Added to Map', message: created.title });
      }
      setForm({ ...EMPTY_FORM, latitude: draftPin.lat, longitude: draftPin.lng });
      await refreshAll();
    } catch (err) {
      pushToast({ type: 'error', title: 'Save Failed', message: err?.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickStatus = async (id, status) => {
    try {
      await updatePothole(id, { status });
      await refreshAll();
      pushToast({ type: 'success', title: 'Complaint Status Updated', message: STATUS_META[status]?.label });
    } catch (err) {
      pushToast({ type: 'error', title: 'Status Update Failed', message: err?.message });
    }
  };

  const handleAdminGps = async () => {
    try {
      const gps = await requestCurrentGps();
      setDraftPin({ lat: gps.lat, lng: gps.lng });
      setForm((prev) => ({ ...prev, latitude: gps.lat, longitude: gps.lng }));
      setFlyToTarget({ lat: gps.lat, lng: gps.lng, zoom: 16, ts: Date.now() });
      pushToast({ type: 'success', title: 'GPS Centered', message: `${gps.lat}, ${gps.lng}` });
    } catch (err) {
      pushToast({ type: 'warning', title: 'GPS Unavailable', message: err?.message });
    }
  };

  const handleDeleteConfirm = async (ph) => {
    setDeleteTarget(null);
    try {
      await deletePothole(ph.id);
      pushToast({ type: 'info', title: 'Marker Deleted', message: ph.title });
      await refreshAll();
    } catch (err) {
      pushToast({ type: 'error', title: 'Delete Failed', message: err?.message });
    }
  };

  const handleExportCsv = () => {
    const headers = ['id', 'title', 'road_name', 'source_type', 'severity', 'status', 'latitude', 'longitude', 'recommended_speed_kmh'];
    const rows = potholes.map((p) => headers.map((h) => `"${String(p[h] ?? '').replace(/"/g, '""')}"`).join(','));
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `roadkavach-complaints-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main ref={dashRef} className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-text-primary">
          Government Road Authority Dashboard
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeSection?.('users')}
            className={`flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              activeSection === 'users'
                ? 'border-accent-solid bg-accent-subtle text-accent-text'
                : 'border-border-default bg-bg-surface text-text-primary hover:bg-bg-sunken'
            }`}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            User Roles ({users.length})
          </button>
          <button
            type="button"
            onClick={refreshAll}
            className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-default bg-bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-bg-sunken"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Sync
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-default bg-bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-bg-sunken"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Complaint Statistics KPIs */}
      <section aria-label="Government complaint statistics" className="antigravity-perspective grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <TiltCard className="gov-kpi-card glass-panel-strong h-full rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Total Complaints
            </span>
            <FileWarning className="h-5 w-5 text-accent-text" aria-hidden="true" />
          </div>
          <p className="font-mono mt-2 text-3xl font-extrabold text-text-primary">{stats.totalComplaints}</p>
          <p className="mt-1 text-xs text-text-secondary">Citizen reports</p>
        </TiltCard>

        <TiltCard className="gov-kpi-card glass-panel-strong h-full rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Total Issues Raised
            </span>
            <AlertTriangle className="h-5 w-5 text-warning-text" aria-hidden="true" />
          </div>
          <p className="font-mono mt-2 text-3xl font-extrabold text-warning-text">{stats.totalIssuesRaised}</p>
          <p className="mt-1 text-xs text-text-secondary">All sources</p>
        </TiltCard>

        <TiltCard className="gov-kpi-card glass-panel-strong h-full rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Issues Resolved
            </span>
            <CheckCircle2 className="h-5 w-5 text-success-text" aria-hidden="true" />
          </div>
          <p className="font-mono mt-2 text-3xl font-extrabold text-success-text">{stats.issuesResolved}</p>
          <p className="mt-1 text-xs text-text-secondary">{stats.resolutionRate}% resolved</p>
        </TiltCard>

        <TiltCard className="gov-kpi-card glass-panel-strong h-full rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Pending Issues
            </span>
            <Clock className="h-5 w-5 text-danger-text" aria-hidden="true" />
          </div>
          <p className="font-mono mt-2 text-3xl font-extrabold text-danger-text">{stats.pendingIssues}</p>
          <p className="mt-1 text-xs text-text-secondary">
            {stats.criticalPending} high severity · {stats.repairScheduled} scheduled
          </p>
        </TiltCard>
      </section>

      {activeSection === 'overview' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="glass-panel-strong space-y-4 rounded-3xl p-5">
            <div className="flex items-center gap-2 border-b border-separator pb-3">
              <BarChart3 className="h-5 w-5 text-accent-text" aria-hidden="true" />
              <h2 className="text-base font-bold text-text-primary">Complaint Statistics by Severity</h2>
            </div>
            {Object.entries(SEVERITY_META).map(([key, meta]) => {
              const count = potholes.filter((p) => p.severity === key).length;
              const pct = potholes.length > 0 ? Math.round((count / potholes.length) * 100) : 0;
              return (
                <div key={key} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-text-primary">
                    <span>{meta.label}</span>
                    <span className="font-mono">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-bg-sunken">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: meta.badgeHex }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="glass-panel-strong space-y-4 rounded-3xl p-5">
            <div className="flex items-center gap-2 border-b border-separator pb-3">
              <BarChart3 className="h-5 w-5 text-success-text" aria-hidden="true" />
              <h2 className="text-base font-bold text-text-primary">Resolution Pipeline</h2>
            </div>
            {Object.entries(STATUS_META).map(([key, meta]) => {
              const count = potholes.filter((p) => p.status === key).length;
              const pct = potholes.length > 0 ? Math.round((count / potholes.length) * 100) : 0;
              return (
                <div key={key} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-text-primary">
                    <span>{meta.label}</span>
                    <span className="font-mono">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-bg-sunken">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: meta.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {activeSection === 'studio' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="glass-panel-strong overflow-hidden rounded-3xl lg:col-span-7">
            <div className="space-y-2.5 border-b border-separator px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
                  <Crosshair className="h-4 w-4 text-accent-text" aria-hidden="true" />
                  <span>Click or search place to pin hazard</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-xl border border-border-default bg-bg-sunken p-0.5">
                    {[
                      { id: 'light', label: 'Map' },
                      { id: 'satellite', label: 'Satellite' },
                      { id: 'terrain', label: 'Terrain' },
                      { id: 'dark', label: 'Night' },
                    ].map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setAdminMapTheme(l.id)}
                        className={`min-h-8 cursor-pointer rounded-lg px-2 text-xs font-semibold ${
                          adminMapTheme === l.id
                            ? 'bg-bg-surface text-accent-text shadow-sm'
                            : 'text-text-secondary'
                        }`}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPinDropMode((v) => !v)}
                    className={`min-h-9 cursor-pointer rounded-xl px-3 text-xs font-semibold ${
                      pinDropMode
                        ? 'bg-accent-solid text-text-on-accent'
                        : 'border border-border-default bg-bg-surface text-text-primary'
                    }`}
                  >
                    {pinDropMode ? 'Pin Drop: ON' : 'Pin Drop: OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={handleAdminGps}
                    className="flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border border-border-default bg-bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-bg-sunken"
                  >
                    <LocateFixed className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
                    Use My GPS
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await seedPotholesAroundLocation(draftPin.lat, draftPin.lng);
                        await refreshAll();
                        pushToast({ type: 'success', title: 'Seeded 5 Hazards', message: 'Added demo potholes around pin.' });
                      } catch (err) {
                        pushToast({ type: 'error', title: 'Seed Failed', message: err?.message });
                      }
                    }}
                    className="flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border border-border-default bg-bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-bg-sunken"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
                    Seed 5 Here
                  </button>
                </div>
              </div>
              <PlaceSearchBox
                compact={true}
                userCoords={draftPin}
                potholes={potholes}
                placeholder="Search city, highway, or intersection..."
                onSelectPlace={(place) => {
                  setDraftPin({ lat: place.lat, lng: place.lng });
                  setForm((f) => ({
                    ...f,
                    latitude: place.lat,
                    longitude: place.lng,
                    road_name: f.road_name || place.name,
                  }));
                  setFlyToTarget({ lat: place.lat, lng: place.lng, zoom: 16, ts: Date.now() });
                }}
              />
            </div>
            <div className="h-[300px] w-full sm:h-[440px]">
              <LeafletMap
                center={[draftPin.lat, draftPin.lng]}
                zoom={15}
                mapTheme={adminMapTheme}
                potholes={potholes}
                accidentMarkers={accidents}
                selectedPotholeId={selectedPotholeId}
                onSelectPothole={(ph) => {
                  setEditingId(ph.id);
                  setSelectedPotholeId(ph.id);
                  setForm(sanitizePotholeToForm(ph));
                }}
                interactiveAddMode={pinDropMode}
                draftPin={draftPin}
                onMapClick={handleMapClick}
                onDraftDragEnd={handleMapClick}
                flyToTarget={flyToTarget}
              />
            </div>
          </div>

          <div className="glass-panel-strong rounded-3xl p-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-separator pb-3">
              <h2 className="text-base font-bold text-text-primary">
                {editingId ? 'Edit Hazard / Complaint' : 'Add Official Pothole Marker'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setSelectedPotholeId(null);
                    setForm({ ...EMPTY_FORM, latitude: draftPin.lat, longitude: draftPin.lng });
                  }}
                  className="min-h-8 cursor-pointer rounded-lg border border-border-default px-2.5 text-xs font-semibold text-text-secondary hover:bg-bg-sunken"
                >
                  Cancel Edit
                </button>
              )}
            </div>
            <form onSubmit={handleSubmitPothole} className="mt-4 space-y-3">
              <div>
                <label htmlFor="gov-title" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Hazard Title *
                </label>
                <input
                  id="gov-title"
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-sm text-text-primary"
                />
              </div>
              <div>
                <label htmlFor="gov-road" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Road / Landmark
                </label>
                <input
                  id="gov-road"
                  type="text"
                  value={form.road_name}
                  onChange={(e) => setForm((f) => ({ ...f, road_name: e.target.value }))}
                  className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-sm text-text-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  step="0.000001"
                  aria-label="Latitude"
                  value={form.latitude}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (Number.isFinite(val)) setForm((f) => ({ ...f, latitude: val }));
                  }}
                  className="font-mono min-h-11 rounded-xl border border-border-default bg-bg-surface px-3 text-xs text-text-primary"
                />
                <input
                  type="number"
                  step="0.000001"
                  aria-label="Longitude"
                  value={form.longitude}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (Number.isFinite(val)) setForm((f) => ({ ...f, longitude: val }));
                  }}
                  className="font-mono min-h-11 rounded-xl border border-border-default bg-bg-surface px-3 text-xs text-text-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  aria-label="Severity"
                  value={form.severity}
                  onChange={(e) => {
                    const sev = e.target.value;
                    setForm((f) => ({
                      ...f,
                      severity: sev,
                      recommended_speed_kmh: SEVERITY_META[sev]?.defaultSpeed || f.recommended_speed_kmh,
                    }));
                  }}
                  className="min-h-11 rounded-xl border border-border-default bg-bg-surface px-3 text-sm text-text-primary"
                >
                  <option value="low">Low</option>
                  <option value="moderate">Moderate</option>
                  <option value="severe">Severe</option>
                  <option value="critical">Critical</option>
                </select>
                <select
                  aria-label="Status"
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  className="min-h-11 rounded-xl border border-border-default bg-bg-surface px-3 text-sm text-text-primary"
                >
                  {Object.entries(STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="gov-speed" className="mb-1 block text-[11px] font-semibold text-text-secondary">
                    Safe Speed (km/h)
                  </label>
                  <input
                    id="gov-speed"
                    type="number"
                    min={5}
                    max={80}
                    value={form.recommended_speed_kmh}
                    onChange={(e) => setForm((f) => ({ ...f, recommended_speed_kmh: Number(e.target.value) }))}
                    className="font-mono min-h-10 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-xs text-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="gov-rad" className="mb-1 block text-[11px] font-semibold text-text-secondary">
                    Alert Radius (m)
                  </label>
                  <input
                    id="gov-rad"
                    type="number"
                    min={50}
                    max={1000}
                    value={form.warning_radius_m}
                    onChange={(e) => setForm((f) => ({ ...f, warning_radius_m: Number(e.target.value) }))}
                    className="font-mono min-h-10 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-xs text-text-primary"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="gov-desc" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Inspection Notes
                </label>
                <textarea
                  id="gov-desc"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Optional lane details or repair instructions..."
                  className="w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-xs text-text-primary"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 text-sm font-bold text-text-on-accent hover:bg-accent-solid-hover"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Publish Pothole to Map'}
              </button>
            </form>
          </div>
        </section>
      )}

      {(activeSection === 'inventory' || activeSection === 'overview') && (
        <section className="glass-panel-strong rounded-3xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-text-primary">
              Complaints &amp; Road Issues ({filteredPotholes.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-muted" />
                <input
                  type="search"
                  aria-label="Search complaints"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search complaints..."
                  className="min-h-10 rounded-xl border border-border-default bg-bg-surface pr-3 pl-9 text-xs text-text-primary"
                />
              </div>
              <select
                aria-label="Filter by source"
                value={filterSource}
                onChange={(e) => setFilterSource(e.target.value)}
                className="min-h-10 rounded-xl border border-border-default bg-bg-surface px-2.5 text-xs font-semibold text-text-primary"
              >
                <option value="all">All Sources</option>
                <option value="driver_complaint">Driver Complaints</option>
                <option value="admin_entry">Admin Entries</option>
              </select>
              <select
                aria-label="Filter by severity"
                value={filterSeverity}
                onChange={(e) => setFilterSeverity(e.target.value)}
                className="min-h-10 rounded-xl border border-border-default bg-bg-surface px-2.5 text-xs font-semibold text-text-primary"
              >
                <option value="all">All Severities</option>
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="severe">Severe</option>
                <option value="critical">Critical</option>
              </select>
              <select
                aria-label="Filter by status"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="min-h-10 rounded-xl border border-border-default bg-bg-surface px-2.5 text-xs font-semibold text-text-primary"
              >
                <option value="all">All Statuses</option>
                {Object.entries(STATUS_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div tabIndex={0} role="region" aria-label="Complaints table" className="table-wrapper rounded-2xl border border-border-subtle bg-bg-surface">
            <table className="rp-table text-left text-sm">
              <thead className="bg-bg-sunken text-xs font-bold uppercase text-text-secondary">
                <tr>
                  <th className="border-b border-separator px-4 py-3">Complaint / Issue</th>
                  <th className="border-b border-separator px-4 py-3">Source</th>
                  <th className="border-b border-separator px-4 py-3">Severity</th>
                  <th className="border-b border-separator px-4 py-3">Status</th>
                  <th className="border-b border-separator px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-separator">
                {filteredPotholes.map((ph) => {
                  const sev = SEVERITY_META[ph.severity] || SEVERITY_META.moderate;
                  return (
                    <tr key={ph.id} className="hover:bg-bg-sunken/70">
                      <th scope="row" className="px-4 py-3 font-medium">
                        <p className="font-bold text-text-primary">{ph.title}</p>
                        <p className="text-xs font-normal text-text-secondary">{ph.road_name}</p>
                      </th>
                      <td data-label="Source" className="px-4 py-3 text-xs font-semibold text-text-secondary">
                        {ph.source_type === 'driver_complaint'
                          ? `Driver (${ph.reporter_name || 'Citizen'})`
                          : 'Gov Admin'}
                      </td>
                      <td data-label="Severity" className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-bold ${sev.bgClass}`}>
                          {sev.label}
                        </span>
                      </td>
                      <td data-label="Status" className="px-4 py-3">
                        <select
                          aria-label={`Update status for ${ph.title}`}
                          value={ph.status}
                          onChange={(e) => handleQuickStatus(ph.id, e.target.value)}
                          className="min-h-9 rounded-lg border border-border-default bg-bg-surface px-2 text-xs font-semibold text-text-primary"
                        >
                          {Object.entries(STATUS_META).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td data-label="Actions" className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(ph.id);
                              setSelectedPotholeId(ph.id);
                              setForm(sanitizePotholeToForm(ph));
                              setDraftPin({ lat: ph.latitude, lng: ph.longitude });
                              setFlyToTarget({ lat: ph.latitude, lng: ph.longitude, zoom: 17, ts: Date.now() });
                              onChangeSection?.('studio');
                            }}
                            aria-label={`Edit ${ph.title}`}
                            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-border-subtle text-text-secondary hover:bg-bg-sunken hover:text-accent-text"
                          >
                            <Edit3 className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(ph)}
                            aria-label={`Delete ${ph.title}`}
                            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-border-subtle text-danger-text hover:bg-danger-subtle"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeSection === 'accidents' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="glass-panel-strong rounded-3xl p-5">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-text-primary">
              <AlertOctagon className="h-5 w-5 text-danger-text" aria-hidden="true" />
              Logged Accident SOS Incidents ({accidents.length})
            </h2>
            <div className="space-y-2.5">
              {accidents.length === 0 ? (
                <p className="text-xs text-text-muted">No SOS alerts recorded yet.</p>
              ) : (
                accidents.slice(0, 8).map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-bg-surface p-3 text-xs">
                    <div>
                      <p className="font-bold text-text-primary">
                        {a.driver_name} · PIN: <span className="font-mono">{a.verification_code}</span>
                      </p>
                      <p className="text-text-secondary">
                        {a.impact_g_force}G · ICE: {a.emergency_contact_name} ({a.emergency_contact_phone})
                      </p>
                    </div>
                    <select
                      value={a.status}
                      onChange={async (e) => {
                        await updateAccidentStatus(a.id, { status: e.target.value });
                        await refreshAll();
                      }}
                      className="min-h-9 rounded-lg border border-border-default bg-bg-surface px-2 font-semibold text-text-primary"
                    >
                      <option value="active_sos">Active SOS</option>
                      <option value="acknowledged">Acknowledged</option>
                      <option value="dispatched">Dispatched</option>
                      <option value="on_scene">On Scene</option>
                      <option value="resolved">Resolved</option>
                      <option value="false_alarm">False Alarm</option>
                    </select>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="glass-panel-strong rounded-3xl p-5">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-text-primary">
              <Settings className="h-5 w-5 text-accent-text" aria-hidden="true" />
              Global Alert Threshold Settings
            </h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveSystemSettings(settings);
                pushToast({ type: 'success', title: 'Settings Saved', message: 'Alert parameters updated.' });
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="g-warn" className="mb-1 block text-xs font-semibold text-text-secondary">
                    Warning Radius (m)
                  </label>
                  <input
                    id="g-warn"
                    type="number"
                    value={settings.default_warning_radius_m}
                    onChange={(e) => setSettings((s) => ({ ...s, default_warning_radius_m: Number(e.target.value) }))}
                    className="font-mono min-h-10 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="g-crit" className="mb-1 block text-xs font-semibold text-text-secondary">
                    Critical Range (m)
                  </label>
                  <input
                    id="g-crit"
                    type="number"
                    value={settings.critical_alert_radius_m}
                    onChange={(e) => setSettings((s) => ({ ...s, critical_alert_radius_m: Number(e.target.value) }))}
                    className="font-mono min-h-10 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-sm text-text-primary"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="min-h-11 cursor-pointer rounded-xl bg-accent-solid px-5 text-xs font-bold text-text-on-accent hover:bg-accent-solid-hover"
              >
                Save Global Settings
              </button>
            </form>
          </div>
        </section>
      )}

      {activeSection === 'users' && (
        <UserRolesPanel
          users={users}
          onUserUpdated={(updated) =>
            setUsers((prev) => prev.map((item) => (item.account_key === updated.account_key ? updated : item)))
          }
          onRefresh={() => fetchAllUsers().then(setUsers).catch(() => {})}
          pushToast={pushToast}
        />
      )}

      <AdminDeleteDialog
        pothole={deleteTarget}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
