import React, { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  PhoneCall,
  MessageSquare,
  ShieldCheck,
  MapPin,
  Copy,
  Check,
  Send,
  Activity,
} from 'lucide-react';
import { playSosBeep } from '../lib/audioAlerts';

export default function AccidentSosDialog({
  open,
  accidentContext,
  contact,
  onCancelFalseAlarm,
  onDispatchSos,
  onCloseAfterDispatch,
}) {
  const dialogRef = useRef(null);
  const countdownSec = Number(contact?.auto_sos_countdown_sec || 15);
  const [secondsLeft, setSecondsLeft] = useState(countdownSec);
  const [phase, setPhase] = useState('countdown'); // countdown | sending | dispatched
  const [dispatchedRecord, setDispatchedRecord] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setSecondsLeft(countdownSec);
      setPhase('countdown');
      setDispatchedRecord(null);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [open, countdownSec]);

  // Prevent accidental Esc dismissal while countdown is active without explicit Cancel click
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleCancel = (e) => {
      if (phase === 'countdown') {
        e.preventDefault();
      } else {
        onCloseAfterDispatch?.();
      }
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [phase, onCloseAfterDispatch]);

  const handleDispatchNow = async () => {
    if (phase !== 'countdown') return;
    setPhase('sending');
    const saved = await onDispatchSos(accidentContext);
    setDispatchedRecord(saved);
    setPhase('dispatched');
  };

  useEffect(() => {
    if (!open || phase !== 'countdown') return;

    playSosBeep();
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        playSosBeep();
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [open, phase]);

  useEffect(() => {
    if (open && phase === 'countdown' && secondsLeft === 0) {
      handleDispatchNow();
    }
  }, [open, phase, secondsLeft]);

  const lat = accidentContext?.lat?.toFixed(6) ?? '0.000000';
  const lng = accidentContext?.lng?.toFixed(6) ?? '0.000000';
  const mapsUrl = `https://maps.google.com/?q=${lat},${lng}`;
  const cleanPhone = (contact?.primary_phone || '').replace(/[^\d+]/g, '');
  const pinCode = dispatchedRecord?.verification_code || '----';
  const smsBody = encodeURIComponent(
    `EMERGENCY SOS from ${contact?.driver_name || 'RoadKavachIndia Driver'}: Possible vehicle accident detected (${accidentContext?.impactGForce || 0}G impact at ${accidentContext?.speedBeforeKmh || 0} km/h). Verification Code for Shield: ${pinCode}. Live GPS: ${mapsUrl}`
  );

  const handleCopySos = async () => {
    const text = `EMERGENCY SOS - ${contact?.driver_name || 'Driver'}\nVerification Code: ${pinCode}\nImpact: ${accidentContext?.impactGForce || 0}G\nCoordinates: ${lat}, ${lng}\nMap: ${mapsUrl}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="sos-dialog-title"
      closedby="none"
      className="w-full max-w-lg rounded-3xl shadow-2xl"
    >
      <div className="overflow-hidden rounded-3xl border border-danger-border bg-bg-dark-sunken text-text-inverse shadow-2xl">
        <div className="bg-danger-solid px-6 py-5 text-text-on-danger">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-bg-dark-sunken/25">
              <AlertOctagon className="h-7 w-7 text-text-on-danger" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-wider uppercase opacity-90">
                {phase === 'dispatched' ? 'Emergency Alert Logged & Active' : 'Collision / Severe Impact Detected'}
              </p>
              <h1 id="sos-dialog-title" className="text-xl font-bold leading-tight text-text-on-danger">
                {phase === 'dispatched'
                  ? 'Emergency Contact Notified'
                  : `Auto-SOS in ${secondsLeft}s`}
              </h1>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-6">
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-2xl border border-border-dark-subtle bg-bg-dark p-3">
              <p className="text-[11px] font-medium text-text-inverse-muted">Impact Force</p>
              <p className="font-mono mt-0.5 text-lg font-bold text-danger-border">
                {accidentContext?.impactGForce ?? 0}G
              </p>
            </div>
            <div className="rounded-2xl border border-border-dark-subtle bg-bg-dark p-3">
              <p className="text-[11px] font-medium text-text-inverse-muted">Pre-Impact</p>
              <p className="font-mono mt-0.5 text-lg font-bold text-warning-border">
                {accidentContext?.speedBeforeKmh ?? 0} <span className="text-xs">km/h</span>
              </p>
            </div>
            <div className="rounded-2xl border border-border-dark-subtle bg-bg-dark p-3">
              <p className="text-[11px] font-medium text-text-inverse-muted">Trigger</p>
              <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-text-inverse">
                {accidentContext?.detectionSource?.replace('_', ' ') || 'Sensor'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-border-dark-subtle bg-bg-dark p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-text-inverse-muted">
                  Primary Emergency Contact
                </p>
                <p className="mt-1 text-base font-bold text-text-inverse">
                  {contact?.primary_name?.trim() || 'Emergency Helpline (112)'}{' '}
                  <span className="text-xs font-normal text-text-inverse-muted">
                    ({contact?.primary_relation || 'ICE'})
                  </span>
                </p>
                <p className="font-mono text-sm text-accent-on-dark">
                  {contact?.primary_phone?.trim() || '112 (Save personal SOS number in Profile)'}
                </p>
              </div>
              <Activity className="h-5 w-5 text-danger-border" aria-hidden="true" />
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-border-dark-subtle pt-2.5 text-xs text-text-inverse-muted">
              <MapPin className="h-4 w-4 shrink-0 text-danger-border" aria-hidden="true" />
              <span className="font-mono truncate">
                {lat}, {lng}
              </span>
            </div>
          </div>

          {phase === 'countdown' && (
            <div className="space-y-3 pt-1">
              <button
                type="button"
                autoFocus
                onClick={onCancelFalseAlarm}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-success-solid px-5 py-3.5 text-base font-bold text-text-on-success transition-colors hover:bg-success-solid-hover"
              >
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                I&apos;m OK, Cancel SOS
              </button>

              <button
                type="button"
                onClick={handleDispatchNow}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-danger-border bg-bg-dark px-5 py-3 text-sm font-semibold text-danger-border transition-colors hover:bg-danger-solid hover:text-text-on-danger"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Send Emergency Alert Now
              </button>
            </div>
          )}

          {phase === 'sending' && (
            <div className="rounded-2xl border border-danger-border bg-bg-dark p-4 text-center text-sm font-semibold text-text-inverse">
              Logging incident GPS telemetry &amp; notifying emergency contact...
            </div>
          )}

          {phase === 'dispatched' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-success-border bg-bg-dark p-3.5 text-xs text-text-inverse">
                <p>
                  Incident logged{dispatchedRecord?.id ? ` (#${String(dispatchedRecord.id).slice(0, 8)})` : ''} with
                  live coordinates and shared with Emergency Services.
                </p>
                <div className="mt-2 flex items-center justify-between rounded-xl bg-bg-dark-sunken px-3 py-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-text-inverse-muted">
                    Shield / EMS Verification Code:
                  </span>
                  <span className="font-mono text-lg font-extrabold tracking-widest text-warning-border">
                    {pinCode}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {cleanPhone && (
                  <a
                    href={`tel:${cleanPhone}`}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-danger-solid px-4 py-3 text-sm font-bold text-text-on-danger transition-colors hover:bg-danger-solid-hover"
                  >
                    <PhoneCall className="h-4 w-4" aria-hidden="true" />
                    Call {contact?.primary_name?.split(' ')[0] || 'Contact'}
                  </a>
                )}

                {cleanPhone && (
                  <a
                    href={`sms:${cleanPhone}?body=${smsBody}`}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-accent-solid px-4 py-3 text-sm font-bold text-text-on-accent transition-colors hover:bg-accent-solid-hover"
                  >
                    <MessageSquare className="h-4 w-4" aria-hidden="true" />
                    Send GPS SMS
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopySos}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border-dark bg-bg-dark px-4 py-2 text-xs font-semibold text-text-inverse transition-colors hover:bg-bg-dark-raised"
                >
                  {copied ? <Check className="h-4 w-4 text-success-border" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'SOS Coordinates Copied' : 'Copy SOS Details'}
                </button>

                <button
                  type="button"
                  onClick={onCloseAfterDispatch}
                  className="min-h-11 cursor-pointer rounded-xl bg-bg-surface px-5 py-2 text-xs font-semibold text-text-primary transition-colors hover:bg-bg-sunken"
                >
                  Return to Map
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
