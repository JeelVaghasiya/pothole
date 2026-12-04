import React, { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  ShieldCheck,
  MapPin,
  Send,
  Activity,
} from 'lucide-react';
import { playSosBeep } from '../lib/audioAlerts';

export default function AccidentSosDialog({
  open,
  accidentContext,
  contact,
  driverName = 'Driver',
  onCancelFalseAlarm,
  onDispatchSos,
  onCloseAfterDispatch,
}) {
  const dialogRef = useRef(null);
  const countdownSec = Number(contact?.auto_sos_countdown_sec || 15);
  const [secondsLeft, setSecondsLeft] = useState(countdownSec);
  const [phase, setPhase] = useState('countdown'); // countdown | sending

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setSecondsLeft(countdownSec);
      setPhase('countdown');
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
    if (saved) {
      onCloseAfterDispatch?.(saved);
    } else {
      setPhase('countdown');
    }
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
  const displayDriver = driverName || contact?.driver_name || 'Driver';
  const baseOrigin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const previewLink = `${baseOrigin}/track/live`;
  const alertReason =
    accidentContext?.detectionSource === 'shake_sos'
      ? 'Phone Shake'
      : accidentContext?.detectionSource === 'manual_sos'
      ? 'Manual SOS'
      : 'Impact Detected';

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
                Emergency Help Alert
              </p>
              <h1 id="sos-dialog-title" className="text-xl font-bold leading-tight text-text-on-danger">
                {phase === 'sending' ? 'Sending Live Location...' : `Auto-SOS in ${secondsLeft}s`}
              </h1>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-6">
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-2xl border border-border-dark-subtle bg-bg-dark p-3.5">
              <p className="text-[11px] font-medium text-text-inverse-muted">Alert Type</p>
              <p className="mt-1 text-sm font-bold text-text-inverse">{alertReason}</p>
            </div>
            <div className="rounded-2xl border border-border-dark-subtle bg-bg-dark p-3.5">
              <p className="text-[11px] font-medium text-text-inverse-muted">Vehicle Speed</p>
              <p className="font-mono mt-0.5 text-lg font-bold text-warning-border">
                {accidentContext?.speedBeforeKmh ?? 0} <span className="text-xs">km/h</span>
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-4 text-text-primary shadow-sm">
            <div className="rounded-2xl bg-accent-solid px-4 py-3 text-xs leading-relaxed text-text-on-accent">
              Looks like <strong>{displayDriver}</strong> has probably been in a crash. You can track
              them here:
              <span className="mt-1 block break-all font-mono text-[11px] underline opacity-95">
                {previewLink}
              </span>
            </div>
            <p className="mt-3 text-sm font-bold text-text-primary">
              RoadKavach notifies your emergency contacts
            </p>
            <p className="mt-0.5 text-xs text-text-secondary">
              After {secondsLeft}s, a notification with a live location tracking link is sent to{' '}
              <strong>{contact?.primary_name?.trim() || 'your emergency contacts'}</strong>.
            </p>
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
              Sending live GPS to Emergency Services &amp; your emergency contact...
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
