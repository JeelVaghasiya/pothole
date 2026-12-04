import { useCallback, useEffect, useRef, useState } from 'react';
import { calculateBearing, haversineDistanceMeters } from '../lib/geo';
import { requestCurrentGps } from '../lib/gps';
import { DEFAULT_COORDS } from '../services/dataService';

const GRAVITY = 9.80665;

export function useDriverTelemetry({ impactThresholdG = 3.2, onAccidentDetected }) {
  const [location, setLocation] = useState({
    lat: DEFAULT_COORDS.lat,
    lng: DEFAULT_COORDS.lng,
    speedKmh: 0,
    heading: 18,
    accuracy: 35,
    source: 'default',
    timestamp: Date.now(),
  });
  const [gpsStatus, setGpsStatus] = useState('initializing'); // initializing | live | denied
  const [gpsError, setGpsError] = useState('');
  const [followUser, setFollowUser] = useState(true);

  // Background motion & brisk phone shake SOS state
  const [motionSupported, setMotionSupported] = useState(
    () => typeof window !== 'undefined' && 'DeviceMotionEvent' in window
  );
  const [motionPermission, setMotionPermission] = useState('unknown'); // unknown | granted | denied | prompt-required
  const [shakeEnabled, setShakeEnabled] = useState(true);

  const prevSampleRef = useRef(null);
  const latestLocationRef = useRef(location);
  latestLocationRef.current = location;
  const lastAccidentTriggerRef = useRef(0);
  const prevRawAccRef = useRef(null);
  const shakePeaksRef = useRef([]);
  const shakeEnabledRef = useRef(shakeEnabled);
  shakeEnabledRef.current = shakeEnabled;
  const onAccidentRef = useRef(onAccidentDetected);
  onAccidentRef.current = onAccidentDetected;

  const triggerCrashIfReady = useCallback(
    (gForce, speedBefore, source, coords) => {
      const now = Date.now();
      if (now - lastAccidentTriggerRef.current < 12000) return; // Debounce 12s
      lastAccidentTriggerRef.current = now;
      if (onAccidentRef.current) {
        onAccidentRef.current({
          lat: coords.lat,
          lng: coords.lng,
          impactGForce: Number(gForce.toFixed(2)),
          speedBeforeKmh: Number(speedBefore.toFixed(1)),
          detectionSource: source,
        });
      }
    },
    []
  );

  // Real Browser Geolocation tracking
  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setGpsStatus('denied');
      setGpsError('Geolocation is not supported in this browser.');
      return;
    }

    setGpsStatus('initializing');
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, speed, heading, accuracy } = pos.coords;
        const now = pos.timestamp || Date.now();
        const curAccuracy = Math.round(accuracy || 30);
        const prev = prevSampleRef.current;

        // Ignore coarse network/cell-tower jumps (>150m accuracy) if a tight GPS lock already exists
        if (
          prev &&
          prev.source === 'gps' &&
          prev.accuracy <= 65 &&
          curAccuracy > 150 &&
          curAccuracy > prev.accuracy * 2.5
        ) {
          return;
        }

        let computedSpeedKmh = speed != null && speed >= 0 ? speed * 3.6 : null;
        let computedHeading = heading != null && !Number.isNaN(heading) ? heading : null;

        if (prev && prev.source === 'gps') {
          const dtSec = (now - prev.timestamp) / 1000;
          const distM = haversineDistanceMeters(prev.lat, prev.lng, latitude, longitude);
          if (computedSpeedKmh === null && dtSec > 0.4 && distM > 1.2) {
            computedSpeedKmh = (distM / dtSec) * 3.6;
          }
          if (computedHeading === null && distM > 2) {
            computedHeading = calculateBearing(prev.lat, prev.lng, latitude, longitude);
          }

          // Sudden deceleration check (> 42 km/h drop to near-stop within ~3s)
          if (prev.speedKmh > 42 && (computedSpeedKmh || 0) < 6 && dtSec <= 3.0) {
            triggerCrashIfReady(impactThresholdG + 0.4, prev.speedKmh, 'speed_drop', {
              lat: latitude,
              lng: longitude,
            });
          }
        }

        const nextLoc = {
          lat: latitude,
          lng: longitude,
          speedKmh: Math.max(0, Math.round((computedSpeedKmh || 0) * 10) / 10),
          heading: computedHeading ?? prev?.heading ?? 0,
          accuracy: curAccuracy,
          source: 'gps',
          timestamp: now,
        };

        prevSampleRef.current = nextLoc;
        setLocation(nextLoc);
        setGpsStatus('live');
        setGpsError('');
      },
      (err) => {
        setGpsStatus('denied');
        setGpsError(err.message || 'Location permission denied.');
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [impactThresholdG, triggerCrashIfReady]);

  // Accelerometer G-Force & Basic Phone Shake SOS Detection
  useEffect(() => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setMotionSupported(false);
      return;
    }

    let cancelled = false;
    let firstTapListenerAdded = false;

    const handleMotion = (event) => {
      const inc = event.accelerationIncludingGravity;
      const pure = event.acceleration;
      if (!inc && !pure) return;

      const gx = inc?.x || 0;
      const gy = inc?.y || 0;
      const gz = inc?.z || 0;
      const rawMag = Math.sqrt(gx * gx + gy * gy + gz * gz);

      const gForce = inc
        ? rawMag / GRAVITY
        : 1 + Math.sqrt((pure?.x || 0) ** 2 + (pure?.y || 0) ** 2 + (pure?.z || 0) ** 2) / GRAVITY;

      const cur = prevSampleRef.current || latestLocationRef.current;

      // 1. High-G crash impact detection
      if (gForce >= impactThresholdG) {
        shakePeaksRef.current = [];
        triggerCrashIfReady(gForce, cur.speedKmh || 0, 'accelerometer', {
          lat: cur.lat,
          lng: cur.lng,
        });
        return;
      }

      // 2. Basic phone shake detection (detects 2 brisk hand-shake spikes within 1.5s)
      if (!shakeEnabledRef.current) return;

      const ax = pure?.x ?? gx;
      const ay = pure?.y ?? gy;
      const az = pure?.z ?? gz;
      const pureMag = pure ? Math.sqrt((pure.x || 0) ** 2 + (pure.y || 0) ** 2 + (pure.z || 0) ** 2) : 0;

      let jerkMag = 0;
      if (prevRawAccRef.current) {
        const dx = ax - prevRawAccRef.current.x;
        const dy = ay - prevRawAccRef.current.y;
        const dz = az - prevRawAccRef.current.z;
        jerkMag = Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
      prevRawAccRef.current = { x: ax, y: ay, z: az };

      const dynamicDelta = Math.abs(rawMag - GRAVITY);
      const isShakeSpike = pureMag >= 6.5 || jerkMag >= 8.5 || dynamicDelta >= 6.8 || gForce >= 1.72;

      if (isShakeSpike) {
        const now = Date.now();
        const recent = shakePeaksRef.current.filter((t) => now - t <= 1500);
        const lastPeak = recent[recent.length - 1] || 0;
        if (now - lastPeak >= 140) {
          recent.push(now);
        }
        shakePeaksRef.current = recent;

        if (recent.length >= 2) {
          shakePeaksRef.current = [];
          triggerCrashIfReady(Math.max(gForce, 1.85), cur.speedKmh || 0, 'shake_sos', {
            lat: cur.lat,
            lng: cur.lng,
          });
        }
      }
    };

    // Always attach devicemotion listener immediately so synthetic/Chrome events work on frame 1
    window.addEventListener('devicemotion', handleMotion);

    const handleFirstTap = async () => {
      try {
        const res = await DeviceMotionEvent.requestPermission();
        if (!cancelled) setMotionPermission(res === 'granted' ? 'granted' : 'denied');
      } catch {
        // Ignore
      }
    };

    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      DeviceMotionEvent.requestPermission()
        .then((res) => {
          if (!cancelled) setMotionPermission(res === 'granted' ? 'granted' : 'denied');
        })
        .catch(() => {
          if (!cancelled) {
            setMotionPermission('prompt-required');
            firstTapListenerAdded = true;
            window.addEventListener('pointerdown', handleFirstTap, { once: true });
            window.addEventListener('click', handleFirstTap, { once: true });
          }
        });
    } else {
      setMotionPermission('granted');
    }

    return () => {
      cancelled = true;
      window.removeEventListener('devicemotion', handleMotion);
      if (firstTapListenerAdded) {
        window.removeEventListener('pointerdown', handleFirstTap);
        window.removeEventListener('click', handleFirstTap);
      }
    };
  }, [impactThresholdG, triggerCrashIfReady]);

  const requestMotionPermission = useCallback(async () => {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      try {
        const res = await DeviceMotionEvent.requestPermission();
        setMotionPermission(res === 'granted' ? 'granted' : 'denied');
        return res === 'granted';
      } catch {
        setMotionPermission('denied');
        return false;
      }
    }
    setMotionPermission('granted');
    return true;
  }, []);

  const recenterToGps = useCallback(async () => {
    setFollowUser(true);
    try {
      const gps = await requestCurrentGps();
      setLocation((prev) => ({
        ...prev,
        lat: gps.lat,
        lng: gps.lng,
        accuracy: gps.accuracy || 20,
        speedKmh: gps.speedKmh ?? prev.speedKmh,
        heading: gps.heading ?? prev.heading,
        source: 'gps',
        timestamp: Date.now(),
      }));
      setGpsStatus('live');
      setGpsError('');
      return { ok: true, lat: gps.lat, lng: gps.lng };
    } catch (err) {
      const msg = err?.message || 'Unable to access GPS.';
      setGpsStatus('denied');
      setGpsError(msg);
      return {
        ok: false,
        lat: latestLocationRef.current.lat,
        lng: latestLocationRef.current.lng,
        error: msg,
      };
    }
  }, []);

  return {
    location,
    setLocation,
    gpsStatus,
    gpsError,
    followUser,
    setFollowUser,
    recenterToGps,
    motionSupported,
    motionPermission,
    requestMotionPermission,
    shakeEnabled,
    setShakeEnabled,
  };
}
