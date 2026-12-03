import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  Ambulance,
  CheckCircle2,
  KeyRound,
  LocateFixed,
  MapPin,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import LeafletMap from './LeafletMap';
import TiltCard from './TiltCard';
import { requestCurrentGps } from '../lib/gps';
import {
  DEFAULT_COORDS,
  fetchAccidents,
  fetchPotholes,
  reportAccident,
  subscribeToAccidents,
  updateAccidentStatus,
  verifyEmergencyDispatchPin,
} from '../services/dataService';
import { formatDistance, haversineDistanceMeters } from '../lib/geo';

const STATUS_BADGE = {
  active_sos: 'bg-danger-subtle text-danger-text border-danger-border',
  acknowledged: 'bg-warning-subtle text-warning-text border-warning-border',
  dispatched: 'bg-accent-subtle text-accent-text border-accent-border',
  on_scene: 'bg-accent-subtle text-accent-text border-accent-border',
  resolved: 'bg-success-subtle text-success-text border-success-border',
  false_alarm: 'bg-bg-sunken text-text-secondary border-border-default',
};

export default function EmergencyDashboard({ session, activeSection, onChangeSection, pushToast }) {
  const [accidents, setAccidents] = useState([]);
  const [potholes, setPotholes] = useState([]);
  const [stationLocation, setStationLocation] = useState({
    lat: DEFAULT_COORDS.lat,
    lng: DEFAULT_COORDS.lng,
    heading: 0,
    accuracy: 40,
  });
  const [flyToTarget, setFlyToTarget] = useState(null);
  const [pinInputs, setPinInputs] = useState({});
  const [loading, setLoading] = useState(true);
  const emsRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !emsRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.from('.ems-kpi', { y: 18, opacity: 0, duration: 0.45, stagger: 0.1, ease: 'power3.out' });
    }, emsRef);
    return () => ctx.revert();
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [acc, ph] = await Promise.all([fetchAccidents(), fetchPotholes()]);
      setAccidents(acc);
      setPotholes(ph);
    } catch (err) {
      pushToast({ type: 'error', title: 'Sync Error', message: err?.message });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadData();
    const unsub = subscribeToAccidents(() => fetchAccidents().then(setAccidents).catch(() => {}));
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setStationLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            heading: 0,
            accuracy: pos.coords.accuracy || 40,
          });
        },
        () => {}
      );
    }
    return unsub;
  }, [loadData]);

  const enrichedCases = useMemo(() => {
    return accidents.map((acc) => ({
      ...acc,
      distanceM: haversineDistanceMeters(
        stationLocation.lat,
        stationLocation.lng,
        acc.latitude,
        acc.longitude
      ),
    }));
  }, [accidents, stationLocation]);

  const requestedCases = useMemo(
    () =>
      enrichedCases.filter(
        (c) => c.emergency_requested !== false && c.status !== 'resolved' && c.status !== 'false_alarm'
      ),
    [enrichedCases]
  );

  const nearbyAlerts = useMemo(
    () => [...enrichedCases].filter((c) => c.status !== 'false_alarm').sort((a, b) => a.distanceM - b.distanceM),
    [enrichedCases]
  );

  const handlePinVerify = async (accidentId) => {
    const pin = pinInputs[accidentId] || '';
    try {
      await verifyEmergencyDispatchPin(
        accidentId,
        pin,
        session?.station_name || session?.full_name || 'EMS Unit 108'
      );
      pushToast({
        type: 'success',
        title: 'PIN Verified, Unit Dispatched',
        message: 'Rescue team confirmed and status set to Dispatched.',
      });
      await loadData();
    } catch (err) {
      pushToast({ type: 'error', title: 'PIN Verification Failed', message: err?.message });
    }
  };

  const handleStatusChange = async (id, nextStatus) => {
    try {
      await updateAccidentStatus(id, { status: nextStatus });
      await loadData();
      pushToast({ type: 'success', title: 'Case Status Updated', message: `Marked as ${nextStatus.replace('_', ' ')}` });
    } catch (err) {
      pushToast({ type: 'error', title: 'Update Error', message: err?.message });
    }
  };

  const handleRefreshStationGps = async () => {
    try {
      const gps = await requestCurrentGps();
      setStationLocation({
        lat: gps.lat,
        lng: gps.lng,
        heading: 0,
        accuracy: gps.accuracy || 40,
      });
      setFlyToTarget({ lat: gps.lat, lng: gps.lng, zoom: 15, ts: Date.now() });
      pushToast({ type: 'success', title: 'Unit GPS Updated', message: `${gps.lat}, ${gps.lng}` });
    } catch (err) {
      pushToast({ type: 'warning', title: 'GPS Unavailable', message: err?.message });
    }
  };

  const handleSimulateIncomingSos = async () => {
    try {
      const created = await reportAccident({
        latitude: stationLocation.lat + 0.0021,
        longitude: stationLocation.lng + 0.0016,
        impact_g_force: 4.6,
        speed_before_kmh: 54,
        detection_source: 'simulation',
        status: 'active_sos',
        emergency_contact_name: session?.full_name || 'EMS Control Room',
        emergency_contact_phone: session?.phone || '112',
        driver_name: `${session?.station_name || 'EMS Station'} Dispatch Drill`,
        dispatch_notes: 'Emergency Services dispatch drill.',
      });
      await loadData();
      pushToast({
        type: 'warning',
        title: `Incoming SOS Alert (PIN: ${created.verification_code})`,
        message: 'Verify the 4-digit PIN below to accept dispatch.',
      });
    } catch (err) {
      pushToast({ type: 'error', title: 'Drill Failed', message: err?.message });
    }
  };

  return (
    <main ref={emsRef} className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <section className="glass-panel-strong flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-danger-solid text-text-on-danger">
            <Ambulance className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-text-primary">
              Emergency Services Dispatch Center
            </h1>
            <p className="text-xs text-text-secondary">
              {session?.station_name || 'EMS Rapid Unit 108'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRefreshStationGps}
            className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-default bg-bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-bg-sunken"
          >
            <LocateFixed className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
            My GPS
          </button>
          <button
            type="button"
            onClick={handleSimulateIncomingSos}
            className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-default bg-bg-surface px-3 text-xs font-bold text-text-primary hover:bg-bg-sunken"
          >
            <Siren className="h-3.5 w-3.5 text-danger-text" aria-hidden="true" />
            Dispatch Drill
          </button>
          <button
            type="button"
            onClick={loadData}
            className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-default bg-bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-bg-sunken"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </section>

      <section className="antigravity-perspective grid grid-cols-3 gap-2.5 sm:gap-4">
        <TiltCard className="ems-kpi glass-panel-strong rounded-2xl p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-text-muted">
            Requested Assistance Cases
          </p>
          <p className="font-mono mt-1.5 text-3xl font-extrabold text-danger-text">{requestedCases.length}</p>
        </TiltCard>
        <TiltCard className="ems-kpi glass-panel-strong rounded-2xl p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-text-muted">
            Shield-Verified Incidents
          </p>
          <p className="font-mono mt-1.5 text-3xl font-extrabold text-accent-text">
            {accidents.filter((a) => a.shield_verified).length}
          </p>
        </TiltCard>
        <TiltCard className="ems-kpi glass-panel-strong rounded-2xl p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-text-muted">
            Dispatched / Resolved
          </p>
          <p className="font-mono mt-1.5 text-3xl font-extrabold text-success-text">
            {accidents.filter((a) => ['dispatched', 'on_scene', 'resolved'].includes(a.status)).length}
          </p>
        </TiltCard>
      </section>

      {(activeSection === 'alerts' || activeSection === 'dispatch') && (
        <section className="glass-panel-strong overflow-hidden rounded-3xl">
          <div className="flex items-center justify-between border-b border-separator px-5 py-3">
            <h2 className="text-sm font-bold text-text-primary">
              Nearby Accident Alerts Map ({nearbyAlerts.length})
            </h2>
            <span className="text-xs text-text-muted">Red SOS markers show crash coordinates</span>
          </div>
          <div className="h-[260px] w-full sm:h-[360px]">
            <LeafletMap
              center={[stationLocation.lat, stationLocation.lng]}
              zoom={14}
              potholes={potholes}
              userLocation={stationLocation}
              accidentMarkers={nearbyAlerts}
              flyToTarget={flyToTarget}
            />
          </div>
        </section>
      )}

      <section className="glass-panel-strong rounded-3xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-text-primary">
            <KeyRound className="h-5 w-5 text-accent-text" aria-hidden="true" />
            {activeSection === 'alerts'
              ? 'Nearby Accident Alerts'
              : 'Requested Assistance PIN Verification'}
          </h2>
        </div>

        {nearbyAlerts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border-default bg-bg-sunken p-10 text-center text-sm text-text-muted">
            No active accident requests.
          </div>
        ) : (
          <div className="space-y-3.5">
            {nearbyAlerts.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-border-subtle bg-bg-surface p-4 shadow-sm lg:flex-row lg:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        STATUS_BADGE[item.status] || STATUS_BADGE.active_sos
                      }`}
                    >
                      {item.status.replace('_', ' ')}
                    </span>
                    {item.shield_verified && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-accent-border bg-accent-subtle px-2.5 py-0.5 text-[11px] font-bold text-accent-text">
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        SHIELD VERIFIED
                      </span>
                    )}
                    <span className="text-sm font-bold text-text-primary">{item.driver_name}</span>
                    <span className="font-mono text-xs font-semibold text-accent-text">
                      {formatDistance(item.distanceM)} away
                    </span>
                  </div>

                  <p className="text-xs text-text-secondary">
                    Impact: <strong className="text-danger-text">{item.impact_g_force}G</strong> · Speed:{' '}
                    <strong>{item.speed_before_kmh} km/h</strong> · Coordinates:{' '}
                    <span className="font-mono">
                      {Number(item.latitude).toFixed(5)}, {Number(item.longitude).toFixed(5)}
                    </span>
                  </p>

                  <p className="text-xs text-text-secondary">
                    ICE: <strong>{item.emergency_contact_name}</strong> ({item.emergency_contact_phone}) ·{' '}
                    PIN:{' '}
                    <code className="rounded border border-warning-border bg-warning-subtle px-1.5 py-0.5 font-mono font-bold text-warning-text">
                      {item.verification_code}
                    </code>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {item.status === 'active_sos' || item.status === 'acknowledged' ? (
                    <div className="flex items-center gap-1.5">
                      <label htmlFor={`pin-${item.id}`} className="visually-hidden">
                        Enter 4-digit PIN for {item.driver_name}
                      </label>
                      <input
                        id={`pin-${item.id}`}
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="4-digit PIN"
                        value={pinInputs[item.id] ?? ''}
                        onChange={(e) =>
                          setPinInputs((p) => ({ ...p, [item.id]: e.target.value }))
                        }
                        className="font-mono h-10 w-28 rounded-xl border border-border-default bg-bg-surface px-3 text-center text-sm font-bold tracking-widest text-text-primary"
                      />
                      <button
                        type="button"
                        onClick={() => handlePinVerify(item.id)}
                        className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-accent-solid px-3.5 text-xs font-bold text-text-on-accent hover:bg-accent-solid-hover"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Verify &amp; Dispatch
                      </button>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => {
                      if (activeSection === 'cases') {
                        onChangeSection?.('alerts');
                      }
                      setFlyToTarget({ lat: item.latitude, lng: item.longitude, zoom: 17, ts: Date.now() });
                    }}
                    className="flex h-10 cursor-pointer items-center gap-1 rounded-xl border border-border-default bg-bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-bg-sunken"
                  >
                    <MapPin className="h-3.5 w-3.5 text-danger-text" aria-hidden="true" />
                    Locate
                  </button>

                  {String(item.emergency_contact_phone || '').replace(/[^\d+]/g, '') && (
                    <a
                      href={`tel:${String(item.emergency_contact_phone).replace(/[^\d+]/g, '')}`}
                      className="flex h-10 items-center gap-1 rounded-xl bg-danger-solid px-3 text-xs font-bold text-text-on-danger hover:bg-danger-solid-hover"
                    >
                      <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                      Call
                    </a>
                  )}

                  <select
                    aria-label={`Update status for ${item.driver_name}`}
                    value={item.status}
                    onChange={(e) => handleStatusChange(item.id, e.target.value)}
                    className="h-10 cursor-pointer rounded-xl border border-border-default bg-bg-surface px-2.5 text-xs font-semibold text-text-primary"
                  >
                    <option value="active_sos">Active SOS</option>
                    <option value="acknowledged">Acknowledged</option>
                    <option value="dispatched">Dispatched</option>
                    <option value="on_scene">On Scene</option>
                    <option value="resolved">Resolved</option>
                    <option value="false_alarm">False Alarm</option>
                  </select>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
