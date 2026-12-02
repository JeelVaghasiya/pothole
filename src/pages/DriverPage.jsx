import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  AlertTriangle,
  Compass,
  Gauge,
  Globe,
  LocateFixed,
  Map as MapIcon,
  Moon,
  Navigation,
  PhoneCall,
  Play,
  ShieldAlert,
  Siren,
  Square,
  Volume2,
  VolumeX,
  Activity,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import LeafletMap from '../components/LeafletMap';
import AccidentSosDialog from '../components/AccidentSosDialog';
import EmergencyContactDialog from '../components/EmergencyContactDialog';
import ToastRegion from '../components/ToastRegion';
import { useDriverTelemetry } from '../hooks/useDriverTelemetry';
import {
  DEFAULT_CONTACT,
  DEFAULT_SETTINGS,
  fetchPotholes,
  getEmergencyContact,
  getSystemSettings,
  reportAccident,
  saveEmergencyContact,
  subscribeToPotholes,
} from '../services/dataService';
import { evaluateHazardsAhead, formatDistance, SEVERITY_META } from '../lib/geo';
import { playWarningChime, speakHazardAlert } from '../lib/audioAlerts';

export default function DriverPage() {
  const [potholes, setPotholes] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [contact, setContact] = useState(DEFAULT_CONTACT);
  const [mapTheme, setMapTheme] = useState('light');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [selectedPothole, setSelectedPothole] = useState(null);
  const [flyToTarget, setFlyToTarget] = useState(null);
  const [showNearbyDrawer, setShowNearbyDrawer] = useState(false);

  // Dialogs & Toasts
  const [contactDialogOpen, setContactDialogOpen] = useState(false);
  const [sosDialogOpen, setSosDialogOpen] = useState(false);
  const [accidentContext, setAccidentContext] = useState(null);
  const [toasts, setToasts] = useState([]);

  const hudRef = useRef(null);
  const lastSpokenRef = useRef({ id: null, time: 0 });

  const pushToast = useCallback((toast) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, ...toast }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Load initial potholes, settings, and emergency contact + subscribe to realtime updates
  const loadData = useCallback(async () => {
    try {
      const [ph, cfg, ec] = await Promise.all([
        fetchPotholes(),
        getSystemSettings(),
        getEmergencyContact(),
      ]);
      setPotholes(ph);
      setSettings(cfg);
      setContact(ec);
      setSoundEnabled(cfg.enable_voice_alerts ?? true);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Sync warning',
        message: err?.message || 'Could not load road hazards.',
      });
    }
  }, [pushToast]);

  useEffect(() => {
    loadData();
    const unsub = subscribeToPotholes(() => {
      fetchPotholes().then(setPotholes).catch(() => {});
    });
    return unsub;
  }, [loadData]);

  // GSAP Antigravity HUD entrance (respects prefers-reduced-motion)
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !hudRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from('.hud-float', {
        y: 16,
        opacity: 0,
        duration: 0.55,
        stagger: 0.08,
        ease: 'power3.out',
      });
    }, hudRef);
    return () => ctx.revert();
  }, []);

  const handleAccidentDetected = useCallback((ctx) => {
    setAccidentContext(ctx);
    setSosDialogOpen(true);
  }, []);

  const telemetry = useDriverTelemetry({
    impactThresholdG: Number(contact?.impact_threshold_g || settings.accident_g_threshold || 3.2),
    onAccidentDetected: handleAccidentDetected,
  });

  // Evaluate potholes ahead in the user's path
  const hazardEval = useMemo(() => {
    return evaluateHazardsAhead({
      userLat: telemetry.location.lat,
      userLng: telemetry.location.lng,
      heading: telemetry.location.heading,
      speedKmh: telemetry.location.speedKmh,
      potholes,
      defaultWarningRadiusM: settings.default_warning_radius_m,
      criticalAlertRadiusM: settings.critical_alert_radius_m,
    });
  }, [telemetry.location, potholes, settings]);

  const { hazardsInRange, primaryHazard, shouldReduceSpeed } = hazardEval;

  // Trigger audio/voice warning when entering a pothole warning zone
  useEffect(() => {
    if (!primaryHazard || !soundEnabled || sosDialogOpen) return;
    const now = Date.now();
    const last = lastSpokenRef.current;
    if (last.id === primaryHazard.id && now - last.time < 12000) return;

    lastSpokenRef.current = { id: primaryHazard.id, time: now };
    playWarningChime(primaryHazard.severity);

    const distText = Math.round(primaryHazard.distanceM);
    const speedLimit = primaryHazard.recommendedSpeed;
    const msg = shouldReduceSpeed
      ? `Warning! ${primaryHazard.severity} pothole ${distText} meters ahead. Reduce speed to ${speedLimit} kilometers per hour.`
      : `Caution: pothole ${distText} meters ahead on ${primaryHazard.road_name}.`;
    speakHazardAlert(msg);
  }, [primaryHazard, shouldReduceSpeed, soundEnabled, sosDialogOpen]);

  const handleDispatchSos = async (ctx) => {
    try {
      const saved = await reportAccident({
        latitude: ctx.lat,
        longitude: ctx.lng,
        impact_g_force: ctx.impactGForce,
        speed_before_kmh: ctx.speedBeforeKmh,
        detection_source: ctx.detectionSource,
        status: 'active_sos',
        emergency_contact_name: contact.primary_name,
        emergency_contact_phone: contact.primary_phone,
        emergency_contact_email: contact.primary_email || '',
        driver_name: contact.driver_name,
        dispatch_notes: 'Triggered automatically by RoadPulse impact detection.',
      });
      pushToast({
        type: 'error',
        title: 'SOS Dispatched',
        message: `Emergency contact ${contact.primary_name} alerted with GPS coordinates.`,
      });
      return saved;
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'SOS Sync Error',
        message: err?.message || 'Logged locally. Use direct Call/SMS buttons.',
      });
      return null;
    }
  };

  const handleSaveContact = async (updated) => {
    const saved = await saveEmergencyContact(updated);
    setContact(saved);
    pushToast({
      type: 'success',
      title: 'Emergency Contact Updated',
      message: `${saved.primary_name} (${saved.primary_phone}) is now active.`,
    });
  };

  const triggerManualOrSimulatedCrash = (source) => {
    handleAccidentDetected({
      lat: telemetry.location.lat,
      lng: telemetry.location.lng,
      impactGForce: source === 'simulation' ? 4.4 : 0,
      speedBeforeKmh: telemetry.location.speedKmh || (source === 'simulation' ? 48 : 0),
      detectionSource: source,
    });
  };

  const activeCount = useMemo(
    () => potholes.filter((p) => p.status !== 'resolved').length,
    [potholes]
  );

  const isDarkMap = mapTheme === 'dark';

  return (
    <div
      ref={hudRef}
      className={`relative h-[100dvh] w-full overflow-hidden select-none ${isDarkMap ? 'dark-surface' : ''}`}
    >
      {/* Full-Bleed Interactive Map */}
      <main className="h-full w-full">
        <LeafletMap
          center={[telemetry.location.lat, telemetry.location.lng]}
          zoom={16}
          mapTheme={mapTheme}
          potholes={potholes}
          userLocation={telemetry.location}
          followUser={telemetry.followUser}
          primaryHazardId={primaryHazard?.id || null}
          selectedPotholeId={selectedPothole?.id || null}
          onSelectPothole={(ph) => {
            setSelectedPothole(ph);
            telemetry.setFollowUser(false);
            setFlyToTarget({ lat: ph.latitude, lng: ph.longitude, zoom: 17, ts: Date.now() });
          }}
          flyToTarget={flyToTarget}
        />
      </main>

      {/* Floating Top Navigation & Status HUD (zero links to admin) */}
      <header className="pointer-events-none fixed top-4 right-4 left-4 z-20 flex flex-col gap-3">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2.5">
          {/* Brand & Live GPS Status */}
          <div className="hud-float glass-panel pointer-events-auto flex items-center gap-3 rounded-2xl px-3.5 py-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/30">
              <Navigation className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight">RoadPulse</span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    telemetry.gpsStatus === 'live'
                      ? 'bg-emerald-500/15 text-emerald-700'
                      : telemetry.gpsStatus === 'simulated'
                      ? 'bg-blue-500/15 text-blue-700'
                      : 'bg-amber-500/15 text-amber-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      telemetry.gpsStatus === 'live'
                        ? 'bg-emerald-500'
                        : telemetry.gpsStatus === 'simulated'
                        ? 'bg-blue-500'
                        : 'bg-amber-500'
                    }`}
                  />
                  {telemetry.gpsStatus === 'live'
                    ? 'Live GPS'
                    : telemetry.gpsStatus === 'simulated'
                    ? 'Sim Drive'
                    : telemetry.gpsStatus === 'denied'
                    ? 'GPS Off'
                    : 'Locating...'}
                </span>
              </div>
              <p className="text-xs opacity-75">
                {activeCount} active hazard{activeCount === 1 ? '' : 's'} tracked
              </p>
            </div>
          </div>

          {/* Right Utility Controls */}
          <div className="hud-float glass-panel pointer-events-auto flex items-center gap-1.5 rounded-2xl p-1.5">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'Mute voice hazard alerts' : 'Enable voice hazard alerts'}
              className="flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors hover:bg-slate-500/15"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-500" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{soundEnabled ? 'Voice On' : 'Muted'}</span>
            </button>

            <div
              role="group"
              aria-label="Map layer"
              className="flex items-center rounded-xl bg-slate-500/10 p-0.5"
            >
              {[
                { id: 'light', label: 'Map', Icon: MapIcon },
                { id: 'satellite', label: 'Satellite', Icon: Globe },
                { id: 'dark', label: 'Night', Icon: Moon },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMapTheme(id)}
                  aria-pressed={mapTheme === id}
                  aria-label={`Switch to ${label} view`}
                  className={`flex h-10 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    mapTheme === id
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'hover:bg-slate-500/15'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">{label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setContactDialogOpen(true)}
              className="flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-red-600 px-3.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-red-700"
            >
              <PhoneCall className="h-4 w-4" aria-hidden="true" />
              <span>Emergency Contact</span>
            </button>
          </div>
        </div>

        {/* Dynamic Pothole Ahead & Reduce Speed Alert Banner */}
        {primaryHazard && (
          <div
            role="alert"
            className={`pointer-events-auto mx-auto w-full max-w-2xl rounded-2xl border px-4 py-3.5 shadow-2xl backdrop-blur-md transition-colors duration-200 ${
              shouldReduceSpeed
                ? 'border-red-400/70 bg-red-600/95 text-white'
                : 'border-amber-400/70 bg-amber-500/95 text-slate-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                    shouldReduceSpeed ? 'bg-white/20 text-white' : 'bg-slate-950/15 text-slate-950'
                  }`}
                >
                  <AlertTriangle className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold tracking-wider uppercase">
                      {shouldReduceSpeed ? 'REDUCE SPEED NOW' : 'POTHOLE AHEAD'}
                    </span>
                    <span className="font-mono rounded-full bg-black/20 px-2 py-0.5 text-xs font-bold text-white">
                      {formatDistance(primaryHazard.distanceM)}
                    </span>
                    <span className="rounded-full bg-black/15 px-2 py-0.5 text-[11px] font-bold uppercase">
                      {SEVERITY_META[primaryHazard.severity]?.label || primaryHazard.severity}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm font-bold leading-snug">{primaryHazard.title}</p>
                  <p className="text-xs opacity-90">
                    {primaryHazard.road_name} · {primaryHazard.lane_info}
                  </p>
                </div>
              </div>

              {/* Speed Comparison Pill */}
              <div className="flex items-center gap-2.5 rounded-2xl bg-black/20 px-3.5 py-2 text-white">
                <div className="text-center">
                  <p className="text-[10px] font-semibold uppercase opacity-80">Your Speed</p>
                  <p className="font-mono text-lg font-extrabold leading-none">
                    {Math.round(telemetry.location.speedKmh)}
                  </p>
                </div>
                <span className="text-sm opacity-60">→</span>
                <div className="text-center">
                  <p className="text-[10px] font-semibold uppercase text-emerald-300">Target Max</p>
                  <p className="font-mono text-lg font-extrabold leading-none text-emerald-300">
                    {primaryHazard.recommendedSpeed}
                  </p>
                </div>
                <span className="text-[10px] font-semibold opacity-80">km/h</span>
              </div>
            </div>
          </div>
        )}

        {/* GPS Permission Hint if denied */}
        {telemetry.gpsStatus === 'denied' && !telemetry.isSimulating && (
          <div className="glass-panel pointer-events-auto mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs">
            <span>
              Location access is blocked. Enable GPS in your browser or start <strong>Drive Simulation</strong>{' '}
              below to test live tracking &amp; pothole warnings.
            </span>
            <button
              type="button"
              onClick={() => telemetry.startSimulation(potholes)}
              className="min-h-10 shrink-0 cursor-pointer rounded-xl bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
            >
              Simulate Drive
            </button>
          </div>
        )}
      </header>

      {/* Bottom Telemetry & Controls Dock */}
      <section
        aria-label="Driver telemetry and controls"
        className="pointer-events-none fixed right-4 bottom-4 left-4 z-20"
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2.5">
          {/* Expandable Nearby Hazards List */}
          {showNearbyDrawer && (
            <div className="glass-panel-strong pointer-events-auto max-h-56 overflow-auto rounded-2xl p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider opacity-75">
                  Hazards in Detection Cone ({hazardsInRange.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setShowNearbyDrawer(false)}
                  className="cursor-pointer text-xs font-semibold text-blue-600 hover:underline"
                >
                  Hide
                </button>
              </div>
              {hazardsInRange.length === 0 ? (
                <p className="py-2 text-xs opacity-75">
                  Clear road ahead — no active potholes within your warning radius.
                </p>
              ) : (
                <ul className="space-y-2">
                  {hazardsInRange.map((hz) => (
                    <li key={hz.id}>
                      <button
                        type="button"
                        onClick={() => {
                          telemetry.setFollowUser(false);
                          setSelectedPothole(hz);
                          setFlyToTarget({ lat: hz.latitude, lng: hz.longitude, zoom: 17, ts: Date.now() });
                        }}
                        className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-slate-400/20 px-3 py-2 text-left transition-colors hover:bg-blue-500/10"
                      >
                        <div>
                          <p className="text-xs font-bold">{hz.title}</p>
                          <p className="text-[11px] opacity-75">
                            {hz.road_name} · Max {hz.recommendedSpeed} km/h
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-orange-600">
                          {formatDistance(hz.distanceM)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Main Floating Bottom Bar */}
          <div className="hud-float glass-panel pointer-events-auto flex flex-wrap items-center justify-between gap-3 rounded-3xl p-3 sm:px-5 sm:py-3.5">
            {/* Speed & Impact Sensor Readout */}
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-white">
                  <Gauge className="h-5 w-5 text-sky-400" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">Speed</p>
                  <p className="font-mono text-xl font-bold leading-none">
                    {Math.round(telemetry.location.speedKmh)}{' '}
                    <span className="text-xs font-medium opacity-70">km/h</span>
                  </p>
                </div>
              </div>

              <div className="hidden h-8 w-px bg-slate-400/30 sm:block" />

              <div className="flex items-center gap-2.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700">
                  <Activity className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">
                    Impact Monitor
                  </p>
                  <p className="font-mono text-sm font-bold leading-tight">
                    {telemetry.currentGForce}G{' '}
                    <span className="text-[11px] font-normal opacity-75">
                      (Trigger ≥ {contact.impact_threshold_g || 3.2}G)
                    </span>
                  </p>
                </div>
              </div>

              {telemetry.isSimulating && (
                <div className="flex items-center gap-2 rounded-2xl border border-blue-500/30 bg-blue-500/10 px-3 py-1.5">
                  <label htmlFor="sim-speed" className="text-xs font-semibold text-blue-700">
                    Sim Speed:
                  </label>
                  <input
                    id="sim-speed"
                    type="range"
                    min={10}
                    max={75}
                    value={telemetry.simSpeedKmh}
                    onChange={(e) => telemetry.setSimSpeedKmh(Number(e.target.value))}
                    className="w-24 cursor-pointer accent-blue-600"
                  />
                  <span className="font-mono w-12 text-xs font-bold text-blue-700">
                    {telemetry.simSpeedKmh}
                  </span>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNearbyDrawer((v) => !v)}
                className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-400/30 px-3 text-xs font-semibold transition-colors hover:bg-slate-500/10"
              >
                {showNearbyDrawer ? (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Ahead ({hazardsInRange.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  telemetry.recenterToGps();
                  setFlyToTarget({
                    lat: telemetry.location.lat,
                    lng: telemetry.location.lng,
                    zoom: 16,
                    ts: Date.now(),
                  });
                }}
                aria-pressed={telemetry.followUser}
                className={`flex h-11 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                  telemetry.followUser
                    ? 'bg-blue-600 text-white hover:bg-blue-700'
                    : 'border border-slate-400/30 hover:bg-slate-500/10'
                }`}
              >
                {telemetry.followUser ? (
                  <LocateFixed className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Compass className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{telemetry.followUser ? 'Following' : 'Recenter'}</span>
              </button>

              {!telemetry.isSimulating ? (
                <button
                  type="button"
                  onClick={() => telemetry.startSimulation(potholes)}
                  className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-500/12 px-3.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-500/20"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Simulate Drive</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={telemetry.stopSimulation}
                  className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-900"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Stop Sim</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => triggerManualOrSimulatedCrash('simulation')}
                className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/12 px-3 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-500/25"
                title="Test the automatic accident detection & SOS countdown"
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <span>Test Crash</span>
              </button>

              <button
                type="button"
                onClick={() => triggerManualOrSimulatedCrash('manual_sos')}
                className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-red-600 px-4 text-xs font-bold text-white shadow-md shadow-red-600/30 transition-colors hover:bg-red-700"
              >
                <Siren className="h-4 w-4" aria-hidden="true" />
                <span>SOS</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Emergency Contact Settings Modal */}
      <EmergencyContactDialog
        open={contactDialogOpen}
        initialContact={contact}
        motionSupported={telemetry.motionSupported}
        motionPermission={telemetry.motionPermission}
        onRequestMotionPermission={telemetry.requestMotionPermission}
        onSave={handleSaveContact}
        onClose={() => setContactDialogOpen(false)}
      />

      {/* Accident Detection & SOS Dispatch Modal */}
      <AccidentSosDialog
        open={sosDialogOpen}
        accidentContext={accidentContext}
        contact={contact}
        onCancelFalseAlarm={() => {
          setSosDialogOpen(false);
          pushToast({
            type: 'info',
            title: 'SOS Cancelled',
            message: 'Marked as safe — no emergency alert was sent.',
          });
        }}
        onDispatchSos={handleDispatchSos}
        onCloseAfterDispatch={() => setSosDialogOpen(false)}
      />

      {/* Popover Toast Notifications */}
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
