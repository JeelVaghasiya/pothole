import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  CornerUpRight,
  Crosshair,
  Flag,
  Gauge,
  Globe,
  KeyRound,
  LocateFixed,
  Map as MapIcon,
  Moon,
  Mountain,
  Plus,
  Play,
  Radar,
  Save,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Smartphone,
  Square,
  UserCircle,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import LeafletMap from './LeafletMap';
import PlaceSearchBox from './PlaceSearchBox';
import AccidentSosDialog from './AccidentSosDialog';
import { useDriverTelemetry } from '../hooks/useDriverTelemetry';
import { requestCurrentGps } from '../lib/gps';
import {
  fetchDrivingRoute,
  findHazardsAlongRoute,
  formatDuration,
  reverseGeocodeLabel,
} from '../lib/routing';
import {
  createPothole,
  DEFAULT_SETTINGS,
  EMPTY_CONTACT,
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
  const [contact, setContact] = useState(EMPTY_CONTACT);

  const [mapTheme, setMapTheme] = useState('light');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [selectedPothole, setSelectedPothole] = useState(null);
  const [flyToTarget, setFlyToTarget] = useState(null);

  const [pickDestinationMode, setPickDestinationMode] = useState(false);
  const [destination, setDestination] = useState(null);
  const [activeRoute, setActiveRoute] = useState(null);
  const [routingBusy, setRoutingBusy] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);

  const [sosDialogOpen, setSosDialogOpen] = useState(false);
  const [accidentContext, setAccidentContext] = useState(null);

  const [profileForm, setProfileForm] = useState({
    full_name: session?.full_name || '',
    email: session?.email || '',
    phone: session?.phone || '',
    vehicle_info: session?.vehicle_info || '',
    blood_group: session?.blood_group || '',
    location_sharing_enabled: session?.location_sharing_enabled ?? true,
    sms_permission_enabled: session?.sms_permission_enabled ?? true,
  });
  const [contactForm, setContactForm] = useState(EMPTY_CONTACT);
  const [savingProfile, setSavingProfile] = useState(false);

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

  const [shieldContactForm, setShieldContactForm] = useState({
    contact_name: '',
    contact_phone: '',
    shared_lat: '',
    shared_lng: '',
  });
  const [coordLookup, setCoordLookup] = useState({ lat: '23.023800', lng: '72.572900', label: 'Protected Contact' });
  const [shieldCodeInput, setShieldCodeInput] = useState('');
  const [shieldVerifiedResult, setShieldVerifiedResult] = useState(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [reportFlyTarget, setReportFlyTarget] = useState(null);
  const [shieldFlyTarget, setShieldFlyTarget] = useState(null);

  const lastSpokenRef = React.useRef({ id: null, time: 0 });
  const shieldCoordTouchedRef = React.useRef(false);

  const loadAll = useCallback(async () => {
    try {
      const [ph, acc, cfg, ec, links] = await Promise.all([
        fetchPotholes(),
        fetchAccidents(),
        getSystemSettings(),
        getEmergencyContact(session?.account_key),
        fetchShieldLinks(session?.account_key),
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
  }, [pushToast, session?.account_key]);

  useEffect(() => {
    setProfileForm({
      full_name: session?.full_name || '',
      email: session?.email || '',
      phone: session?.phone || '',
      vehicle_info: session?.vehicle_info || '',
      blood_group: session?.blood_group || '',
      location_sharing_enabled: session?.location_sharing_enabled ?? true,
      sms_permission_enabled: session?.sms_permission_enabled ?? true,
    });
  }, [session?.account_key, session?.full_name, session?.phone, session?.vehicle_info, session?.blood_group]);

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

  useEffect(() => {
    if (activeSection === 'report') {
      const lat = Number(telemetry.location.lat.toFixed(6));
      const lng = Number(telemetry.location.lng.toFixed(6));
      setReportForm((prev) => ({
        ...prev,
        latitude: lat,
        longitude: lng,
      }));
      setReportFlyTarget({ lat, lng, zoom: 16, ts: Date.now() });
    }
  }, [activeSection === 'report']);

  useEffect(() => {
    if (telemetry.gpsStatus === 'live' && !shieldCoordTouchedRef.current) {
      setCoordLookup((c) => ({
        ...c,
        lat: telemetry.location.lat.toFixed(6),
        lng: telemetry.location.lng.toFixed(6),
      }));
    }
  }, [telemetry.gpsStatus, telemetry.location.lat, telemetry.location.lng]);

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

  const { within100m, surroundingCount, primaryHazard, shouldReduceSpeed } = hazardEval;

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
      const targetName = contact.primary_name?.trim() || 'Emergency Helpline';
      const targetPhone = contact.primary_phone?.trim() || '112';
      const saved = await reportAccident({
        latitude: ctx.lat,
        longitude: ctx.lng,
        impact_g_force: ctx.impactGForce,
        speed_before_kmh: ctx.speedBeforeKmh,
        detection_source: ctx.detectionSource,
        status: 'active_sos',
        emergency_contact_name: targetName,
        emergency_contact_phone: targetPhone,
        emergency_contact_email: contact.primary_email || '',
        driver_name: session?.full_name || contact.driver_name || 'Driver',
        dispatch_notes: 'Triggered by RoadKavachIndia impact detection.',
      });
      await loadAll();
      pushToast({
        type: 'error',
        title: `SOS Dispatched (Code: ${saved.verification_code})`,
        message: `${targetName} (${targetPhone}) and Emergency Services notified.`,
      });
      return saved;
    } catch (err) {
      pushToast({ type: 'error', title: 'SOS Log Error', message: err?.message });
      return null;
    }
  };

  const planRouteToDestination = async (destObj) => {
    setDestination(destObj);
    setRoutingBusy(true);
    setStepsOpen(false);
    try {
      const route = await fetchDrivingRoute(telemetry.location, destObj);
      if (route) {
        const hazards = findHazardsAlongRoute(route.coords, potholes, 65);
        setActiveRoute({ ...route, hazards, fitKey: Date.now() });
        pushToast({
          type: hazards.length > 0 ? 'warning' : 'success',
          title: `Route: ${destObj.label || 'Destination'}`,
          message: `${formatDistance(route.distanceM)} · ${formatDuration(route.durationSec)}${
            hazards.length > 0 ? ` · ${hazards.length} hazard(s) on route` : ''
          }`,
        });
      }
    } finally {
      setRoutingBusy(false);
    }
  };

  const clearDestinationAndRoute = () => {
    setDestination(null);
    setActiveRoute(null);
    setStepsOpen(false);
  };

  const handleSelectMapDestination = async (lat, lng) => {
    setPickDestinationMode(false);
    const label = (await reverseGeocodeLabel(lat, lng)) || `Destination (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
    await planRouteToDestination({ lat, lng, label });
  };

  const handleSaveProfileAndContacts = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const updatedSession = await updateCurrentUserProfile(profileForm);
      onSessionUpdate?.(updatedSession);
      const savedEc = await saveEmergencyContact(
        {
          ...contactForm,
          driver_name: profileForm.full_name || contactForm.driver_name,
        },
        session?.account_key
      );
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
    try {
      const saved = await saveShieldLink(
        {
          owner_name: session?.full_name || 'Driver',
          owner_phone: session?.phone || '',
          ...shieldContactForm,
        },
        session?.account_key
      );
      setShieldLinks((prev) => [saved, ...prev]);
      setShieldContactForm({ contact_name: '', contact_phone: '', shared_lat: '', shared_lng: '' });
      pushToast({
        type: 'success',
        title: 'Mutual Shield Contact Added',
        message: `${saved.contact_name} can now verify your alerts and share coordinates.`,
      });
    } catch (err) {
      pushToast({ type: 'error', title: 'Save Failed', message: err?.message });
    }
  };

  const handleRequestReportGps = async () => {
    setLocatingGps(true);
    try {
      const gps = await requestCurrentGps();
      telemetry.setLocation((prev) => ({
        ...prev,
        lat: gps.lat,
        lng: gps.lng,
        accuracy: gps.accuracy,
        source: 'gps',
        timestamp: Date.now(),
      }));
      setReportForm((p) => ({
        ...p,
        latitude: gps.lat,
        longitude: gps.lng,
      }));
      setReportFlyTarget({ lat: gps.lat, lng: gps.lng, zoom: 17, ts: Date.now() });
      pushToast({
        type: 'success',
        title: 'GPS Location Locked',
        message: `${gps.lat}, ${gps.lng} (±${gps.accuracy}m)`,
      });
    } catch (err) {
      pushToast({
        type: 'warning',
        title: 'GPS Unavailable',
        message: err?.message || 'Tap or drag the map pin manually.',
      });
    } finally {
      setLocatingGps(false);
    }
  };

  const handleRequestShieldGps = async () => {
    setLocatingGps(true);
    try {
      const gps = await requestCurrentGps();
      shieldCoordTouchedRef.current = true;
      setCoordLookup((c) => ({
        ...c,
        lat: gps.lat.toFixed(6),
        lng: gps.lng.toFixed(6),
      }));
      setShieldFlyTarget({ lat: gps.lat, lng: gps.lng, zoom: 16, ts: Date.now() });
      pushToast({
        type: 'success',
        title: 'Shield GPS Centered',
        message: `${gps.lat}, ${gps.lng}`,
      });
    } catch (err) {
      pushToast({
        type: 'warning',
        title: 'GPS Unavailable',
        message: err?.message || 'Tap the map or enter coordinates manually.',
      });
    } finally {
      setLocatingGps(false);
    }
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
    try {
      const saved = await reportAccident({
        latitude: Number(coordLookup.lat) || telemetry.location.lat,
        longitude: Number(coordLookup.lng) || telemetry.location.lng,
        impact_g_force: 4.1,
        speed_before_kmh: 44,
        detection_source: 'simulation',
        status: 'active_sos',
        emergency_contact_name: contact.primary_name?.trim() || 'Emergency Helpline',
        emergency_contact_phone: contact.primary_phone?.trim() || '112',
        driver_name: session?.full_name || 'Driver',
        dispatch_notes: 'Shield emergency location alert.',
      });
      await loadAll();
      setShieldCodeInput(saved.verification_code);
      pushToast({
        type: 'warning',
        title: `Alert Code Sent: ${saved.verification_code}`,
        message: 'Enter this code below to unlock & share location with Emergency Services.',
      });
    } catch (err) {
      pushToast({ type: 'error', title: 'Alert Error', message: err?.message });
    }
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
          routeCoords={activeRoute?.coords || null}
          fitRouteKey={activeRoute?.fitKey || null}
          show100mRing={true}
          flyToTarget={flyToTarget}
        />

        {/* Top Floating Google Maps-Style Search, Radar Counter & Route Controls */}
        <div
          data-hud-top
          className="pointer-events-none fixed top-[68px] right-2.5 left-2.5 z-20 flex flex-col gap-1.5 sm:top-20 sm:right-4 sm:left-4 sm:gap-2"
        >
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between">
            {/* Place Search Bar */}
            <div className="pointer-events-auto w-full lg:max-w-md">
              <PlaceSearchBox
                compact={true}
                userCoords={telemetry.location}
                potholes={potholes}
                selectedLabel={destination?.label || ''}
                onSelectPlace={(place) =>
                  planRouteToDestination({
                    lat: place.lat,
                    lng: place.lng,
                    label: place.name,
                  })
                }
                onClear={clearDestinationAndRoute}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5 lg:justify-end">
              {/* Neutral HUD Telemetry Counter */}
              <div className="glass-panel pointer-events-auto flex items-center gap-2 rounded-2xl px-2.5 py-1.5 sm:gap-3 sm:px-3.5 sm:py-2">
                <div className="flex items-center gap-1.5">
                  <Radar className="h-3.5 w-3.5 text-accent-text sm:h-4 sm:w-4" aria-hidden="true" />
                  <div>
                    <p className="text-[8px] font-bold uppercase tracking-wider text-text-muted sm:text-[10px]">
                      Within 100m Range
                    </p>
                    <p className="font-mono text-[11px] font-extrabold text-danger-text sm:text-xs">
                      {within100m.length} pothole{within100m.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
                <div className="h-5 w-px bg-separator sm:h-6" />
                <div>
                  <p className="text-[8px] font-bold uppercase tracking-wider text-text-muted sm:text-[10px]">
                    Surrounding Area
                  </p>
                  <p className="font-mono text-[11px] font-extrabold text-text-primary sm:text-xs">
                    {surroundingCount} detected
                  </p>
                </div>
              </div>

              {/* Layer & Tap-Destination Controls */}
              <div className="glass-panel pointer-events-auto flex items-center gap-1 rounded-2xl p-1">
                <button
                  type="button"
                  onClick={() => setPickDestinationMode((v) => !v)}
                  aria-pressed={pickDestinationMode}
                  aria-label="Tap map to select destination"
                  className={`flex h-8 cursor-pointer items-center gap-1 rounded-xl px-2 text-[11px] font-semibold transition-colors sm:h-9 sm:px-2.5 sm:text-xs ${
                    pickDestinationMode
                      ? 'bg-accent-solid text-text-on-accent'
                      : 'text-text-primary hover:bg-bg-sunken'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{pickDestinationMode ? 'Tap Map...' : 'Pin Dest'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSoundEnabled((v) => !v)}
                  aria-pressed={soundEnabled}
                  aria-label={soundEnabled ? 'Mute voice alerts' : 'Enable voice alerts'}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-text-primary hover:bg-bg-sunken sm:h-9 sm:w-9"
                >
                  {soundEnabled ? (
                    <Volume2 className="h-4 w-4 text-accent-text" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-text-muted" aria-hidden="true" />
                  )}
                </button>

                <div role="group" aria-label="Map layer" className="flex items-center rounded-xl bg-bg-sunken p-0.5">
                  {[
                    { id: 'light', label: 'Map', Icon: MapIcon },
                    { id: 'satellite', label: 'Satellite', Icon: Globe },
                    { id: 'terrain', label: 'Terrain', Icon: Mountain },
                    { id: 'dark', label: 'Night', Icon: Moon },
                  ].map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMapTheme(id)}
                      aria-pressed={mapTheme === id}
                      aria-label={`Switch to ${label} view`}
                      className={`flex h-7 cursor-pointer items-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold sm:h-8 sm:px-2 sm:text-xs ${
                        mapTheme === id
                          ? 'bg-bg-surface text-accent-text shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden md:inline">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Turn-by-Turn Navigation Bar when Route is Active */}
          {(activeRoute || routingBusy) && destination && (
            <div className="pointer-events-auto mx-auto w-full max-w-2xl rounded-2xl border border-border-dark-subtle bg-bg-dark px-3.5 py-2.5 text-text-inverse shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-solid text-text-on-accent">
                    <CornerUpRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold sm:text-sm">
                      {routingBusy
                        ? 'Calculating street route...'
                        : activeRoute?.steps?.[0]?.instruction || `Route to ${destination.label}`}
                    </p>
                    {activeRoute && (
                      <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-text-inverse-muted">
                        <span className="font-mono font-bold text-accent-on-dark">
                          {formatDuration(activeRoute.durationSec)} ({formatDistance(activeRoute.distanceM)})
                        </span>
                        {activeRoute.hazards?.length > 0 && (
                          <span className="rounded-full bg-danger-solid px-1.5 py-0.2 text-[10px] font-bold text-text-on-danger">
                            {activeRoute.hazards.length} hazard{activeRoute.hazards.length === 1 ? '' : 's'} on route
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {activeRoute?.steps?.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setStepsOpen((v) => !v)}
                      aria-expanded={stepsOpen}
                      className="flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-border-dark bg-bg-dark-raised px-2 text-[11px] font-semibold text-text-inverse hover:bg-accent-solid"
                    >
                      <span>Steps</span>
                      {stepsOpen ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={clearDestinationAndRoute}
                    aria-label="Clear selected destination"
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-border-dark bg-bg-dark-raised text-text-inverse-muted hover:text-text-inverse"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {stepsOpen && activeRoute?.steps?.length > 0 && (
                <ol className="mt-2 max-h-36 space-y-1.5 overflow-y-auto border-t border-border-dark-subtle pt-2 text-xs">
                  {activeRoute.steps.map((st, idx) => (
                    <li
                      key={`${st.instruction}-${idx}`}
                      className="flex items-center justify-between gap-2 text-text-inverse-muted"
                    >
                      <span className="truncate">
                        {idx + 1}. {st.instruction}
                      </span>
                      <span className="font-mono shrink-0 text-[11px] text-accent-on-dark">
                        {st.distanceM > 0 ? formatDistance(st.distanceM) : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {/* Hazard Alert Banner (Measured WCAG AA semantic status tokens) */}
          {primaryHazard && (
            <div
              role="alert"
              className={`pointer-events-auto mx-auto w-full max-w-2xl rounded-2xl border px-3 py-2.5 shadow-xl sm:px-4 sm:py-3 ${
                shouldReduceSpeed
                  ? 'border-danger-solid bg-danger-solid text-text-on-danger'
                  : 'border-warning-border bg-warning-subtle text-warning-text'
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
                      <span
                        className={`font-mono rounded-full px-2 py-0.5 text-[11px] font-bold sm:text-xs ${
                          shouldReduceSpeed
                            ? 'bg-bg-dark-sunken/30 text-text-on-danger'
                            : 'bg-warning-solid text-text-on-warning'
                        }`}
                      >
                        {formatDistance(primaryHazard.distanceM)}
                      </span>
                      {primaryHazard.distanceM <= 100 && (
                        <span className="rounded-full bg-bg-surface px-1.5 py-0.5 text-[9px] font-extrabold text-danger-text sm:text-[10px]">
                          INSIDE 100M
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs font-bold sm:text-sm">{primaryHazard.title}</p>
                    <p className="truncate text-[11px] opacity-90 sm:text-xs">{primaryHazard.road_name}</p>
                  </div>
                </div>

                <div
                  className={`flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1 sm:gap-2 sm:px-3 sm:py-1.5 ${
                    shouldReduceSpeed
                      ? 'bg-bg-dark-sunken/30 text-text-on-danger'
                      : 'bg-bg-surface text-text-primary border border-warning-border'
                  }`}
                >
                  <div className="text-center">
                    <p className="text-[9px] uppercase opacity-75 sm:text-[10px]">Speed</p>
                    <p className="font-mono text-sm font-extrabold sm:text-base">{Math.round(telemetry.location.speedKmh)}</p>
                  </div>
                  <span className="text-xs">→</span>
                  <div className="text-center">
                    <p className="text-[9px] uppercase opacity-75 sm:text-[10px]">Max</p>
                    <p className="font-mono text-sm font-extrabold sm:text-base">
                      {primaryHazard.recommendedSpeed}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Driver Navigation & SOS Dock (One Primary Accent + One Danger SOS; peers neutral) */}
        <div
          data-hud-bottom
          className="pointer-events-none fixed right-2.5 bottom-2.5 left-2.5 z-20 pb-[env(safe-area-inset-bottom)] sm:right-4 sm:bottom-4 sm:left-4"
        >
          <div className="glass-panel pointer-events-auto mx-auto flex w-full max-w-6xl flex-col gap-2.5 rounded-2xl p-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:rounded-3xl sm:px-5 sm:py-3">
            <div className="flex items-center justify-between gap-3 sm:justify-start sm:gap-4">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-bg-dark text-text-inverse sm:h-11 sm:w-11 sm:rounded-2xl">
                  <Gauge className="h-4 w-4 text-accent-on-dark sm:h-5 sm:w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[9px] font-bold uppercase text-text-muted sm:text-[10px]">Speed</p>
                  <p className="font-mono text-base font-extrabold leading-none text-text-primary sm:text-xl">
                    {Math.round(telemetry.location.speedKmh)}{' '}
                    <span className="text-[10px] font-normal text-text-secondary sm:text-xs">km/h</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <Activity className="h-4 w-4 text-success-text" aria-hidden="true" />
                  <div>
                    <p className="text-[9px] font-bold uppercase text-text-muted sm:text-[10px]">Crash / Shake</p>
                    <p className="font-mono text-[11px] font-bold text-text-primary sm:text-xs">
                      {telemetry.currentGForce}G
                    </p>
                  </div>
                </div>

                {telemetry.motionPermission === 'prompt-required' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await telemetry.requestMotionPermission();
                      pushToast({
                        type: ok ? 'success' : 'warning',
                        title: ok ? 'Shake SOS Active' : 'Motion Permission Needed',
                        message: ok
                          ? 'Brisk phone shake will trigger emergency SOS.'
                          : 'Allow Motion & Orientation in browser settings.',
                      });
                    }}
                    className="flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-warning-border bg-warning-subtle px-2 text-[10px] font-bold text-warning-text"
                  >
                    <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                    Enable Shake
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      telemetry.setShakeEnabled((v) => !v);
                      pushToast({
                        type: 'info',
                        title: !telemetry.shakeEnabled ? 'Shake SOS Enabled' : 'Shake SOS Paused',
                        message: !telemetry.shakeEnabled
                          ? 'Shaking your phone twice quickly triggers SOS.'
                          : 'Manual SOS and Crash Sensor remain active.',
                      });
                    }}
                    aria-pressed={telemetry.shakeEnabled}
                    className={`flex h-8 cursor-pointer items-center gap-1 rounded-xl border px-2 text-[10px] font-bold transition-colors ${
                      telemetry.shakeEnabled
                        ? 'border-success-border bg-success-subtle text-success-text'
                        : 'border-border-default bg-bg-sunken text-text-muted'
                    }`}
                  >
                    <Smartphone className="h-3 w-3" aria-hidden="true" />
                    <span>Shake: {telemetry.shakeEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                )}
              </div>

              {telemetry.isSimulating && (
                <div className="flex items-center gap-1.5 rounded-xl border border-accent-border bg-accent-subtle px-2 py-1">
                  <label htmlFor="rk-sim-spd" className="text-[11px] font-semibold text-accent-text">
                    Sim:
                  </label>
                  <input
                    id="rk-sim-spd"
                    type="range"
                    min={10}
                    max={75}
                    value={telemetry.simSpeedKmh}
                    onChange={(e) => telemetry.setSimSpeedKmh(Number(e.target.value))}
                    className="w-14 accent-accent-solid sm:w-20"
                  />
                  <span className="font-mono text-[11px] font-bold text-accent-text">{telemetry.simSpeedKmh}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:justify-end sm:gap-2">
              {!destination && (
                <button
                  type="button"
                  onClick={() => {
                    const quickDest = offsetCoordinate(telemetry.location.lat, telemetry.location.lng, 650, 28);
                    planRouteToDestination({ ...quickDest, label: 'Quick Route (650m Ahead)' });
                  }}
                  className="flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl border border-border-default bg-bg-surface px-2 text-[11px] font-semibold whitespace-nowrap text-text-primary hover:bg-bg-sunken sm:h-11 sm:px-3 sm:text-xs"
                >
                  <Flag className="h-3.5 w-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
                  <span>Quick Dest</span>
                </button>
              )}

              <button
                type="button"
                onClick={async () => {
                  const res = await telemetry.recenterToGps();
                  setFlyToTarget({
                    lat: res.lat,
                    lng: res.lng,
                    zoom: 16,
                    ts: Date.now(),
                  });
                  if (!res.ok && res.error) {
                    pushToast({
                      type: 'warning',
                      title: 'GPS Unavailable',
                      message: res.error,
                    });
                  }
                }}
                aria-label="Recenter map to GPS"
                className="flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl border border-border-default bg-bg-surface px-2 text-[11px] font-semibold whitespace-nowrap text-text-primary hover:bg-bg-sunken sm:h-11 sm:px-3 sm:text-xs"
              >
                {telemetry.followUser ? (
                  <LocateFixed className="h-3.5 w-3.5 shrink-0 text-accent-text" aria-hidden="true" />
                ) : (
                  <Compass className="h-3.5 w-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
                )}
                <span>Recenter</span>
              </button>

              {!telemetry.isSimulating ? (
                <button
                  type="button"
                  onClick={() =>
                    telemetry.startSimulation(potholes, destination, activeRoute?.coords || null)
                  }
                  className={`${
                    destination ? 'col-span-2 sm:col-span-1' : ''
                  } flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl bg-accent-solid px-2.5 text-[11px] font-bold whitespace-nowrap text-text-on-accent shadow-sm hover:bg-accent-solid-hover sm:h-11 sm:px-3.5 sm:text-xs`}
                >
                  <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{destination ? 'Start Navigation' : 'Simulate Drive'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={telemetry.stopSimulation}
                  className={`${
                    destination ? 'col-span-2 sm:col-span-1' : ''
                  } flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl bg-bg-dark px-2.5 text-[11px] font-bold whitespace-nowrap text-text-inverse sm:h-11 sm:px-3.5 sm:text-xs`}
                >
                  <Square className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
                className="flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl border border-border-default bg-bg-surface px-2.5 text-[11px] font-semibold whitespace-nowrap text-text-primary hover:bg-bg-sunken sm:h-11 sm:px-3 sm:text-xs"
              >
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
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
                className="col-span-2 flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl bg-danger-solid px-3 text-[11px] font-bold whitespace-nowrap text-text-on-danger hover:bg-danger-solid-hover sm:col-span-1 sm:h-11 sm:px-4 sm:text-xs"
              >
                <Siren className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
          <div className="flex items-center gap-3 border-b border-separator pb-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-solid text-text-on-accent">
              <UserCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold text-text-primary">Driver Profile &amp; Permissions</h1>
          </div>

          <form onSubmit={handleSaveProfileAndContacts} className="mt-5 space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-name" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Driver Full Name
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  value={profileForm.full_name}
                  onChange={(e) => setProfileForm((p) => ({ ...p, full_name: e.target.value }))}
                  className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-text-primary"
                />
              </div>
              <div>
                <label htmlFor="prof-phone" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Registered Mobile Number
                </label>
                <input
                  id="prof-phone"
                  type="tel"
                  required
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                  className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-text-primary"
                />
              </div>
              <div>
                <label htmlFor="prof-email" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Registered Email (Login ID)
                </label>
                <input
                  id="prof-email"
                  type="email"
                  readOnly
                  value={profileForm.email}
                  className="min-h-11 w-full rounded-xl border border-border-subtle bg-bg-sunken px-3.5 py-2 text-sm text-text-muted"
                />
              </div>
              <div>
                <label htmlFor="prof-veh" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Vehicle Registration / Model
                </label>
                <input
                  id="prof-veh"
                  type="text"
                  value={profileForm.vehicle_info}
                  onChange={(e) => setProfileForm((p) => ({ ...p, vehicle_info: e.target.value }))}
                  placeholder="GJ-01-RK-2026"
                  className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-text-primary"
                />
              </div>
              <div>
                <label htmlFor="prof-blood" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Blood Group
                </label>
                <input
                  id="prof-blood"
                  type="text"
                  value={profileForm.blood_group}
                  onChange={(e) => setProfileForm((p) => ({ ...p, blood_group: e.target.value }))}
                  placeholder="O+"
                  className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-text-primary"
                />
              </div>
            </div>

            <fieldset className="space-y-2.5 rounded-2xl border border-border-subtle bg-bg-sunken p-4">
              <legend className="px-2 text-xs font-bold uppercase tracking-wider text-text-secondary">
                Location-Sharing &amp; SMS Permissions
              </legend>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-text-primary">
                <span>Live GPS Location Sharing (100m pothole radar &amp; Shield)</span>
                <input
                  type="checkbox"
                  checked={profileForm.location_sharing_enabled}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, location_sharing_enabled: e.target.checked }))
                  }
                  className="h-5 w-5 accent-accent-solid"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-text-primary">
                <span>Automated Emergency SMS &amp; Verification Code Alerts</span>
                <input
                  type="checkbox"
                  checked={profileForm.sms_permission_enabled}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, sms_permission_enabled: e.target.checked }))
                  }
                  className="h-5 w-5 accent-accent-solid"
                />
              </label>
            </fieldset>

            <fieldset className="space-y-4 rounded-2xl border border-danger-border bg-danger-subtle p-5">
              <legend className="px-2 text-xs font-bold uppercase tracking-wider text-danger-text">
                Emergency Contact Details
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="pec-name" className="mb-1 block text-xs font-semibold text-text-primary">
                    Primary Contact Name
                  </label>
                  <input
                    id="pec-name"
                    type="text"
                    required
                    value={contactForm.primary_name}
                    onChange={(e) => setContactForm((c) => ({ ...c, primary_name: e.target.value }))}
                    placeholder="Family or trusted contact"
                    className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="pec-phone" className="mb-1 block text-xs font-semibold text-text-primary">
                    Primary Contact Mobile
                  </label>
                  <input
                    id="pec-phone"
                    type="tel"
                    required
                    value={contactForm.primary_phone}
                    onChange={(e) => setContactForm((c) => ({ ...c, primary_phone: e.target.value }))}
                    placeholder="+91 mobile number"
                    className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="pec-rel" className="mb-1 block text-xs font-semibold text-text-primary">
                    Relationship
                  </label>
                  <input
                    id="pec-rel"
                    type="text"
                    value={contactForm.primary_relation}
                    onChange={(e) => setContactForm((c) => ({ ...c, primary_relation: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="pec-sec-name" className="mb-1 block text-xs font-semibold text-text-primary">
                    Secondary Contact Name
                  </label>
                  <input
                    id="pec-sec-name"
                    type="text"
                    value={contactForm.secondary_name || ''}
                    onChange={(e) => setContactForm((c) => ({ ...c, secondary_name: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="pec-sec-phone" className="mb-1 block text-xs font-semibold text-text-primary">
                    Secondary Contact Phone
                  </label>
                  <input
                    id="pec-sec-phone"
                    type="tel"
                    value={contactForm.secondary_phone || ''}
                    onChange={(e) => setContactForm((c) => ({ ...c, secondary_phone: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </div>
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={savingProfile}
              className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl bg-accent-solid px-6 py-3 text-sm font-bold text-text-on-accent hover:bg-accent-solid-hover disabled:opacity-60"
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
            <div className="space-y-2.5 border-b border-separator px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-text-secondary">
                  Search place, use GPS, or drag pin
                </span>
                <button
                  type="button"
                  disabled={locatingGps}
                  onClick={handleRequestReportGps}
                  className="flex min-h-9 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border-default bg-bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-bg-sunken disabled:opacity-60"
                >
                  <LocateFixed className={`h-3.5 w-3.5 text-accent-text ${locatingGps ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {locatingGps ? 'Locating...' : 'Use My GPS'}
                </button>
              </div>
              <PlaceSearchBox
                compact={true}
                userCoords={telemetry.location}
                potholes={potholes}
                placeholder="Search road or area to pin pothole..."
                onSelectPlace={(place) => {
                  setReportForm((p) => ({
                    ...p,
                    latitude: place.lat,
                    longitude: place.lng,
                    road_name: p.road_name || place.name,
                  }));
                  setReportFlyTarget({ lat: place.lat, lng: place.lng, zoom: 17, ts: Date.now() });
                }}
              />
            </div>
            <div className="h-[260px] w-full sm:h-[380px]">
              <LeafletMap
                center={[reportForm.latitude, reportForm.longitude]}
                zoom={15}
                potholes={potholes}
                userLocation={telemetry.location}
                interactiveAddMode={true}
                draftPin={{ lat: reportForm.latitude, lng: reportForm.longitude }}
                onMapClick={(lat, lng) => setReportForm((p) => ({ ...p, latitude: lat, longitude: lng }))}
                onDraftDragEnd={(lat, lng) => setReportForm((p) => ({ ...p, latitude: lat, longitude: lng }))}
                flyToTarget={reportFlyTarget}
              />
            </div>
          </div>

          <div className="glass-panel-strong rounded-3xl p-5 lg:col-span-6">
            <h1 className="text-lg font-bold text-text-primary">Report Pothole to Government Admin</h1>

            <form onSubmit={handleSubmitComplaint} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="rep-title" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Issue Title <span className="text-danger-text">*</span>
                </label>
                <input
                  id="rep-title"
                  type="text"
                  required
                  value={reportForm.title}
                  onChange={(e) => setReportForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Waterlogged pothole near Bus Stop"
                  className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="rep-road" className="mb-1 block text-xs font-semibold text-text-secondary">
                    Road / Landmark
                  </label>
                  <input
                    id="rep-road"
                    type="text"
                    value={reportForm.road_name}
                    onChange={(e) => setReportForm((p) => ({ ...p, road_name: e.target.value }))}
                    placeholder="SG Highway Service Road"
                    className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="rep-sev" className="mb-1 block text-xs font-semibold text-text-secondary">
                    Severity
                  </label>
                  <select
                    id="rep-sev"
                    value={reportForm.severity}
                    onChange={(e) => setReportForm((p) => ({ ...p, severity: e.target.value }))}
                    className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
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
                  <label htmlFor="rep-lat" className="mb-1 block text-xs font-semibold text-text-secondary">
                    Latitude
                  </label>
                  <input
                    id="rep-lat"
                    type="number"
                    step="0.000001"
                    value={reportForm.latitude}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val)) setReportForm((p) => ({ ...p, latitude: val }));
                    }}
                    className="font-mono min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-xs text-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="rep-lng" className="mb-1 block text-xs font-semibold text-text-secondary">
                    Longitude
                  </label>
                  <input
                    id="rep-lng"
                    type="number"
                    step="0.000001"
                    value={reportForm.longitude}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val)) setReportForm((p) => ({ ...p, longitude: val }));
                    }}
                    className="font-mono min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-xs text-text-primary"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="rep-desc" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Hazard Notes
                </label>
                <textarea
                  id="rep-desc"
                  rows={2}
                  value={reportForm.description}
                  onChange={(e) => setReportForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Depth, lane blockage, or traffic risk..."
                  className="w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
                />
              </div>

              <button
                type="submit"
                disabled={submittingReport}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 py-3 text-sm font-bold text-text-on-accent hover:bg-accent-solid-hover disabled:opacity-60"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {submittingReport ? 'Submitting Complaint...' : 'Submit Pothole Report to Government'}
              </button>
            </form>
          </div>
        </div>

        <div className="glass-panel-strong rounded-3xl p-5">
          <h2 className="text-base font-bold text-text-primary">
            Recent Driver Complaints ({myComplaints.length})
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {myComplaints.slice(0, 6).map((c) => {
              const statusMeta = STATUS_META[c.status] || STATUS_META.active;
              return (
                <div key={c.id} className="rounded-2xl border border-border-subtle bg-bg-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-text-primary">{c.title}</p>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.bgClass}`}>
                      {statusMeta.label}
                    </span>
                  </div>
                  <p className="text-xs text-text-secondary">{c.road_name}</p>
                </div>
              );
            })}
          </div>
        </div>
      </main>
    );
  }

  // ==================== VIEW 4: SHIELD ====================
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="glass-panel-strong rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-solid text-text-on-accent">
              <Shield className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold text-text-primary">Shield Emergency Location Sharing</h1>
          </div>

          <button
            type="button"
            onClick={handleCreateShieldTestIncident}
            className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-default bg-bg-surface px-3.5 text-xs font-bold text-text-primary hover:bg-bg-sunken"
          >
            <ShieldAlert className="h-4 w-4 text-warning-text" aria-hidden="true" />
            Trigger SOS Alert Code
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-border-subtle bg-bg-sunken p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-text-primary">
              <KeyRound className="h-5 w-5 text-accent-text" aria-hidden="true" />
              Verify Incident Code &amp; Alert Emergency Services
            </h2>
            <p className="text-xs text-text-secondary">
              Enter the 4-digit code sent to the emergency contact to share crash coordinates with nearby responders.
            </p>

            {activeIncidents.length > 0 && (
              <div className="rounded-xl border border-warning-border bg-warning-subtle p-3 text-xs text-warning-text">
                <p className="font-bold">Active Alert Codes:</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {activeIncidents.slice(0, 4).map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => setShieldCodeInput(ev.verification_code)}
                      className="font-mono cursor-pointer rounded-lg border border-warning-border bg-bg-surface px-2.5 py-1 text-xs font-bold text-text-primary hover:bg-bg-sunken"
                    >
                      {ev.driver_name}: {ev.verification_code} {ev.shield_verified ? '✓' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleVerifyShieldCode} className="space-y-3">
              <div>
                <label htmlFor="sh-code" className="mb-1 block text-xs font-semibold text-text-secondary">
                  Unique Verification Code
                </label>
                <input
                  id="sh-code"
                  type="text"
                  inputMode="numeric"
                  required
                  value={shieldCodeInput}
                  onChange={(e) => setShieldCodeInput(e.target.value)}
                  placeholder="4-digit code"
                  className="font-mono min-h-12 w-full rounded-xl border border-border-default bg-bg-surface px-4 text-lg font-bold tracking-widest text-text-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sh-lat" className="mb-1 block text-xs font-semibold text-text-secondary">
                    Protected Person Latitude
                  </label>
                  <input
                    id="sh-lat"
                    type="number"
                    step="0.000001"
                    value={coordLookup.lat}
                    onChange={(e) => {
                      shieldCoordTouchedRef.current = true;
                      setCoordLookup((c) => ({ ...c, lat: e.target.value }));
                    }}
                    className="font-mono min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-xs text-text-primary"
                  />
                </div>
                <div>
                  <label htmlFor="sh-lng" className="mb-1 block text-xs font-semibold text-text-secondary">
                    Protected Person Longitude
                  </label>
                  <input
                    id="sh-lng"
                    type="number"
                    step="0.000001"
                    value={coordLookup.lng}
                    onChange={(e) => {
                      shieldCoordTouchedRef.current = true;
                      setCoordLookup((c) => ({ ...c, lng: e.target.value }));
                    }}
                    className="font-mono min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-xs text-text-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={locatingGps}
                  onClick={handleRequestShieldGps}
                  className="flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-default bg-bg-surface px-3 text-xs font-bold text-text-primary hover:bg-bg-sunken disabled:opacity-60"
                >
                  <LocateFixed className={`h-4 w-4 text-accent-text ${locatingGps ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {locatingGps ? 'Locating...' : 'Use My GPS'}
                </button>
                <button
                  type="submit"
                  className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 py-3 text-sm font-bold text-text-on-accent hover:bg-accent-solid-hover sm:col-span-2"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Verify Code &amp; Share Location with Emergency Services
                </button>
              </div>
            </form>

            {shieldVerifiedResult && (
              <div className="rounded-xl border border-success-border bg-success-subtle p-3.5 text-xs text-success-text">
                <p className="flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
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

          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface">
              <div className="border-b border-separator px-4 py-2.5 text-xs font-bold text-text-secondary">
                Shared Coordinates Map ({coordLookup.lat}, {coordLookup.lng})
              </div>
              <div className="h-56 w-full">
                <LeafletMap
                  center={[Number(coordLookup.lat) || 23.0225, Number(coordLookup.lng) || 72.5714]}
                  zoom={15}
                  userLocation={telemetry.location}
                  interactiveAddMode={true}
                  draftPin={{
                    lat: Number(coordLookup.lat) || 23.0225,
                    lng: Number(coordLookup.lng) || 72.5714,
                  }}
                  onMapClick={(lat, lng) => {
                    shieldCoordTouchedRef.current = true;
                    setCoordLookup((c) => ({ ...c, lat: lat.toFixed(6), lng: lng.toFixed(6) }));
                  }}
                  onDraftDragEnd={(lat, lng) => {
                    shieldCoordTouchedRef.current = true;
                    setCoordLookup((c) => ({ ...c, lat: lat.toFixed(6), lng: lng.toFixed(6) }));
                  }}
                  flyToTarget={shieldFlyTarget}
                  accidentMarkers={activeIncidents}
                />
              </div>
            </div>

            <form onSubmit={handleAddShieldContact} className="space-y-3 rounded-2xl border border-border-subtle bg-bg-surface p-4">
              <h2 className="text-sm font-bold text-text-primary">Add Mutual Shield Emergency Contact</h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="Contact Name"
                  value={shieldContactForm.contact_name}
                  onChange={(e) => setShieldContactForm((f) => ({ ...f, contact_name: e.target.value }))}
                  className="min-h-10 rounded-xl border border-border-default bg-bg-surface px-3 text-sm text-text-primary"
                />
                <input
                  type="tel"
                  required
                  placeholder="Contact Mobile"
                  value={shieldContactForm.contact_phone}
                  onChange={(e) => setShieldContactForm((f) => ({ ...f, contact_phone: e.target.value }))}
                  className="min-h-10 rounded-xl border border-border-default bg-bg-surface px-3 text-sm text-text-primary"
                />
              </div>
              <button
                type="submit"
                className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-default bg-bg-sunken px-4 text-xs font-bold text-text-primary hover:bg-border-subtle"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Link Mutual Shield Contact
              </button>

              {shieldLinks.length > 0 && (
                <ul className="space-y-1.5 pt-2">
                  {shieldLinks.slice(0, 4).map((l) => (
                    <li
                      key={l.id}
                      className="flex items-center justify-between rounded-xl bg-bg-sunken px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-text-primary">{l.contact_name}</span>
                      <span className="font-mono text-text-secondary">{l.contact_phone}</span>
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
