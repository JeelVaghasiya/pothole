import React, { useEffect, useRef, useState } from 'react';
import {
  Ambulance,
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Navigation,
  PhoneCall,
  Siren,
  X,
} from 'lucide-react';
import LeafletMap from './LeafletMap';
import {
  buildCrashAlertMessage,
  buildTrackingUrl,
  getStatusLabelForFamily,
} from '../lib/sosMatching';

export default function FamilySosTrackingDialog({
  alert,
  userLocation,
  onNavigateToAlert,
  onDismiss,
}) {
  const dialogRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (alert) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setMapReady(true);
    } else {
      setMapReady(false);
      if (dialog.open) {
        dialog.returnValue = '';
        dialog.close();
      }
    }
  }, [alert]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleCancel = (e) => {
      e.preventDefault();
      onDismiss?.(alert?.id);
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [alert?.id, onDismiss]);

  if (!alert) return null;

  const numLat = Number(alert.latitude);
  const numLng = Number(alert.longitude);
  const safeLat = Number.isFinite(numLat) ? numLat : 23.0225;
  const safeLng = Number.isFinite(numLng) ? numLng : 72.5714;
  const lat = safeLat.toFixed(6);
  const lng = safeLng.toFixed(6);
  const gmapsUrl = `https://maps.google.com/?q=${lat},${lng}`;
  const trackingUrl = buildTrackingUrl(alert.id);
  const alertMessage = buildCrashAlertMessage({
    driverName: alert.driver_name,
    incidentId: alert.id,
  });
  const statusText = getStatusLabelForFamily(alert.status);
  const cleanContactPhone = String(alert.emergency_contact_phone || '').replace(/[^\d+]/g, '');

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(alertMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="family-sos-title"
      className="w-full max-w-lg rounded-3xl shadow-2xl"
    >
      <div className="overflow-hidden rounded-3xl border border-danger-border bg-bg-surface text-text-primary shadow-2xl">
        {/* Urgent Red Header */}
        <div className="flex items-start justify-between gap-3 bg-danger-solid px-5 py-4 text-text-on-danger sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-bg-dark-sunken/25">
              <Siren className="h-6 w-6 text-text-on-danger" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider opacity-90">
                Emergency Contact Live Alert
              </p>
              <h1 id="family-sos-title" className="text-lg font-extrabold leading-tight sm:text-xl">
                {alert.driver_name} triggered SOS
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDismiss?.(alert.id)}
            aria-label="Close live tracking alert"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-bg-dark-sunken/20 text-text-on-danger hover:bg-bg-dark-sunken/40"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 p-5 sm:p-6">
          {/* Ather-Style Crash Alert Message + Link */}
          <div className="rounded-2xl bg-accent-solid p-4 text-text-on-accent shadow-sm">
            <p className="text-xs leading-relaxed sm:text-sm">
              Looks like <strong>{alert.driver_name}</strong> has probably been in a crash. You can
              track them here:
            </p>
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-bg-dark-sunken/30 px-3 py-2">
              <a
                href={trackingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="truncate font-mono text-[11px] underline"
              >
                {trackingUrl}
              </a>
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-bg-surface px-2 py-1 text-[10px] font-bold text-text-primary"
              >
                {copied ? <Check className="h-3 w-3 text-success-text" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Auto-ESV Status Guarantee */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-success-border bg-success-subtle px-4 py-3 text-xs text-success-text">
            <span className="flex items-center gap-2 font-bold">
              <Ambulance className="h-4 w-4 shrink-0" aria-hidden="true" />
              {statusText}
            </span>
            <span className="font-mono rounded-full border border-success-border bg-bg-surface px-2.5 py-0.5 text-[11px] font-extrabold text-text-primary">
              Ref #{alert.verification_code}
            </span>
          </div>

          {/* Live Map Location */}
          <div className="overflow-hidden rounded-2xl border border-border-default bg-bg-sunken">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-separator bg-bg-surface px-3.5 py-2 text-xs">
              <span className="flex items-center gap-1.5 font-bold text-text-primary">
                <MapPin className="h-3.5 w-3.5 text-danger-text" aria-hidden="true" />
                Live Crash Coordinates
              </span>
              <span className="font-mono font-semibold text-accent-text">
                {lat}, {lng}
              </span>
            </div>
            <div className="h-52 w-full sm:h-60">
              {mapReady && (
                <LeafletMap
                  center={[safeLat, safeLng]}
                  zoom={16}
                  userLocation={userLocation}
                  accidentMarkers={[alert]}
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl border border-border-subtle bg-bg-sunken p-3">
              <p className="text-[11px] font-semibold text-text-muted">Recorded Speed</p>
              <p className="font-mono mt-0.5 text-base font-bold text-text-primary">
                {alert.speed_before_kmh || 0} km/h
              </p>
            </div>
            <div className="rounded-2xl border border-border-subtle bg-bg-sunken p-3">
              <p className="text-[11px] font-semibold text-text-muted">Triggered Time</p>
              <p className="mt-0.5 text-sm font-bold text-text-primary">
                {new Date(alert.triggered_at || Date.now()).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            </div>
          </div>

          {/* Direct Actions — Navigate & Track Live */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigateToAlert?.(alert)}
              className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-accent-solid px-4 py-3 text-sm font-bold text-text-on-accent shadow-sm hover:bg-accent-solid-hover"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              Track &amp; Navigate to Location
            </button>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <a
                href={gmapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-default bg-bg-surface px-4 text-xs font-bold text-text-primary hover:bg-bg-sunken"
              >
                <ExternalLink className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
                Open Google Maps
              </a>

              {cleanContactPhone ? (
                <a
                  href="tel:112"
                  className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-danger-border bg-danger-subtle px-4 text-xs font-bold text-danger-text hover:bg-danger-solid hover:text-text-on-danger"
                >
                  <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                  Call Emergency (112)
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => onDismiss?.(alert.id)}
                  className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-border-default bg-bg-surface px-4 text-xs font-semibold text-text-secondary hover:bg-bg-sunken"
                >
                  Acknowledge Alert
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
