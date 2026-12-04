import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  ArrowUpDown,
  Bike,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  CornerUpRight,
  ExternalLink,
  Footprints,
  Gauge,
  LocateFixed,
  MapPin,
  MessageSquare,
  Navigation,
  Plus,
  Save,
  Send,
  Shield,
  Siren,
  Smartphone,
  UserCircle,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import LeafletMap from './LeafletMap';
import PlaceSearchBox from './PlaceSearchBox';
import AccidentSosDialog from './AccidentSosDialog';
import FamilySosTrackingDialog from './FamilySosTrackingDialog';
import { useDriverTelemetry } from '../hooks/useDriverTelemetry';
import { getBestGpsFix, requestCurrentGps } from '../lib/gps';
import {
  fetchMultiModalRoutes,
  findClosestStepIndex,
  findHazardsAlongRoute,
  formatDuration,
  reverseGeocodeLabel,
  TRAVEL_MODES,
} from '../lib/routing';
import {
  createPothole,
  DEFAULT_SETTINGS,
  EMPTY_CONTACT,
  fetchAccidents,
  fetchIncomingShieldLinks,
  fetchPotholes,
  fetchShieldLinks,
  getEmergencyContact,
  getSystemSettings,
  reportAccident,
  saveEmergencyContact,
  saveShieldLink,
  startBackgroundSync,
  subscribeToAccidents,
  subscribeToPotholes,
  subscribeToShieldLinks,
  updateAccidentStatus,
  updateCurrentUserProfile,
} from '../services/dataService';
import {
  evaluateHazardsAhead,
  formatDistance,
  haversineDistanceMeters,
  SEVERITY_META,
  STATUS_META,
} from '../lib/geo';
import {
  buildCrashAlertMessage,
  findFamilySosAlertsForUser,
  getStatusLabelForFamily,
} from '../lib/sosMatching';
import { playWarningChime, speakHazardAlert } from '../lib/audioAlerts';

const MODE_ICON = {
  car: Car,
  bike: Bike,
  walk: Footprints,
};

export default function DriverDashboard({
  session,
  activeSection,
  onChangeSection,
  onSessionUpdate,
  pushToast,
}) {
  const [potholes, setPotholes] = useState([]);
  const [accidents, setAccidents] = useState([]);
  const [shieldLinks, setShieldLinks] = useState([]);
  const [incomingShieldLinks, setIncomingShieldLinks] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [contact, setContact] = useState(EMPTY_CONTACT);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [selectedPothole, setSelectedPothole] = useState(null);
  const [flyToTarget, setFlyToTarget] = useState(null);

  const [pickDestinationMode, setPickDestinationMode] = useState(false);
  const [originPlace, setOriginPlace] = useState(null);
  const [originSearchOpen, setOriginSearchOpen] = useState(false);
  const [destination, setDestination] = useState(null);
  const [routesByMode, setRoutesByMode] = useState(null);
  const [travelMode, setTravelMode] = useState('car');
  const [isNavigating, setIsNavigating] = useState(false);
  const [routingBusy, setRoutingBusy] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);

  const [sosDialogOpen, setSosDialogOpen] = useState(false);
  const [accidentContext, setAccidentContext] = useState(null);
  const lastLiveSosPushRef = useRef({ time: 0, lat: null, lng: null });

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
  const [locatingGps, setLocatingGps] = useState(false);
  const [reportFlyTarget, setReportFlyTarget] = useState(null);
  const [myOwnSosIds, setMyOwnSosIds] = useState(() => {
    try {
      const raw = sessionStorage.getItem(`rk_own_sos_${session?.account_key || 'anon'}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [dismissedFamilySosIds, setDismissedFamilySosIds] = useState(() => {
    try {
      const raw = sessionStorage.getItem(`rk_dismiss_sos_${session?.account_key || 'anon'}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const lastSpokenRef = React.useRef({ id: null, time: 0 });

  const loadAll = useCallback(async () => {
    try {
      const ecPromise = getEmergencyContact(session?.account_key).then((ec) => {
        setContact(ec);
        setContactForm(ec);
        return ec;
      });
      const [ph, acc, cfg, , links, incomingLinks] = await Promise.all([
        fetchPotholes(),
        fetchAccidents(),
        getSystemSettings(),
        ecPromise,
        fetchShieldLinks(session?.account_key),
        fetchIncomingShieldLinks(session?.phone),
      ]);
      setPotholes(ph);
      setAccidents(acc);
      setSettings(cfg);
      setShieldLinks(links);
      setIncomingShieldLinks(incomingLinks);
      setSoundEnabled(cfg.enable_voice_alerts ?? true);
    } catch (err) {
      pushToast({ type: 'error', title: 'Sync Error', message: err?.message });
    }
  }, [pushToast, session?.account_key, session?.phone]);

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

  const syncLiveFeeds = useCallback(async () => {
    try {
      const [ph, acc, links, incomingLinks] = await Promise.all([
        fetchPotholes(),
        fetchAccidents(),
        fetchShieldLinks(session?.account_key),
        fetchIncomingShieldLinks(session?.phone),
      ]);
      setPotholes(ph);
      setAccidents(acc);
      setShieldLinks(links);
      setIncomingShieldLinks(incomingLinks);
    } catch {
      // Transient network errors handled silently during background poll
    }
  }, [session?.account_key, session?.phone]);

  useEffect(() => {
    loadAll();
    const unsubPh = subscribeToPotholes(() => fetchPotholes().then(setPotholes).catch(() => {}));
    const unsubAcc = subscribeToAccidents(() => fetchAccidents().then(setAccidents).catch(() => {}));
    const unsubShield = subscribeToShieldLinks(() => syncLiveFeeds());
    const stopBgSync = startBackgroundSync(syncLiveFeeds, 10000);
    return () => {
      unsubPh();
      unsubAcc();
      unsubShield();
      stopBgSync();
    };
  }, [loadAll, syncLiveFeeds]);

  const handleAccidentDetected = useCallback((ctx) => {
    setAccidentContext(ctx);
    setSosDialogOpen(true);
    // Quietly tighten to the sharpest high-accuracy GPS sample while countdown ticks
    getBestGpsFix(3000)
      .then((gps) => {
        setAccidentContext((prev) =>
          prev
            ? {
                ...prev,
                lat: gps.lat,
                lng: gps.lng,
                speedBeforeKmh: gps.speedKmh ?? prev.speedBeforeKmh,
              }
            : prev
        );
      })
      .catch(() => {});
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

  const { primaryHazard, shouldReduceSpeed } = hazardEval;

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
      let bestLat = ctx.lat;
      let bestLng = ctx.lng;
      if (telemetry.location.source !== 'gps' || telemetry.location.accuracy > 50) {
        try {
          const fresh = await getBestGpsFix(2200);
          bestLat = fresh.lat;
          bestLng = fresh.lng;
        } catch {
          // Use latest available coordinate
        }
      }

      const activeContact =
        contact.primary_phone?.trim()
          ? contact
          : await getEmergencyContact(session?.account_key);
      const targetName = activeContact.primary_name?.trim() || 'Emergency Helpline';
      const targetPhone = activeContact.primary_phone?.trim() || '112';
      const saved = await reportAccident({
        latitude: bestLat,
        longitude: bestLng,
        impact_g_force: ctx.impactGForce,
        speed_before_kmh: ctx.speedBeforeKmh,
        detection_source: ctx.detectionSource,
        status: 'active_sos',
        emergency_contact_name: targetName,
        emergency_contact_phone: targetPhone,
        emergency_contact_email: activeContact.primary_email || '',
        driver_name: session?.full_name || activeContact.driver_name || 'Driver',
        dispatch_notes: 'Emergency SOS sent automatically to ESV and emergency contacts.',
      });
      if (saved?.id) {
        setMyOwnSosIds((prev) => {
          const next = [...new Set([...prev, String(saved.id)])];
          try {
            sessionStorage.setItem(`rk_own_sos_${session?.account_key || 'anon'}`, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
      }
      await loadAll();
      pushToast({
        type: 'success',
        title: 'Emergency Alert Sent',
        message: `Live tracking link ready for ${targetName} (${targetPhone}) & Emergency Services.`,
      });
      return saved;
    } catch (err) {
      pushToast({ type: 'error', title: 'SOS Log Error', message: err?.message });
      return null;
    }
  };

  const activeRoute = useMemo(
    () => (routesByMode ? routesByMode[travelMode] || routesByMode.car : null),
    [routesByMode, travelMode]
  );

  const liveStepIdx = useMemo(
    () =>
      isNavigating && activeRoute?.steps?.length
        ? findClosestStepIndex(telemetry.location.lat, telemetry.location.lng, activeRoute.steps)
        : 0,
    [isNavigating, activeRoute, telemetry.location.lat, telemetry.location.lng]
  );

  const planRouteToDestination = async (destObj, customOrigin = originPlace) => {
    setDestination(destObj);
    setRoutingBusy(true);
    setStepsOpen(false);
    setIsNavigating(false);
    try {
      const startPt = customOrigin || telemetry.location;
      const modeMap = await fetchMultiModalRoutes(startPt, destObj);
      if (modeMap) {
        const key = Date.now();
        const enriched = {};
        Object.entries(modeMap).forEach(([modeKey, rt]) => {
          enriched[modeKey] = {
            ...rt,
            hazards: findHazardsAlongRoute(rt.coords, potholes, 65),
            fitKey: key,
          };
        });
        setRoutesByMode(enriched);
      }
    } finally {
      setRoutingBusy(false);
    }
  };

  const handleStartNavigation = () => {
    if (!destination || !activeRoute) return;
    setIsNavigating(true);
    setOriginSearchOpen(false);
    setStepsOpen(false);
    telemetry.setFollowUser(true);
    const startPt = originPlace || telemetry.location;
    setFlyToTarget({ lat: startPt.lat, lng: startPt.lng, zoom: 17, ts: Date.now() });
    if (soundEnabled) {
      const modeLabel = TRAVEL_MODES.find((m) => m.id === travelMode)?.label || 'Car';
      const firstInstruction = activeRoute.steps?.[0]?.instruction || `Proceed to ${destination.label}`;
      speakHazardAlert(`Starting ${modeLabel} navigation. ${firstInstruction}`);
    }
  };

  const handleSwapOriginDestination = async () => {
    if (!destination) return;
    const prevOrigin = originPlace || {
      lat: telemetry.location.lat,
      lng: telemetry.location.lng,
      label: 'Your location',
    };
    const nextOrigin = destination;
    const nextDest = prevOrigin;
    setOriginPlace(nextOrigin);
    await planRouteToDestination(nextDest, nextOrigin);
  };

  const clearDestinationAndRoute = () => {
    setDestination(null);
    setRoutesByMode(null);
    setOriginPlace(null);
    setOriginSearchOpen(false);
    setIsNavigating(false);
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

  const handleDismissFamilyAlert = useCallback(
    (alertIds) => {
      const ids = (Array.isArray(alertIds) ? alertIds : [alertIds]).filter(Boolean).map(String);
      if (ids.length === 0) return;
      setDismissedFamilySosIds((prev) => {
        const next = [...new Set([...prev, ...ids])];
        try {
          sessionStorage.setItem(`rk_dismiss_sos_${session?.account_key || 'anon'}`, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });
    },
    [session?.account_key]
  );

  const handleNavigateToFamilyAlert = async (alert) => {
    if (!alert) return;
    handleDismissFamilyAlert([alert.id, ...familySosAlerts.map((a) => a.id)]);
    onChangeSection?.('radar');
    await planRouteToDestination({
      lat: Number(alert.latitude),
      lng: Number(alert.longitude),
      label: `SOS: ${alert.driver_name}`,
    });
    setFlyToTarget({
      lat: Number(alert.latitude),
      lng: Number(alert.longitude),
      zoom: 16,
      ts: Date.now(),
    });
  };

  const handleMarkOwnSosSafe = async (alertId) => {
    try {
      await updateAccidentStatus(alertId, { status: 'resolved' });
      await loadAll();
      pushToast({ type: 'success', title: 'Marked Safe', message: 'SOS alert closed cleanly.' });
    } catch (err) {
      pushToast({ type: 'error', title: 'Update Failed', message: err?.message });
    }
  };

  const myComplaints = useMemo(
    () => potholes.filter((p) => p.source_type === 'driver_complaint'),
    [potholes]
  );

  const activeIncidents = useMemo(
    () => accidents.filter((a) => a.status !== 'resolved' && a.status !== 'false_alarm'),
    [accidents]
  );

  const familySosAlerts = useMemo(
    () =>
      findFamilySosAlertsForUser({
        accidents,
        session,
        incomingShieldLinks,
        myOwnSosIds,
      }),
    [accidents, session, incomingShieldLinks, myOwnSosIds]
  );

  const activePopupFamilyAlert = useMemo(
    () => familySosAlerts.find((a) => !dismissedFamilySosIds.includes(String(a.id))) || null,
    [familySosAlerts, dismissedFamilySosIds]
  );

  const myOwnActiveSos = useMemo(
    () => activeIncidents.find((a) => myOwnSosIds.includes(String(a.id))) || null,
    [activeIncidents, myOwnSosIds]
  );

  // Continuously refine active SOS location when driver gets tighter high-accuracy GPS fix or moves
  useEffect(() => {
    if (!myOwnActiveSos?.id || telemetry.location.source !== 'gps') return;
    if (telemetry.location.accuracy > 80) return;

    const now = Date.now();
    const last = lastLiveSosPushRef.current;
    if (now - last.time < 8000) return;

    const refLat = last.lat ?? Number(myOwnActiveSos.latitude);
    const refLng = last.lng ?? Number(myOwnActiveSos.longitude);
    const movedM = haversineDistanceMeters(refLat, refLng, telemetry.location.lat, telemetry.location.lng);
    if (movedM < 8) return;

    lastLiveSosPushRef.current = {
      time: now,
      lat: telemetry.location.lat,
      lng: telemetry.location.lng,
    };
    updateAccidentStatus(myOwnActiveSos.id, {
      latitude: telemetry.location.lat,
      longitude: telemetry.location.lng,
    }).catch(() => {});
  }, [
    myOwnActiveSos?.id,
    myOwnActiveSos?.latitude,
    myOwnActiveSos?.longitude,
    telemetry.location.lat,
    telemetry.location.lng,
    telemetry.location.accuracy,
    telemetry.location.source,
  ]);

  const renderDialogs = () => (
    <>
      <AccidentSosDialog
        open={sosDialogOpen}
        accidentContext={accidentContext}
        contact={contact}
        driverName={session?.full_name || contact?.driver_name || 'Driver'}
        onCancelFalseAlarm={() => {
          setSosDialogOpen(false);
          pushToast({ type: 'info', title: 'SOS Cancelled', message: 'No emergency alert dispatched.' });
        }}
        onDispatchSos={handleDispatchSos}
        onCloseAfterDispatch={() => setSosDialogOpen(false)}
      />

      <FamilySosTrackingDialog
        alert={activePopupFamilyAlert}
        userLocation={telemetry.location}
        onNavigateToAlert={handleNavigateToFamilyAlert}
        onDismiss={handleDismissFamilyAlert}
      />
    </>
  );

  // ==================== VIEW 1: GOOGLE MAPS-STYLE NAVIGATION ====================
  if (activeSection === 'radar') {
    const cleanContactPhone = String(contact?.primary_phone || '').replace(/[^\d+]/g, '');
    const ownTrackingSmsBody = myOwnActiveSos
      ? encodeURIComponent(
          buildCrashAlertMessage({
            driverName: session?.full_name || myOwnActiveSos.driver_name,
            incidentId: myOwnActiveSos.id,
          })
        )
      : '';

    return (
      <div className="relative h-[100dvh] w-full overflow-hidden">
        <LeafletMap
          center={[telemetry.location.lat, telemetry.location.lng]}
          zoom={16}
          potholes={potholes}
          userLocation={telemetry.location}
          followUser={telemetry.followUser}
          primaryHazardId={primaryHazard?.id || null}
          selectedPotholeId={selectedPothole?.id || null}
          accidentMarkers={familySosAlerts}
          onSelectPothole={(ph) => {
            setSelectedPothole(ph);
            telemetry.setFollowUser(false);
            setFlyToTarget({ lat: ph.latitude, lng: ph.longitude, zoom: 17, ts: Date.now() });
          }}
          onUserDragStart={() => telemetry.setFollowUser(false)}
          interactiveAddMode={pickDestinationMode}
          onMapClick={handleSelectMapDestination}
          originMarker={originPlace}
          destination={destination}
          routeCoords={activeRoute?.coords || null}
          routeTravelMode={travelMode}
          fitRouteKey={activeRoute?.fitKey || null}
          show100mRing={true}
          flyToTarget={flyToTarget}
        />

        {/* Top Floating Google Maps Search, Directions & Live Navigation */}
        <div
          data-hud-top
          className="pointer-events-none fixed top-3.5 right-3.5 left-17 z-20 flex flex-col gap-2 sm:left-20 sm:max-w-lg"
        >
          {!isNavigating && (
            <div className="pointer-events-auto flex w-full items-center gap-2">
              <div className="min-w-0 flex-1">
                <PlaceSearchBox
                  compact={true}
                  userCoords={telemetry.location}
                  potholes={potholes}
                  placeholder="Search destination or place..."
                  selectedLabel={destination?.label || ''}
                  onChooseOnMap={() => setPickDestinationMode(true)}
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

              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-pressed={soundEnabled}
                aria-label={soundEnabled ? 'Mute voice alerts' : 'Enable voice alerts'}
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border-default bg-bg-surface/96 text-text-primary shadow-lg backdrop-blur-md hover:bg-bg-sunken"
              >
                {soundEnabled ? (
                  <Volume2 className="h-4.5 w-4.5 text-accent-text" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-4.5 w-4.5 text-text-muted" aria-hidden="true" />
                )}
              </button>
            </div>
          )}

          {pickDestinationMode && (
            <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border border-accent-border bg-bg-surface/96 px-3.5 py-2 text-xs font-semibold text-accent-text shadow-lg backdrop-blur-md">
              <span>Tap anywhere on the map to set destination</span>
              <button
                type="button"
                onClick={() => setPickDestinationMode(false)}
                className="cursor-pointer rounded-full bg-bg-sunken px-2.5 py-1 text-[11px] font-bold text-text-primary"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Route Preview Card (From -> To, Car / Bike / Walk modes, & Start Navigation) */}
          {(routesByMode || routingBusy) && destination && !isNavigating && (
            <div className="pointer-events-auto w-full space-y-2.5 rounded-3xl border border-border-default bg-bg-surface/96 p-3.5 text-text-primary shadow-xl backdrop-blur-md">
              {/* Two-row Origin / Destination + Swap */}
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-bg-sunken px-3 py-1.5">
                    <span className="truncate font-semibold text-text-primary">
                      From: {originPlace ? originPlace.label : 'Your location'}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      {originPlace && (
                        <button
                          type="button"
                          onClick={() => {
                            setOriginPlace(null);
                            setOriginSearchOpen(false);
                            planRouteToDestination(destination, null);
                          }}
                          className="cursor-pointer text-[11px] font-bold text-accent-text hover:underline"
                        >
                          GPS
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setOriginSearchOpen((v) => !v)}
                        className="cursor-pointer text-[11px] font-semibold text-text-secondary hover:text-text-primary"
                      >
                        {originSearchOpen ? 'Close' : 'Edit'}
                      </button>
                    </div>
                  </div>

                  {originSearchOpen && (
                    <PlaceSearchBox
                      compact={true}
                      ariaLabel="Search starting location"
                      placeholder="Search starting point..."
                      userCoords={telemetry.location}
                      potholes={potholes}
                      onSelectPlace={(place) => {
                        const nextOrigin = { lat: place.lat, lng: place.lng, label: place.name };
                        setOriginPlace(nextOrigin);
                        setOriginSearchOpen(false);
                        planRouteToDestination(destination, nextOrigin);
                      }}
                    />
                  )}

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-bg-sunken px-3 py-1.5">
                    <span className="truncate font-semibold text-accent-text">
                      To: {destination.label}
                    </span>
                    <button
                      type="button"
                      onClick={clearDestinationAndRoute}
                      aria-label="Clear selected destination"
                      className="cursor-pointer text-text-muted hover:text-text-primary"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSwapOriginDestination}
                  aria-label="Swap start and destination"
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border-default bg-bg-surface text-text-secondary hover:bg-bg-sunken hover:text-text-primary"
                >
                  <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Car / Bike / Walk Travel Mode Switcher */}
              {routesByMode && (
                <div role="tablist" aria-label="Travel mode" className="grid grid-cols-3 gap-1.5">
                  {TRAVEL_MODES.map(({ id, label }) => {
                    const Icon = MODE_ICON[id];
                    const modeRoute = routesByMode[id];
                    const selected = travelMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setTravelMode(id)}
                        className={`flex cursor-pointer flex-col items-center rounded-2xl border px-2 py-2 text-center transition-colors ${
                          selected
                            ? 'border-accent-solid bg-accent-solid text-text-on-accent shadow-sm'
                            : 'border-border-subtle bg-bg-sunken text-text-primary hover:bg-border-subtle'
                        }`}
                      >
                        <div className="flex items-center gap-1 text-xs font-bold">
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{label}</span>
                        </div>
                        {modeRoute && (
                          <span className="font-mono mt-0.5 text-[10px] opacity-95">
                            {formatDuration(modeRoute.durationSec)} · {formatDistance(modeRoute.distanceM)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Route Hazards + Steps + Start Navigation */}
              <div className="flex items-center justify-between gap-2">
                {routingBusy ? (
                  <span className="text-xs font-semibold text-text-secondary">Finding best routes...</span>
                ) : activeRoute ? (
                  <>
                    <div className="flex min-w-0 items-center gap-1.5">
                      {activeRoute.hazards?.length > 0 ? (
                        <span className="rounded-full bg-danger-subtle px-2.5 py-1 text-[11px] font-bold text-danger-text">
                          {activeRoute.hazards.length} pothole{activeRoute.hazards.length === 1 ? '' : 's'} on route
                        </span>
                      ) : (
                        <span className="rounded-full bg-success-subtle px-2.5 py-1 text-[11px] font-semibold text-success-text">
                          No potholes reported
                        </span>
                      )}
                      {activeRoute.steps?.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setStepsOpen((v) => !v)}
                          aria-expanded={stepsOpen}
                          className="flex h-9 cursor-pointer items-center gap-1 rounded-full border border-border-default bg-bg-sunken px-2.5 text-xs font-semibold text-text-primary"
                        >
                          <span>Steps</span>
                          {stepsOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleStartNavigation}
                      className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-accent-solid px-4 text-xs font-bold text-text-on-accent shadow-sm hover:bg-accent-solid-hover"
                    >
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Start</span>
                    </button>
                  </>
                ) : null}
              </div>

              {stepsOpen && activeRoute?.steps?.length > 0 && (
                <ol className="max-h-36 space-y-1.5 overflow-y-auto border-t border-separator pt-2 text-xs">
                  {activeRoute.steps.map((st, idx) => (
                    <li
                      key={`${st.instruction}-${idx}`}
                      className="flex items-center justify-between gap-2 text-text-secondary"
                    >
                      <span className="truncate">
                        {idx + 1}. {st.instruction}
                      </span>
                      <span className="font-mono shrink-0 text-[11px] text-accent-text">
                        {st.distanceM > 0 ? formatDistance(st.distanceM) : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {/* Active Live Navigation Turn-by-Turn Bar (shown after pressing Start) */}
          {isNavigating && activeRoute && destination && (
            <div className="pointer-events-auto w-full rounded-2xl border border-border-dark-subtle bg-bg-dark/96 px-4 py-3 text-text-inverse shadow-xl backdrop-blur-md">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-solid text-text-on-accent">
                    <CornerUpRight className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold sm:text-sm">
                      {activeRoute.steps?.[liveStepIdx]?.instruction || `Head to ${destination.label}`}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-text-inverse-muted">
                      <span className="font-mono font-bold text-accent-on-dark">
                        {formatDuration(activeRoute.durationSec)} · {formatDistance(activeRoute.distanceM)}
                      </span>
                      {activeRoute.hazards?.length > 0 && (
                        <span className="rounded-full bg-danger-solid px-2 py-0.5 text-[10px] font-bold text-text-on-danger">
                          {activeRoute.hazards.length} hazard{activeRoute.hazards.length === 1 ? '' : 's'}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStepsOpen((v) => !v)}
                    aria-expanded={stepsOpen}
                    className="flex h-8 cursor-pointer items-center gap-1 rounded-full border border-border-dark bg-bg-dark-raised px-2.5 text-xs font-semibold text-text-inverse hover:bg-accent-solid"
                  >
                    <span>Steps</span>
                    {stepsOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={clearDestinationAndRoute}
                    aria-label="Exit navigation"
                    className="flex h-8 cursor-pointer items-center gap-1 rounded-full bg-danger-solid px-2.5 text-xs font-bold text-text-on-danger hover:bg-danger-solid-hover"
                  >
                    <span>Exit</span>
                  </button>
                </div>
              </div>

              {stepsOpen && activeRoute?.steps?.length > 0 && (
                <ol className="mt-2.5 max-h-40 space-y-1.5 overflow-y-auto border-t border-border-dark-subtle pt-2.5 text-xs">
                  {activeRoute.steps.map((st, idx) => (
                    <li
                      key={`${st.instruction}-${idx}`}
                      className={`flex items-center justify-between gap-2 ${
                        idx === liveStepIdx ? 'font-bold text-accent-on-dark' : 'text-text-inverse-muted'
                      }`}
                    >
                      <span className="truncate">
                        {idx + 1}. {st.instruction}
                      </span>
                      <span className="font-mono shrink-0 text-[11px]">
                        {st.distanceM > 0 ? formatDistance(st.distanceM) : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>

        {/* Floating Google Maps Bottom-Right GPS Recenter Button (Crosshair removed per user request) */}
        <div className="pointer-events-none fixed right-3.5 bottom-24 z-20 flex flex-col items-end gap-2.5 sm:right-6">
          {telemetry.motionPermission === 'prompt-required' && (
            <button
              type="button"
              onClick={async () => {
                const ok = await telemetry.requestMotionPermission();
                pushToast({
                  type: ok ? 'success' : 'warning',
                  title: ok ? 'Shake SOS Ready' : 'Permission Needed',
                  message: ok
                    ? 'Brisk phone shake alerts your emergency contact.'
                    : 'Allow Motion access in browser settings.',
                });
              }}
              className="pointer-events-auto flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-warning-border bg-bg-surface/96 px-3.5 text-xs font-bold text-warning-text shadow-lg backdrop-blur-md"
            >
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              <span>Enable Shake SOS</span>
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
            title="Center on my location"
            className="pointer-events-auto flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-border-default bg-bg-surface/96 text-text-primary shadow-lg backdrop-blur-md transition-transform hover:scale-105 hover:bg-bg-sunken"
          >
            {telemetry.followUser ? (
              <LocateFixed className="h-5 w-5 text-accent-text" aria-hidden="true" />
            ) : (
              <Compass className="h-5 w-5 text-text-secondary" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Bottom Compact Dock — Active SOS link strip + Hazard Advisory Pill + Spacious Speed & SOS Bar */}
        <div
          data-hud-bottom
          className="pointer-events-none fixed right-3.5 bottom-4 left-3.5 z-20 flex flex-col items-center gap-2 pb-[env(safe-area-inset-bottom)]"
        >
          {myOwnActiveSos && (
            <div className="pointer-events-auto flex w-full max-w-md flex-wrap items-center justify-between gap-2 rounded-2xl border border-success-border bg-bg-surface/96 px-3.5 py-2 text-xs shadow-lg backdrop-blur-md">
              <div className="flex min-w-0 items-center gap-2">
                <Ambulance className="h-4 w-4 shrink-0 text-success-text" aria-hidden="true" />
                <span className="truncate font-semibold text-text-primary">
                  Help Notified · {getStatusLabelForFamily(myOwnActiveSos.status)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {cleanContactPhone && (
                  <a
                    href={`sms:${cleanContactPhone}?body=${ownTrackingSmsBody}`}
                    className="flex items-center gap-1 rounded-full bg-accent-solid px-2.5 py-1 text-[11px] font-bold text-text-on-accent"
                  >
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                    SMS Link
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleMarkOwnSosSafe(myOwnActiveSos.id)}
                  className="shrink-0 cursor-pointer rounded-full border border-border-default bg-bg-sunken px-2.5 py-1 text-[11px] font-bold text-text-primary hover:bg-border-subtle"
                >
                  I&apos;m Safe
                </button>
              </div>
            </div>
          )}

          {primaryHazard && (
            <div
              role="alert"
              className={`pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 shadow-xl ${
                shouldReduceSpeed
                  ? 'border-danger-solid bg-danger-solid text-text-on-danger'
                  : 'border-warning-border bg-bg-surface/96 text-text-primary backdrop-blur-md'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <AlertTriangle
                  className={`h-5 w-5 shrink-0 ${shouldReduceSpeed ? 'text-text-on-danger' : 'text-warning-text'}`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold">
                    {primaryHazard.title} · {formatDistance(primaryHazard.distanceM)}
                  </p>
                  <p className="truncate text-[11px] opacity-85">
                    {shouldReduceSpeed
                      ? `Slow down to ${primaryHazard.recommendedSpeed} km/h`
                      : primaryHazard.road_name}
                  </p>
                </div>
              </div>
              <span
                className={`font-mono shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${
                  shouldReduceSpeed
                    ? 'bg-bg-dark-sunken/30 text-text-on-danger'
                    : 'bg-warning-subtle text-warning-text'
                }`}
              >
                Max {primaryHazard.recommendedSpeed}
              </span>
            </div>
          )}

          <div className="glass-panel pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-full px-4 py-2 shadow-xl">
            <div className="flex items-center gap-2.5 pl-1">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-bg-dark text-text-inverse">
                <Gauge className="h-4 w-4 text-accent-on-dark" aria-hidden="true" />
              </div>
              <div>
                <p className="font-mono text-base font-extrabold leading-none text-text-primary">
                  {Math.round(telemetry.location.speedKmh)}{' '}
                  <span className="text-[11px] font-medium text-text-secondary">km/h</span>
                </p>
                <p className="mt-0.5 text-[11px] text-text-secondary">
                  {pickDestinationMode
                    ? 'Tap map to set route'
                    : primaryHazard
                    ? 'Hazard ahead'
                    : 'Road clear'}
                </p>
              </div>
            </div>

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
              className="flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-danger-solid px-5 text-xs font-bold text-text-on-danger shadow-sm hover:bg-danger-solid-hover"
            >
              <Siren className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>SOS</span>
            </button>
          </div>
        </div>

        {renderDialogs()}
      </div>
    );
  }

  // ==================== VIEW 2: PROFILE & EMERGENCY CONTACT DETAILS ====================
  if (activeSection === 'profile') {
    return (
      <>
        <main className="mx-auto max-w-5xl space-y-8 px-4 pt-18 pb-12 sm:px-8 lg:px-12">
        <div className="glass-panel-strong rounded-3xl p-6 sm:p-8">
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

            <fieldset className="space-y-3 rounded-2xl border border-border-subtle bg-bg-sunken p-5">
              <legend className="px-2 text-xs font-bold uppercase tracking-wider text-text-secondary">
                Safety &amp; Alert Preferences
              </legend>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-text-primary">
                <span>Live GPS road alerts &amp; location sharing</span>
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
                <span>Emergency SMS &amp; Shield Verification PIN alerts</span>
                <input
                  type="checkbox"
                  checked={profileForm.sms_permission_enabled}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, sms_permission_enabled: e.target.checked }))
                  }
                  className="h-5 w-5 accent-accent-solid"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-text-primary">
                <span>Quick Phone Shake SOS alert (shake briskly twice for help)</span>
                <input
                  type="checkbox"
                  checked={telemetry.shakeEnabled}
                  onChange={(e) => telemetry.setShakeEnabled(e.target.checked)}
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
                  <label htmlFor="pec-email" className="mb-1 block text-xs font-semibold text-text-primary">
                    Primary Contact Email (Optional)
                  </label>
                  <input
                    id="pec-email"
                    type="email"
                    value={contactForm.primary_email || ''}
                    onChange={(e) => setContactForm((c) => ({ ...c, primary_email: e.target.value }))}
                    placeholder="family@example.com"
                    className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </div>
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
      {renderDialogs()}
      </>
    );
  }

  // ==================== VIEW 3: REPORT POTHOLES TO GOVERNMENT ====================
  if (activeSection === 'report') {
    return (
      <>
      <main className="mx-auto max-w-6xl space-y-8 px-4 pt-18 pb-12 sm:px-8 lg:px-12">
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
      {renderDialogs()}
      </>
    );
  }

  // ==================== VIEW 4: SHIELD LIVE FAMILY SOS TRACKING ====================
  const featuredTrackingAlert = familySosAlerts[0] || myOwnActiveSos || null;

  return (
    <>
    <main className="mx-auto max-w-6xl space-y-8 px-4 pt-18 pb-12 sm:px-8 lg:px-12">
      <div className="glass-panel-strong rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-solid text-text-on-accent">
              <Shield className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-text-primary">
                Family &amp; Contact Live SOS Tracking
              </h1>
              <p className="text-xs text-text-secondary">
                Emergency Services are already alerted automatically when SOS triggers. Track loved ones live here.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="space-y-3 rounded-2xl border border-border-subtle bg-bg-sunken p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-text-primary">
                <Siren className="h-5 w-5 text-danger-text" aria-hidden="true" />
                Active Live SOS Locations ({familySosAlerts.length + (myOwnActiveSos ? 1 : 0)})
              </h2>

              {familySosAlerts.length === 0 && !myOwnActiveSos ? (
                <div className="rounded-xl border border-dashed border-border-default bg-bg-surface p-6 text-center text-xs leading-relaxed text-text-secondary">
                  No active SOS alerts linked to your account right now. Whenever a family member or trusted contact triggers SOS, their live accident location pops up on your screen automatically.
                </div>
              ) : (
                <div className="space-y-3">
                  {familySosAlerts.map((alert) => (
                    <article
                      key={alert.id}
                      className="space-y-3 rounded-2xl border border-danger-border bg-bg-surface p-4 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-extrabold text-danger-text">
                            {alert.driver_name} needs assistance
                          </p>
                          <p className="text-[11px] font-semibold text-success-text">
                            {getStatusLabelForFamily(alert.status)} · Ref #{alert.verification_code}
                          </p>
                        </div>
                        <span className="font-mono rounded-full bg-danger-subtle px-2.5 py-1 text-[11px] font-bold text-danger-text">
                          {Number(alert.latitude).toFixed(4)}, {Number(alert.longitude).toFixed(4)}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleNavigateToFamilyAlert(alert)}
                          className="flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-accent-solid px-3.5 text-xs font-bold text-text-on-accent hover:bg-accent-solid-hover"
                        >
                          <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                          Track &amp; Navigate to Location
                        </button>
                        <a
                          href={`https://maps.google.com/?q=${Number(alert.latitude).toFixed(6)},${Number(alert.longitude).toFixed(6)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border-default bg-bg-sunken px-3 text-xs font-semibold text-text-primary hover:bg-border-subtle"
                        >
                          <ExternalLink className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
                          Google Maps
                        </a>
                      </div>
                    </article>
                  ))}

                  {myOwnActiveSos && (
                    <article className="space-y-2.5 rounded-2xl border border-success-border bg-success-subtle/60 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-text-primary">
                            Your Active SOS Alert (Ref #{myOwnActiveSos.verification_code})
                          </p>
                          <p className="text-xs font-semibold text-success-text">
                            {getStatusLabelForFamily(myOwnActiveSos.status)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleMarkOwnSosSafe(myOwnActiveSos.id)}
                          className="min-h-9 cursor-pointer rounded-xl bg-success-solid px-3 text-xs font-bold text-text-on-success hover:bg-success-solid-hover"
                        >
                          Mark Myself Safe
                        </button>
                      </div>
                    </article>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface">
              <div className="flex items-center justify-between border-b border-separator px-4 py-2.5 text-xs font-bold text-text-secondary">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-danger-text" aria-hidden="true" />
                  {featuredTrackingAlert
                    ? `Tracking: ${featuredTrackingAlert.driver_name}`
                    : 'Your Live Shield Area'}
                </span>
                {featuredTrackingAlert && (
                  <span className="font-mono text-accent-text">
                    {Number(featuredTrackingAlert.latitude).toFixed(5)},{' '}
                    {Number(featuredTrackingAlert.longitude).toFixed(5)}
                  </span>
                )}
              </div>
              <div className="h-60 w-full">
                <LeafletMap
                  center={[
                    Number(featuredTrackingAlert?.latitude ?? telemetry.location.lat),
                    Number(featuredTrackingAlert?.longitude ?? telemetry.location.lng),
                  ]}
                  zoom={15}
                  userLocation={telemetry.location}
                  flyToTarget={
                    featuredTrackingAlert
                      ? {
                          lat: Number(featuredTrackingAlert.latitude),
                          lng: Number(featuredTrackingAlert.longitude),
                          zoom: 16,
                          ts: featuredTrackingAlert.id,
                        }
                      : null
                  }
                  accidentMarkers={[
                    ...familySosAlerts,
                    ...(myOwnActiveSos ? [myOwnActiveSos] : []),
                  ]}
                />
              </div>
            </div>

            <form onSubmit={handleAddShieldContact} className="space-y-3 rounded-2xl border border-border-subtle bg-bg-surface p-4">
              <h2 className="text-sm font-bold text-text-primary">Add Trusted Family / Shield Contact</h2>
              <p className="text-[11px] text-text-secondary">
                Save family mobile numbers here — when you send SOS, live location automatically pops up on their RoadKavach account too.
              </p>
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
                Link Trusted Family Contact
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
    {renderDialogs()}
    </>
  );
}
