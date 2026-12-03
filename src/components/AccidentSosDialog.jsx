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
      <div className="overflow-hidden rounded-3xl border-2 border-red-500/60 bg-slate-950 text-white shadow-2xl">
        {/* Urgent Header */}
        <div className="bg-gradient-to-r from-red-600 via-red-700 to-rose-700 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20">
              <AlertOctagon className="h-7 w-7 text-white" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-wider uppercase text-red-100">
                {phase === 'dispatched' ? 'Emergency Alert Logged & Active' : 'Collision / Severe Impact Detected'}
              </p>
              <h1 id="sos-dialog-title" className="text-xl font-bold leading-tight text-white">
                {phase === 'dispatched'
                  ? 'Emergency Contact Notified'
                  : `Auto-SOS in ${secondsLeft}s`}
              </h1>
            </div>
          </div>
        </div>

        {/* Telemetry Summary */}
        <div className="space-y-4 p-6">
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <p className="text-[11px] font-medium text-slate-400">Impact Force</p>
              <p className="font-mono mt-0.5 text-lg font-bold text-red-400">
                {accidentContext?.impactGForce ?? 0}G
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <p className="text-[11px] font-medium text-slate-400">Pre-Impact</p>
              <p className="font-mono mt-0.5 text-lg font-bold text-amber-300">
                {accidentContext?.speedBeforeKmh ?? 0} <span className="text-xs">km/h</span>
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <p className="text-[11px] font-medium text-slate-400">Trigger</p>
              <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-slate-200">
                {accidentContext?.detectionSource?.replace('_', ' ') || 'Sensor'}
              </p>
            </div>
          </div>

          {/* Emergency Contact Card */}
          <div className="rounded-2xl border border-white/10 bg-slate-900/90 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Primary Emergency Contact
                </p>
                <p className="mt-1 text-base font-bold text-white">
                  {contact?.primary_name || 'Emergency Contact'}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    ({contact?.primary_relation || 'ICE'})
                  </span>
                </p>
                <p className="font-mono text-sm text-sky-300">{contact?.primary_phone || 'Not configured'}</p>
              </div>
              <Activity className="h-5 w-5 text-red-400" aria-hidden="true" />
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-2.5 text-xs text-slate-300">
              <MapPin className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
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
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3.5 text-base font-bold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                I&apos;m OK — Cancel SOS Alert
              </button>

              <button
                type="button"
                onClick={handleDispatchNow}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-red-500/50 bg-red-600/20 px-5 py-3 text-sm font-semibold text-red-200 transition-colors hover:bg-red-600/35"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Send Emergency Alert Now
              </button>
            </div>
          )}

          {phase === 'sending' && (
            <div className="rounded-2xl bg-red-500/15 p-4 text-center text-sm font-semibold text-red-200">
              Logging incident GPS telemetry &amp; notifying emergency contact...
            </div>
          )}

          {phase === 'dispatched' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
                <p>
                  Incident logged{dispatchedRecord?.id ? ` (#${String(dispatchedRecord.id).slice(0, 8)})` : ''} with
                  live coordinates and shared with Emergency Services.
                </p>
                <div className="mt-2 flex items-center justify-between rounded-xl bg-slate-950/70 px-3 py-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    Shield / EMS Verification Code:
                  </span>
                  <span className="font-mono text-lg font-extrabold tracking-widest text-amber-300">
                    {pinCode}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {cleanPhone && (
                  <a
                    href={`tel:${cleanPhone}`}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-red-500"
                  >
                    <PhoneCall className="h-4 w-4" aria-hidden="true" />
                    Call {contact?.primary_name?.split(' ')[0] || 'Contact'}
                  </a>
                )}

                {cleanPhone && (
                  <a
                    href={`sms:${cleanPhone}?body=${smsBody}`}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-blue-500"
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
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'SOS Coordinates Copied' : 'Copy SOS Details'}
                </button>

                <button
                  type="button"
                  onClick={onCloseAfterDispatch}
                  className="min-h-11 cursor-pointer rounded-xl bg-slate-800 px-5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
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
