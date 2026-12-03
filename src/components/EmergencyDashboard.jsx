import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ambulance,
  CheckCircle2,
  KeyRound,
  MapPin,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import LeafletMap from './LeafletMap';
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
  active_sos: 'bg-red-500/15 text-red-700 border-red-500/30',
  acknowledged: 'bg-amber-500/15 text-amber-800 border-amber-500/30',
  dispatched: 'bg-blue-500/15 text-blue-700 border-blue-500/30',
  on_scene: 'bg-indigo-500/15 text-indigo-700 border-indigo-500/30',
  resolved: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
  false_alarm: 'bg-slate-500/15 text-slate-700 border-slate-500/30',
};

export default function EmergencyDashboard({ session, activeSection, pushToast }) {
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
        title: 'PIN Verified — Unit Dispatched',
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

  const handleSimulateIncomingSos = async () => {
    const created = await reportAccident({
      latitude: stationLocation.lat + 0.0021,
      longitude: stationLocation.lng + 0.0016,
      impact_g_force: 4.6,
      speed_before_kmh: 54,
      detection_source: 'simulation',
      status: 'active_sos',
      emergency_contact_name: 'Priya Patel',
      emergency_contact_phone: '+91 98765 43210',
      driver_name: 'Demo Driver (Ashram Rd)',
      dispatch_notes: 'Simulated collision SOS for Emergency Services verification.',
    });
    await loadData();
    pushToast({
      type: 'warning',
      title: `Incoming SOS Alert (PIN: ${created.verification_code})`,
      message: 'Verify the 4-digit PIN below to accept dispatch.',
    });
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      {/* EMS Header Strip */}
      <section className="glass-panel-strong flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-600 text-white shadow-md shadow-red-600/25">
            <Ambulance className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Emergency Services Dispatch Center
            </h1>
            <p className="text-xs text-slate-600">
              {session?.station_name || 'EMS Rapid Unit 108'} · Unique PIN verification (Uber/Ola style) &amp; live accident alerts
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSimulateIncomingSos}
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3.5 text-xs font-bold text-red-700 hover:bg-red-100"
          >
            <Siren className="h-4 w-4" aria-hidden="true" />
            Simulate Incoming SOS
          </button>
          <button
            type="button"
            onClick={loadData}
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </section>

      {/* Summary KPIs */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="glass-panel-strong rounded-2xl p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Requested Assistance Cases
          </p>
          <p className="font-mono mt-1.5 text-3xl font-extrabold text-red-600">{requestedCases.length}</p>
          <p className="text-xs text-slate-600">Active SOS &amp; Shield-verified emergencies</p>
        </div>
        <div className="glass-panel-strong rounded-2xl p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Shield-Verified Incidents
          </p>
          <p className="font-mono mt-1.5 text-3xl font-extrabold text-indigo-600">
            {accidents.filter((a) => a.shield_verified).length}
          </p>
          <p className="text-xs text-slate-600">Verified by emergency contacts in Shield</p>
        </div>
        <div className="glass-panel-strong rounded-2xl p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Dispatched / Resolved
          </p>
          <p className="font-mono mt-1.5 text-3xl font-extrabold text-emerald-600">
            {accidents.filter((a) => ['dispatched', 'on_scene', 'resolved'].includes(a.status)).length}
          </p>
          <p className="text-xs text-slate-600">Cases with verified PIN handoff</p>
        </div>
      </section>

      {/* Map of Nearby Accident Alerts */}
      {(activeSection === 'alerts' || activeSection === 'dispatch') && (
        <section className="glass-panel-strong overflow-hidden rounded-3xl">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
            <h2 className="text-sm font-bold text-slate-900">
              Nearby Accident Alerts Map ({nearbyAlerts.length})
            </h2>
            <span className="text-xs text-slate-500">Red SOS pulses show active crash coordinates</span>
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

      {/* Unique Code System & Requested Assistance Cases */}
      <section className="glass-panel-strong rounded-3xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <KeyRound className="h-5 w-5 text-blue-600" aria-hidden="true" />
              {activeSection === 'alerts'
                ? 'Nearby Accident Alerts'
                : 'Requested Assistance Cases — Unique Code Verification'}
            </h2>
            <p className="text-xs text-slate-600">
              Similar to Uber/Ola ride PIN verification: enter the incident&apos;s 4-digit code to verify handoff and dispatch.
            </p>
          </div>
        </div>

        {nearbyAlerts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center text-sm text-slate-600">
            No accident alerts right now. Click <strong>Simulate Incoming SOS</strong> above or trigger an SOS from the Driver dashboard to test.
          </div>
        ) : (
          <div className="space-y-3.5">
            {nearbyAlerts.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center"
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
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        SHIELD VERIFIED
                      </span>
                    )}
                    <span className="text-sm font-bold text-slate-900">{item.driver_name}</span>
                    <span className="font-mono text-xs font-semibold text-blue-700">
                      {formatDistance(item.distanceM)} away
                    </span>
                  </div>

                  <p className="text-xs text-slate-700">
                    Impact: <strong className="text-red-600">{item.impact_g_force}G</strong> · Speed:{' '}
                    <strong>{item.speed_before_kmh} km/h</strong> · Coordinates:{' '}
                    <span className="font-mono">
                      {Number(item.latitude).toFixed(5)}, {Number(item.longitude).toFixed(5)}
                    </span>
                  </p>

                  <p className="text-xs text-slate-600">
                    ICE Contact: <strong>{item.emergency_contact_name}</strong> ({item.emergency_contact_phone}) ·{' '}
                    Incident PIN (demo display):{' '}
                    <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono font-bold text-amber-900">
                      {item.verification_code}
                    </code>
                  </p>
                </div>

                {/* Uber/Ola Style PIN Verification & Action Controls */}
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
                        className="font-mono h-10 w-28 rounded-xl border border-slate-300 px-3 text-center text-sm font-bold tracking-widest"
                      />
                      <button
                        type="button"
                        onClick={() => handlePinVerify(item.id)}
                        className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Verify &amp; Dispatch
                      </button>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() =>
                      setFlyToTarget({ lat: item.latitude, lng: item.longitude, zoom: 17, ts: Date.now() })
                    }
                    className="flex h-10 cursor-pointer items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <MapPin className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                    Locate
                  </button>

                  <a
                    href={`tel:${String(item.emergency_contact_phone).replace(/[^\d+]/g, '')}`}
                    className="flex h-10 items-center gap-1 rounded-xl bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700"
                  >
                    <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                    Call
                  </a>

                  <select
                    aria-label={`Update status for ${item.driver_name}`}
                    value={item.status}
                    onChange={(e) => handleStatusChange(item.id, e.target.value)}
                    className="h-10 cursor-pointer rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold"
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
