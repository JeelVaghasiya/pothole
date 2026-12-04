import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Ambulance,
  ArrowLeft,
  Bike,
  Car,
  Check,
  Copy,
  ExternalLink,
  Footprints,
  MapPin,
  Navigation,
  PhoneCall,
  Siren,
} from 'lucide-react';
import LeafletMap from '../components/LeafletMap';
import { BrandEmblem, BrandWordmark } from '../components/BrandEmblem';
import { getBestGpsFix } from '../lib/gps';
import { fetchMultiModalRoutes, formatDuration } from '../lib/routing';
import { formatDistance } from '../lib/geo';
import {
  buildCrashAlertMessage,
  buildTrackingUrl,
  getStatusLabelForFamily,
} from '../lib/sosMatching';
import {
  fetchAccidentById,
  startBackgroundSync,
  subscribeToAccidents,
} from '../services/dataService';

const MODE_ICON = {
  car: Car,
  bike: Bike,
  walk: Footprints,
};

export default function TrackIncidentPage() {
  const { incidentId } = useParams();
  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewerCoords, setViewerCoords] = useState(null);
  const [routesByMode, setRoutesByMode] = useState(null);
  const [travelMode, setTravelMode] = useState('car');
  const [copied, setCopied] = useState(false);

  const loadIncident = useCallback(async () => {
    try {
      const data = await fetchAccidentById(incidentId);
      setIncident(data);
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    loadIncident();
    const unsub = subscribeToAccidents(() => {
      loadIncident();
    });
    const stopBgSync = startBackgroundSync(loadIncident, 6000);
    return () => {
      unsub();
      stopBgSync();
    };
  }, [loadIncident]);

  useEffect(() => {
    let active = true;
    getBestGpsFix(3000)
      .then((gps) => {
        if (active) setViewerCoords({ lat: gps.lat, lng: gps.lng, accuracy: gps.accuracy });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!viewerCoords || !incident?.latitude || !incident?.longitude) return;
    fetchMultiModalRoutes(viewerCoords, {
      lat: Number(incident.latitude),
      lng: Number(incident.longitude),
      label: `${incident.driver_name} Location`,
    }).then((res) => {
      if (res) setRoutesByMode(res);
    });
  }, [viewerCoords?.lat, viewerCoords?.lng, incident?.latitude, incident?.longitude, incident?.driver_name]);

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-bg-page text-sm font-semibold text-text-secondary">
        Loading live crash location...
      </div>
    );
  }

  if (!incident) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-bg-page px-4 text-center">
        <BrandEmblem className="h-12 w-12" />
        <h1 className="text-xl font-bold text-text-primary">Incident Link Unavailable</h1>
        <p className="max-w-md text-sm text-text-secondary">
          This SOS tracking link may have expired or is invalid.
        </p>
        <Link
          to="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent-solid px-5 text-xs font-bold text-text-on-accent"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Open RoadKavachIndia
        </Link>
      </div>
    );
  }

  const lat = Number(incident.latitude).toFixed(6);
  const lng = Number(incident.longitude).toFixed(6);
  const trackingUrl = buildTrackingUrl(incident.id);
  const shareMessage = buildCrashAlertMessage({
    driverName: incident.driver_name,
    incidentId: incident.id,
  });
  const activeRoute = routesByMode?.[travelMode] || null;
  const gmapsDirUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${
    travelMode === 'walk' ? 'walking' : travelMode === 'bike' ? 'two-wheeler' : 'driving'
  }`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="min-h-[100dvh] bg-bg-page text-text-primary">
      <header className="border-b border-separator bg-bg-surface px-4 py-3 sm:px-8">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2 text-sm font-bold text-text-primary">
            <BrandEmblem className="h-8 w-8" />
            <BrandWordmark compact={true} />
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-danger-border bg-danger-subtle px-3 py-1 text-xs font-bold text-danger-text">
            <Siren className="h-3.5 w-3.5" aria-hidden="true" />
            Live Crash Alert
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        {/* Ather-Style Crash Alert Bubble Card */}
        <section className="rounded-3xl border border-border-subtle bg-bg-surface p-5 shadow-md sm:p-7">
          <div className="rounded-2xl bg-accent-solid p-4 text-text-on-accent shadow-sm sm:p-5">
            <p className="text-sm font-semibold leading-relaxed sm:text-base">
              Looks like <strong>{incident.driver_name}</strong> has probably been in a crash. You can
              track them here:
            </p>
            <p className="mt-2 break-all font-mono text-xs underline opacity-95 sm:text-sm">
              {trackingUrl}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 rounded-full border border-success-border bg-success-subtle px-3.5 py-1.5 text-xs font-bold text-success-text">
              <Ambulance className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{getStatusLabelForFamily(incident.status)}</span>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border-default bg-bg-sunken px-3.5 text-xs font-semibold text-text-primary hover:bg-border-subtle"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-success-text" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Link Copied' : 'Copy Alert & Link'}
            </button>
          </div>
        </section>

        {/* Live Map & Travel Mode Distances */}
        <section className="overflow-hidden rounded-3xl border border-border-subtle bg-bg-surface shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-separator px-5 py-3.5 text-xs">
            <span className="flex items-center gap-1.5 font-bold text-text-primary">
              <MapPin className="h-4 w-4 text-danger-text" aria-hidden="true" />
              Live Location ({lat}, {lng})
            </span>
            <span className="text-text-secondary">
              Speed: <strong className="font-mono text-text-primary">{incident.speed_before_kmh || 0} km/h</strong>
            </span>
          </div>

          <div className="h-72 w-full sm:h-96">
            <LeafletMap
              center={[Number(incident.latitude), Number(incident.longitude)]}
              zoom={16}
              userLocation={viewerCoords}
              accidentMarkers={[incident]}
              destination={
                viewerCoords
                  ? {
                      lat: Number(incident.latitude),
                      lng: Number(incident.longitude),
                      label: `${incident.driver_name} Crash Site`,
                    }
                  : null
              }
              routeCoords={activeRoute?.coords || null}
              routeTravelMode={travelMode}
            />
          </div>

          {routesByMode && (
            <div className="border-t border-separator bg-bg-sunken/70 p-4">
              <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-text-muted">
                Travel Distance &amp; Time From Your Location
              </p>
              <div role="tablist" aria-label="Travel mode" className="grid grid-cols-3 gap-2">
                {[
                  { id: 'car', label: 'Car' },
                  { id: 'bike', label: 'Bike' },
                  { id: 'walk', label: 'Walk' },
                ].map(({ id, label }) => {
                  const Icon = MODE_ICON[id];
                  const rt = routesByMode[id];
                  const active = travelMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTravelMode(id)}
                      className={`flex cursor-pointer flex-col items-center rounded-2xl border p-2.5 text-xs transition-colors ${
                        active
                          ? 'border-accent-solid bg-accent-solid text-text-on-accent shadow-sm'
                          : 'border-border-default bg-bg-surface text-text-primary hover:bg-bg-sunken'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span className="mt-1 font-bold">{label}</span>
                      {rt && (
                        <span className="font-mono text-[11px] opacity-90">
                          {formatDuration(rt.durationSec)} · {formatDistance(rt.distanceM)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-3 border-t border-separator p-4 sm:p-5">
            <a
              href={gmapsDirUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-accent-solid px-5 text-sm font-bold text-text-on-accent hover:bg-accent-solid-hover"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              Navigate in Google Maps
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <a
              href="tel:112"
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-danger-solid px-5 text-sm font-bold text-text-on-danger hover:bg-danger-solid-hover"
            >
              <PhoneCall className="h-4 w-4" aria-hidden="true" />
              Call 112
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
