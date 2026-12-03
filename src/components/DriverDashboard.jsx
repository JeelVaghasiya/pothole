import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Compass,
  Crosshair,
  Flag,
  Gauge,
  Globe,
  KeyRound,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Moon,
  Navigation,
  PhoneCall,
  Play,
  Plus,
  Radar,
  Save,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Square,
  UserCircle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import LeafletMap from './LeafletMap';
import AccidentSosDialog from './AccidentSosDialog';
import { useDriverTelemetry } from '../hooks/useDriverTelemetry';
import {
  createPothole,
  DEFAULT_CONTACT,
  DEFAULT_SETTINGS,
  fetchAccidents,
  fetchPotholes,
  fetchShieldLinks,
  getEmergencyContact,
  getSystemSettings,
  reportAccident,
  saveEmergencyContact,
  saveShieldLink,
  subscribeToAccidents,
  subscribeToPotholes,
  updateCurrentUserProfile,
  verifyShieldIncidentCode,
} from '../services/dataService';
import {
  evaluateHazardsAhead,
  formatDistance,
  haversineDistanceMeters,
  offsetCoordinate,
  SEVERITY_META,
  STATUS_META,
} from '../lib/geo';
import { playWarningChime, speakHazardAlert } from '../lib/audioAlerts';

export default function DriverDashboard({ session, activeSection, onSessionUpdate, pushToast }) {
  const [potholes, setPotholes] = useState([]);
  const [accidents, setAccidents] = useState([]);
  const [shieldLinks, setShieldLinks] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [contact, setContact] = useState(DEFAULT_CONTACT);

  const [mapTheme, setMapTheme] = useState('light');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [selectedPothole, setSelectedPothole] = useState(null);
  const [flyToTarget, setFlyToTarget] = useState(null);

  // Destination Navigation State
  const [pickDestinationMode, setPickDestinationMode] = useState(false);
  const [destination, setDestination] = useState(null);

  // Accident / SOS Modal
  const [sosDialogOpen, setSosDialogOpen] = useState(false);
  const [accidentContext, setAccidentContext] = useState(null);

  // Profile Form State
  const [profileForm, setProfileForm] = useState({
    full_name: session?.full_name || '',
    email: session?.email || '',
    phone: session?.phone || '',
    vehicle_info: session?.vehicle_info || '',
    blood_group: session?.blood_group || '',
    location_sharing_enabled: session?.location_sharing_enabled ?? true,
    sms_permission_enabled: session?.sms_permission_enabled ?? true,
  });
  const [contactForm, setContactForm] = useState(DEFAULT_CONTACT);
  const [savingProfile, setSavingProfile] = useState(false);

  // Report Pothole State
  const [reportForm, setReportForm] = useState({
    title: '',
    road_name: '',
    latitude: 23.0225,
    longitude: 72.5714,
    severity: 'severe',
    lane_info: 'Center Lane',
    description: '',
  });
  const [submittingReport, setSubmittingReport] = useState(false);

  // Shield State
  const [shieldContactForm, setShieldContactForm] = useState({
    contact_name: '',
    contact_phone: '',
    shared_lat: '',
    shared_lng: '',
  });
  const [coordLookup, setCoordLookup] = useState({ lat: '23.023800', lng: '72.572900', label: 'Protected Contact' });
  const [shieldCodeInput, setShieldCodeInput] = useState('');
  const [shieldVerifiedResult, setShieldVerifiedResult] = useState(null);

  const lastSpokenRef = React.useRef({ id: null, time: 0 });

  const loadAll = useCallback(async () => {
    try {
      const [ph, acc, cfg, ec, links] = await Promise.all([
        fetchPotholes(),
        fetchAccidents(),
        getSystemSettings(),
        getEmergencyContact(),
        fetchShieldLinks(),
      ]);
      setPotholes(ph);
      setAccidents(acc);
      setSettings(cfg);
      setContact(ec);
      setContactForm(ec);
      setShieldLinks(links);
      setSoundEnabled(cfg.enable_voice_alerts ?? true);
    } catch (err) {
      pushToast({ type: 'error', title: 'Sync Error', message: err?.message });
    }
  }, [pushToast]);

  useEffect(() => {
    loadAll();
    const unsubPh = subscribeToPotholes(() => fetchPotholes().then(setPotholes).catch(() => {}));
    const unsubAcc = subscribeToAccidents(() => fetchAccidents().then(setAccidents).catch(() => {}));
    return () => {
      unsubPh();
      unsubAcc();
    };
  }, [loadAll]);

  const handleAccidentDetected = useCallback((ctx) => {
    setAccidentContext(ctx);
    setSosDialogOpen(true);
  }, []);

  const telemetry = useDriverTelemetry({
    impactThresholdG: Number(contact?.impact_threshold_g || settings.accident_g_threshold || 3.2),
    onAccidentDetected: handleAccidentDetected,
  });

  // Sync report form initial coordinates to user's location
  useEffect(() => {
    setReportForm((prev) => ({
      ...prev,
      latitude: Number(telemetry.location.lat.toFixed(6)),
      longitude: Number(telemetry.location.lng.toFixed(6)),
    }));
  }, [activeSection === 'report']);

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

  const { hazardsInRange, within100m, surroundingCount, primaryHazard, shouldReduceSpeed } = hazardEval;

  // Voice & chime alerts when entering warning zone
  useEffect(() => {
    if (activeSection !== 'radar' || !primaryHazard || !soundEnabled || sosDialogOpen) return;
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
  }, [activeSection, primaryHazard, shouldReduceSpeed, soundEnabled, sosDialogOpen]);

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
        driver_name: session?.full_name || contact.driver_name,
        dispatch_notes: 'Triggered by RoadKavachIndia impact detection.',
      });
      await loadAll();
      pushToast({
        type: 'error',
        title: `SOS Dispatched (Code: ${saved.verification_code})`,
        message: `Emergency contact ${contact.primary_name} and Emergency Services notified.`,
      });
      return saved;
    } catch (err) {
      pushToast({ type: 'error', title: 'SOS Log Error', message: err?.message });
      return null;
    }
  };

  const handleSelectMapDestination = (lat, lng) => {
    setDestination({
      lat,
      lng,
      label: `Destination (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    });
    setPickDestinationMode(false);
    pushToast({
      type: 'success',
      title: 'Destination Selected',
      message: 'Tap Start Navigation to route toward your destination.',
    });
  };

  const handleSaveProfileAndContacts = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const updatedSession = await updateCurrentUserProfile(profileForm);
      onSessionUpdate?.(updatedSession);
      const savedEc = await saveEmergencyContact({
        ...contactForm,
        driver_name: profileForm.full_name || contactForm.driver_name,
      });
      setContact(savedEc);
      pushToast({
        type: 'success',
        title: 'Profile & Emergency Contacts Saved',
        message: 'Driver details, permissions, and SOS contact updated.',
      });
    } catch (err) {
      pushToast({ type: 'error', title: 'Save Failed', message: err?.message });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmitComplaint = async (e) => {
    e.preventDefault();
    if (!reportForm.title.trim()) {
      pushToast({ type: 'warning', title: 'Missing Title', message: 'Enter a pothole title or issue.' });
      return;
    }
    setSubmittingReport(true);
    try {
      const created = await createPothole({
        ...reportForm,
        recommended_speed_kmh: SEVERITY_META[reportForm.severity]?.defaultSpeed || 25,
        status: 'active',
        source_type: 'driver_complaint',
        reported_by: 'driver',
        reporter_name: session?.full_name || 'Driver',
        reporter_phone: session?.phone || '',
      });
      await loadAll();
      setReportForm((p) => ({ ...p, title: '', road_name: '', description: '' }));
      pushToast({
        type: 'success',
        title: 'Pothole Complaint Submitted',
        message: `"${created.title}" sent to Government Admin dashboard.`,
      });
    } catch (err) {
      pushToast({ type: 'error', title: 'Submission Failed', message: err?.message });
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleAddShieldContact = async (e) => {
    e.preventDefault();
    if (!shieldContactForm.contact_name.trim() || !shieldContactForm.contact_phone.trim()) {
      pushToast({ type: 'warning', title: 'Missing Details', message: 'Enter contact name and phone.' });
      return;
    }
    const saved = await saveShieldLink({
      owner_name: session?.full_name || 'Driver',
      owner_phone: session?.phone || '',
      ...shieldContactForm,
    });
    setShieldLinks((prev) => [saved, ...prev]);
    setShieldContactForm({ contact_name: '', contact_phone: '', shared_lat: '', shared_lng: '' });
    pushToast({
      type: 'success',
      title: 'Mutual Shield Contact Added',
      message: `${saved.contact_name} can now verify your alerts and share coordinates.`,
    });
  };

  const handleVerifyShieldCode = async (e) => {
    e.preventDefault();
    try {
      const verified = await verifyShieldIncidentCode(shieldCodeInput, {
        lat: coordLookup.lat,
        lng: coordLookup.lng,
      });
      setShieldVerifiedResult(verified);
      setShieldCodeInput('');
      await loadAll();
      pushToast({
        type: 'success',
        title: 'Shield Code Verified!',
        message: 'Incident location shared with nearby Emergency Services.',
      });
    } catch (err) {
      pushToast({ type: 'error', title: 'Verification Failed', message: err?.message });
    }
  };

  const handleCreateShieldTestIncident = async () => {
    const saved = await reportAccident({
      latitude: Number(coordLookup.lat) || telemetry.location.lat,
      longitude: Number(coordLookup.lng) || telemetry.location.lng,
      impact_g_force: 4.1,
      speed_before_kmh: 44,
      detection_source: 'simulation',
      status: 'active_sos',
      emergency_contact_name: contact.primary_name,
      emergency_contact_phone: contact.primary_phone,
      driver_name: session?.full_name || 'Protected Driver',
      dispatch_notes: 'Shield emergency test alert.',
    });
    await loadAll();
    setShieldCodeInput(saved.verification_code);
    pushToast({
      type: 'warning',
      title: `Alert Code Sent: ${saved.verification_code}`,
      message: 'Enter this code below to unlock & share location with Emergency Services.',
    });
  };

  const distanceToDestination = destination
    ? haversineDistanceMeters(telemetry.location.lat, telemetry.location.lng, destination.lat, destination.lng)
    : null;

  const myComplaints = useMemo(
    () => potholes.filter((p) => p.source_type === 'driver_complaint'),
    [potholes]
  );

  const activeIncidents = useMemo(
    () => accidents.filter((a) => a.status !== 'resolved' && a.status !== 'false_alarm'),
    [accidents]
  );

  // ==================== VIEW 1: NAVIGATION & RADAR ====================
  if (activeSection === 'radar') {
    return (
      <div className="relative h-[calc(100dvh-60px)] w-full overflow-hidden">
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
          interactiveAddMode={pickDestinationMode}
          onMapClick={handleSelectMapDestination}
          destination={destination}
          show100mRing={true}
          flyToTarget={flyToTarget}
        />

        {/* Top Floating Navigation & 100m Radar Strip */}
        <div
          data-hud-top
          className="pointer-events-none fixed top-[68px] right-2.5 left-2.5 z-20 flex flex-col gap-2 sm:top-20 sm:right-4 sm:left-4 sm:gap-2.5"
        >
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2">
            {/* 100m & Surrounding Area Pothole Stats */}
            <div className="glass-panel pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-2xl px-3 py-2 sm:gap-3 sm:px-4 sm:py-2.5">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Radar className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500 sm:text-[10px]">
                    Within 100m Range
                  </p>
                  <p className="font-mono text-xs font-extrabold text-red-600 sm:text-sm">
                    {within100m.length} pothole{within100m.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              <div className="h-6 w-px bg-slate-300 sm:h-7" />
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500 sm:text-[10px]">
                  Surrounding Area
                </p>
                <p className="font-mono text-xs font-extrabold text-slate-900 sm:text-sm">
                  {surroundingCount} detected
                </p>
              </div>
              {destination && (
                <>
                  <div className="h-6 w-px bg-slate-300 sm:h-7" />
                  <div className="flex items-center gap-1">
                    <Flag className="h-3.5 w-3.5 text-emerald-600 sm:h-4 sm:w-4" aria-hidden="true" />
                    <div>
                      <p className="text-[9px] font-bold uppercase text-emerald-700 sm:text-[10px]">Dest</p>
                      <p className="font-mono text-[11px] font-bold text-slate-900 sm:text-xs">
                        {formatDistance(distanceToDestination)}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Destination & Layer Controls */}
            <div className="glass-panel pointer-events-auto flex flex-wrap items-center gap-1 rounded-2xl p-1 sm:gap-1.5 sm:p-1.5">
              <button
                type="button"
                onClick={() => setPickDestinationMode((v) => !v)}
                aria-pressed={pickDestinationMode}
                className={`flex h-9 cursor-pointer items-center gap-1 rounded-xl px-2.5 text-[11px] font-semibold transition-colors sm:h-10 sm:px-3 sm:text-xs ${
                  pickDestinationMode
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-500/12 text-emerald-800 hover:bg-emerald-500/20'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{pickDestinationMode ? 'Tap Map...' : 'Select Destination'}</span>
              </button>

              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-pressed={soundEnabled}
                aria-label={soundEnabled ? 'Mute voice alerts' : 'Enable voice alerts'}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl hover:bg-slate-500/10 sm:h-10 sm:w-10"
              >
                {soundEnabled ? (
                  <Volume2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-4 w-4 text-slate-500" aria-hidden="true" />
                )}
              </button>

              <div role="group" aria-label="Map layer" className="flex items-center rounded-xl bg-slate-500/10 p-0.5">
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
                    className={`flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-semibold sm:h-9 sm:px-2.5 ${
                      mapTheme === id ? 'bg-blue-600 text-white' : 'hover:bg-slate-500/15'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Warning Banner for Potholes Ahead / Within 100m */}
          {primaryHazard && (
            <div
              role="alert"
              className={`pointer-events-auto mx-auto w-full max-w-2xl rounded-2xl border px-3 py-2.5 shadow-2xl backdrop-blur-md sm:px-4 sm:py-3 ${
                shouldReduceSpeed
                  ? 'border-red-400/70 bg-red-600/95 text-white'
                  : 'border-amber-400/70 bg-amber-500/95 text-slate-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                  <AlertTriangle className="h-5 w-5 shrink-0 sm:h-6 sm:w-6" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider sm:text-xs">
                        {shouldReduceSpeed ? 'REDUCE SPEED NOW' : 'POTHOLE WARNING'}
                      </span>
                      <span className="font-mono rounded-full bg-black/20 px-2 py-0.5 text-[11px] font-bold text-white sm:text-xs">
                        {formatDistance(primaryHazard.distanceM)}
                      </span>
                      {primaryHazard.distanceM <= 100 && (
                        <span className="rounded-full bg-white px-1.5 py-0.5 text-[9px] font-extrabold text-red-700 sm:text-[10px]">
                          INSIDE 100M
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs font-bold sm:text-sm">{primaryHazard.title}</p>
                    <p className="truncate text-[11px] opacity-90 sm:text-xs">{primaryHazard.road_name}</p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 rounded-xl bg-black/20 px-2.5 py-1 text-white sm:gap-2 sm:px-3 sm:py-1.5">
                  <div className="text-center">
                    <p className="text-[9px] uppercase opacity-75 sm:text-[10px]">Speed</p>
                    <p className="font-mono text-sm font-extrabold sm:text-base">{Math.round(telemetry.location.speedKmh)}</p>
                  </div>
                  <span className="text-xs">→</span>
                  <div className="text-center">
                    <p className="text-[9px] uppercase text-emerald-300 sm:text-[10px]">Max</p>
                    <p className="font-mono text-sm font-extrabold text-emerald-300 sm:text-base">
                      {primaryHazard.recommendedSpeed}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Driver Navigation & SOS Dock (Portrait-optimized) */}
        <div
          data-hud-bottom
          className="pointer-events-none fixed right-2.5 bottom-2.5 left-2.5 z-20 pb-[env(safe-area-inset-bottom)] sm:right-4 sm:bottom-4 sm:left-4"
        >
          <div className="glass-panel pointer-events-auto mx-auto flex w-full max-w-6xl flex-col gap-2.5 rounded-2xl p-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:rounded-3xl sm:px-5 sm:py-3">
            {/* Telemetry Row */}
            <div className="flex items-center justify-between gap-3 sm:justify-start sm:gap-4">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white sm:h-11 sm:w-11 sm:rounded-2xl">
                  <Gauge className="h-4 w-4 text-sky-400 sm:h-5 sm:w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[9px] font-bold uppercase text-slate-500 sm:text-[10px]">Speed</p>
                  <p className="font-mono text-base font-extrabold leading-none sm:text-xl">
                    {Math.round(telemetry.location.speedKmh)}{' '}
                    <span className="text-[10px] font-normal sm:text-xs">km/h</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <div>
                  <p className="text-[9px] font-bold uppercase text-slate-500 sm:text-[10px]">Crash Sensor</p>
                  <p className="font-mono text-[11px] font-bold sm:text-xs">
                    {telemetry.currentGForce}G (≥ {contact.impact_threshold_g || 3.2}G)
                  </p>
                </div>
              </div>

              {telemetry.isSimulating && (
                <div className="flex items-center gap-1.5 rounded-xl border border-blue-500/30 bg-blue-500/10 px-2 py-1">
                  <label htmlFor="rk-sim-spd" className="text-[11px] font-semibold text-blue-700">
                    Sim:
                  </label>
                  <input
                    id="rk-sim-spd"
                    type="range"
                    min={10}
                    max={75}
                    value={telemetry.simSpeedKmh}
                    onChange={(e) => telemetry.setSimSpeedKmh(Number(e.target.value))}
                    className="w-14 accent-blue-600 sm:w-20"
                  />
                  <span className="font-mono text-[11px] font-bold text-blue-700">{telemetry.simSpeedKmh}</span>
                </div>
              )}
            </div>

            {/* Portrait-Friendly Action Controls */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:justify-end sm:gap-2">
              {!destination && (
                <button
                  type="button"
                  onClick={() => {
                    const quickDest = offsetCoordinate(telemetry.location.lat, telemetry.location.lng, 420, 24);
                    setDestination({ ...quickDest, label: 'Quick Route (420m North)' });
                  }}
                  className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-2.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-500/20 sm:h-11 sm:flex-none sm:px-3 sm:text-xs"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Quick Dest</span>
                </button>
              )}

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
                aria-label="Recenter map to GPS"
                className="flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 sm:h-11 sm:px-3 sm:text-xs"
              >
                {telemetry.followUser ? (
                  <LocateFixed className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                ) : (
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="hidden xs:inline sm:inline">Recenter</span>
              </button>

              {!telemetry.isSimulating ? (
                <button
                  type="button"
                  onClick={() => telemetry.startSimulation(potholes, destination)}
                  className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl bg-blue-600 px-3 text-[11px] font-bold text-white shadow-sm hover:bg-blue-700 sm:h-11 sm:flex-none sm:px-3.5 sm:text-xs"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{destination ? 'Start Navigation' : 'Simulate Drive'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={telemetry.stopSimulation}
                  className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 text-[11px] font-bold text-white sm:h-11 sm:flex-none sm:px-3.5 sm:text-xs"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Stop Nav</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  handleAccidentDetected({
                    lat: telemetry.location.lat,
                    lng: telemetry.location.lng,
                    impactGForce: 4.4,
                    speedBeforeKmh: telemetry.location.speedKmh || 46,
                    detectionSource: 'simulation',
                  })
                }
                className="flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-500/25 sm:h-11 sm:px-3 sm:text-xs"
              >
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Test Crash</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleAccidentDetected({
                    lat: telemetry.location.lat,
                    lng: telemetry.location.lng,
                    impactGForce: 0,
                    speedBeforeKmh: telemetry.location.speedKmh || 0,
                    detectionSource: 'manual_sos',
                  })
                }
                className="flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl bg-red-600 px-3 text-[11px] font-bold text-white hover:bg-red-700 sm:h-11 sm:px-4 sm:text-xs"
              >
                <Siren className="h-3.5 w-3.5" aria-hidden="true" />
                <span>SOS</span>
              </button>
            </div>
          </div>
        </div>

        <AccidentSosDialog
          open={sosDialogOpen}
          accidentContext={accidentContext}
          contact={contact}
          onCancelFalseAlarm={() => {
            setSosDialogOpen(false);
            pushToast({ type: 'info', title: 'SOS Cancelled', message: 'No emergency alert dispatched.' });
          }}
          onDispatchSos={handleDispatchSos}
          onCloseAfterDispatch={() => setSosDialogOpen(false)}
        />
      </div>
    );
  }

  // ==================== VIEW 2: PROFILE & EMERGENCY CONTACT DETAILS ====================
  if (activeSection === 'profile') {
    return (
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        <div className="glass-panel-strong rounded-3xl p-6">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-white">
              <UserCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Driver Profile &amp; Permissions</h1>
              <p className="text-xs text-slate-600">
                Personal details, registered mobile number, location &amp; SMS permissions, and Emergency Contacts.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveProfileAndContacts} className="mt-5 space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-name" className="mb-1 block text-xs font-semibold text-slate-700">
                  Driver Full Name
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  value={profileForm.full_name}
                  onChange={(e) => setProfileForm((p) => ({ ...p, full_name: e.target.value }))}
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="prof-phone" className="mb-1 block text-xs font-semibold text-slate-700">
                  Registered Mobile Number
                </label>
                <input
                  id="prof-phone"
                  type="tel"
                  required
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="prof-email" className="mb-1 block text-xs font-semibold text-slate-700">
                  Email Address
                </label>
                <input
                  id="prof-email"
                  type="email"
                  value={profileForm.email}
                  onChange={(e) => setProfileForm((p) => ({ ...p, email: e.target.value }))}
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="prof-veh" className="mb-1 block text-xs font-semibold text-slate-700">
                  Vehicle Registration / Model
                </label>
                <input
                  id="prof-veh"
                  type="text"
                  value={profileForm.vehicle_info}
                  onChange={(e) => setProfileForm((p) => ({ ...p, vehicle_info: e.target.value }))}
                  placeholder="GJ-01-RK-2026"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="prof-blood" className="mb-1 block text-xs font-semibold text-slate-700">
                  Blood Group (Medical Reference)
                </label>
                <input
                  id="prof-blood"
                  type="text"
                  value={profileForm.blood_group}
                  onChange={(e) => setProfileForm((p) => ({ ...p, blood_group: e.target.value }))}
                  placeholder="O+"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            {/* Permissions */}
            <fieldset className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <legend className="px-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                Location-Sharing &amp; SMS Permissions
              </legend>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
                <span>Live GPS Location Sharing (for 100m pothole radar &amp; Shield)</span>
                <input
                  type="checkbox"
                  checked={profileForm.location_sharing_enabled}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, location_sharing_enabled: e.target.checked }))
                  }
                  className="h-5 w-5 accent-blue-600"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
                <span>Automated Emergency SMS &amp; Verification Code Alerts</span>
                <input
                  type="checkbox"
                  checked={profileForm.sms_permission_enabled}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, sms_permission_enabled: e.target.checked }))
                  }
                  className="h-5 w-5 accent-blue-600"
                />
              </label>
            </fieldset>

            {/* Separate Section: Emergency Contact Details */}
            <fieldset className="space-y-4 rounded-2xl border border-red-200 bg-red-50/60 p-5">
              <legend className="px-2 text-xs font-bold uppercase tracking-wider text-red-700">
                Emergency Contact Details (Alerted on Accident)
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="pec-name" className="mb-1 block text-xs font-semibold text-slate-800">
                    Primary Contact Name
                  </label>
                  <input
                    id="pec-name"
                    type="text"
                    required
                    value={contactForm.primary_name}
                    onChange={(e) => setContactForm((c) => ({ ...c, primary_name: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pec-phone" className="mb-1 block text-xs font-semibold text-slate-800">
                    Primary Contact Mobile
                  </label>
                  <input
                    id="pec-phone"
                    type="tel"
                    required
                    value={contactForm.primary_phone}
                    onChange={(e) => setContactForm((c) => ({ ...c, primary_phone: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pec-rel" className="mb-1 block text-xs font-semibold text-slate-800">
                    Relationship
                  </label>
                  <input
                    id="pec-rel"
                    type="text"
                    value={contactForm.primary_relation}
                    onChange={(e) => setContactForm((c) => ({ ...c, primary_relation: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="pec-sec-name" className="mb-1 block text-xs font-semibold text-slate-800">
                    Secondary Contact Name (Optional)
                  </label>
                  <input
                    id="pec-sec-name"
                    type="text"
                    value={contactForm.secondary_name || ''}
                    onChange={(e) => setContactForm((c) => ({ ...c, secondary_name: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pec-sec-phone" className="mb-1 block text-xs font-semibold text-slate-800">
                    Secondary Contact Phone
                  </label>
                  <input
                    id="pec-sec-phone"
                    type="tel"
                    value={contactForm.secondary_phone || ''}
                    onChange={(e) => setContactForm((c) => ({ ...c, secondary_phone: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={savingProfile}
              className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {savingProfile ? 'Saving...' : 'Save Driver Profile & Emergency Contacts'}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // ==================== VIEW 3: REPORT POTHOLES TO GOVERNMENT ====================
  if (activeSection === 'report') {
    return (
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="glass-panel-strong overflow-hidden rounded-3xl lg:col-span-6">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="text-xs font-bold text-slate-700">
                Tap map to pin pothole location for Government complaint
              </span>
              <button
                type="button"
                onClick={() =>
                  setReportForm((p) => ({
                    ...p,
                    latitude: Number(telemetry.location.lat.toFixed(6)),
                    longitude: Number(telemetry.location.lng.toFixed(6)),
                  }))
                }
                className="flex min-h-9 cursor-pointer items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white"
              >
                <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                Use My GPS
              </button>
            </div>
            <div className="h-[260px] w-full sm:h-[380px]">
              <LeafletMap
                center={[reportForm.latitude, reportForm.longitude]}
                zoom={15}
                potholes={potholes}
                interactiveAddMode={true}
                draftPin={{ lat: reportForm.latitude, lng: reportForm.longitude }}
                onMapClick={(lat, lng) => setReportForm((p) => ({ ...p, latitude: lat, longitude: lng }))}
              />
            </div>
          </div>

          <div className="glass-panel-strong rounded-3xl p-5 lg:col-span-6">
            <h1 className="text-lg font-bold text-slate-900">Report Pothole to Government Admin</h1>
            <p className="mt-0.5 text-xs text-slate-600">
              Submitted issues go straight to the Government Admin Complaints &amp; Issues dashboard.
            </p>

            <form onSubmit={handleSubmitComplaint} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="rep-title" className="mb-1 block text-xs font-semibold text-slate-700">
                  Issue Title <span className="text-red-600">*</span>
                </label>
                <input
                  id="rep-title"
                  type="text"
                  required
                  value={reportForm.title}
                  onChange={(e) => setReportForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g., Waterlogged pothole near Bus Stop"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="rep-road" className="mb-1 block text-xs font-semibold text-slate-700">
                    Road / Landmark
                  </label>
                  <input
                    id="rep-road"
                    type="text"
                    value={reportForm.road_name}
                    onChange={(e) => setReportForm((p) => ({ ...p, road_name: e.target.value }))}
                    placeholder="e.g., SG Highway Service Road"
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="rep-sev" className="mb-1 block text-xs font-semibold text-slate-700">
                    Severity
                  </label>
                  <select
                    id="rep-sev"
                    value={reportForm.severity}
                    onChange={(e) => setReportForm((p) => ({ ...p, severity: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="low">Low</option>
                    <option value="moderate">Moderate</option>
                    <option value="severe">Severe</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rep-lat" className="mb-1 block text-xs font-semibold text-slate-700">
                    Latitude
                  </label>
                  <input
                    id="rep-lat"
                    type="number"
                    step="0.000001"
                    value={reportForm.latitude}
                    onChange={(e) => setReportForm((p) => ({ ...p, latitude: Number(e.target.value) }))}
                    className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="rep-lng" className="mb-1 block text-xs font-semibold text-slate-700">
                    Longitude
                  </label>
                  <input
                    id="rep-lng"
                    type="number"
                    step="0.000001"
                    value={reportForm.longitude}
                    onChange={(e) => setReportForm((p) => ({ ...p, longitude: Number(e.target.value) }))}
                    className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="rep-desc" className="mb-1 block text-xs font-semibold text-slate-700">
                  Description / Hazard Notes
                </label>
                <textarea
                  id="rep-desc"
                  rows={2}
                  value={reportForm.description}
                  onChange={(e) => setReportForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Describe depth, lane blockage, or traffic risk..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submittingReport}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {submittingReport ? 'Submitting Complaint...' : 'Submit Pothole Report to Government'}
              </button>
            </form>
          </div>
        </div>

        {/* Driver Complaint History */}
        <div className="glass-panel-strong rounded-3xl p-5">
          <h2 className="text-base font-bold text-slate-900">
            Recent Driver Complaints ({myComplaints.length})
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {myComplaints.slice(0, 6).map((c) => {
              const statusMeta = STATUS_META[c.status] || STATUS_META.active;
              return (
                <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900">{c.title}</p>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.bgClass}`}>
                      {statusMeta.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{c.road_name}</p>
                </div>
              );
            })}
          </div>
        </div>
      </main>
    );
  }

  // ==================== VIEW 4: SHIELD (MUTUAL EMERGENCY & VERIFICATION CODE) ====================
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="glass-panel-strong rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-600 text-white">
              <Shield className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Shield — Emergency Contact &amp; Location Verification
              </h1>
              <p className="text-xs text-slate-600">
                Mutually link emergency contacts, look up shared coordinates, and verify incident codes to notify Emergency Services.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCreateShieldTestIncident}
            className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-50 px-3.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
          >
            <ShieldAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />
            Generate Test Alert Code
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left: Enter Verification Code & Share with Emergency Services */}
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <KeyRound className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              Verify Incident Code &amp; Alert Emergency Services
            </h2>
            <p className="text-xs text-slate-600">
              When an incident occurs, the registered emergency contact receives a unique 4-digit verification code.
              Entering it here shares the exact incident location with nearby Emergency Services.
            </p>

            {activeIncidents.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <p className="font-bold">Active Alert Codes Ready for Verification:</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {activeIncidents.slice(0, 4).map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => setShieldCodeInput(ev.verification_code)}
                      className="font-mono cursor-pointer rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 hover:bg-amber-100"
                    >
                      {ev.driver_name}: {ev.verification_code} {ev.shield_verified ? '✓' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleVerifyShieldCode} className="space-y-3">
              <div>
                <label htmlFor="sh-code" className="mb-1 block text-xs font-semibold text-slate-700">
                  Unique Verification Code
                </label>
                <input
                  id="sh-code"
                  type="text"
                  inputMode="numeric"
                  required
                  value={shieldCodeInput}
                  onChange={(e) => setShieldCodeInput(e.target.value)}
                  placeholder="Enter 4-digit code (e.g., 4829)"
                  className="font-mono min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-lg font-bold tracking-widest"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sh-lat" className="mb-1 block text-xs font-semibold text-slate-700">
                    Protected Person Latitude
                  </label>
                  <input
                    id="sh-lat"
                    type="number"
                    step="0.000001"
                    value={coordLookup.lat}
                    onChange={(e) => setCoordLookup((c) => ({ ...c, lat: e.target.value }))}
                    className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="sh-lng" className="mb-1 block text-xs font-semibold text-slate-700">
                    Protected Person Longitude
                  </label>
                  <input
                    id="sh-lng"
                    type="number"
                    step="0.000001"
                    value={coordLookup.lng}
                    onChange={(e) => setCoordLookup((c) => ({ ...c, lng: e.target.value }))}
                    className="font-mono min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white hover:bg-indigo-700"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Verify Code &amp; Share Location with Emergency Services
              </button>
            </form>

            {shieldVerifiedResult && (
              <div className="rounded-xl border border-emerald-400 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                <p className="flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  Location Shared with Nearby Emergency Services!
                </p>
                <p className="mt-1">
                  Incident #{String(shieldVerifiedResult.id).slice(0, 8)} verified at{' '}
                  <span className="font-mono">
                    {Number(shieldVerifiedResult.latitude).toFixed(5)},{' '}
                    {Number(shieldVerifiedResult.longitude).toFixed(5)}
                  </span>
                  .
                </p>
              </div>
            )}
          </div>

          {/* Right: Mutual Contacts + Live Coordinate Map */}
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700">
                Shared Coordinates Map Preview ({coordLookup.lat}, {coordLookup.lng})
              </div>
              <div className="h-56 w-full">
                <LeafletMap
                  center={[Number(coordLookup.lat) || 23.0225, Number(coordLookup.lng) || 72.5714]}
                  zoom={15}
                  draftPin={{
                    lat: Number(coordLookup.lat) || 23.0225,
                    lng: Number(coordLookup.lng) || 72.5714,
                  }}
                  accidentMarkers={activeIncidents}
                />
              </div>
            </div>

            <form onSubmit={handleAddShieldContact} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-bold text-slate-900">Add Mutual Shield Emergency Contact</h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="Contact Name"
                  value={shieldContactForm.contact_name}
                  onChange={(e) => setShieldContactForm((f) => ({ ...f, contact_name: e.target.value }))}
                  className="min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
                />
                <input
                  type="tel"
                  required
                  placeholder="Contact Mobile"
                  value={shieldContactForm.contact_phone}
                  onChange={(e) => setShieldContactForm((f) => ({ ...f, contact_phone: e.target.value }))}
                  className="min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Link Mutual Shield Contact
              </button>

              {shieldLinks.length > 0 && (
                <ul className="space-y-1.5 pt-2">
                  {shieldLinks.slice(0, 4).map((l) => (
                    <li
                      key={l.id}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-slate-800">{l.contact_name}</span>
                      <span className="font-mono text-slate-600">{l.contact_phone}</span>
                    </li>
                  ))}
                </ul>
              )}
            </form>
          </div>
        </div>
      </div>
    </main>
  );
}
