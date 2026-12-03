import { useCallback, useEffect, useRef, useState } from 'react';
import { calculateBearing, haversineDistanceMeters, offsetCoordinate } from '../lib/geo';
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
  const [gpsStatus, setGpsStatus] = useState('initializing'); // initializing | live | denied | simulated
  const [gpsError, setGpsError] = useState('');
  const [followUser, setFollowUser] = useState(true);

  // Motion / Accelerometer & Shake SOS state
  const [motionSupported, setMotionSupported] = useState(
    () => typeof window !== 'undefined' && 'DeviceMotionEvent' in window
  );
  const [motionPermission, setMotionPermission] = useState('unknown'); // unknown | granted | denied | prompt-required
  const [shakeEnabled, setShakeEnabled] = useState(true);
  const [currentGForce, setCurrentGForce] = useState(1.0);
  const [peakGForce, setPeakGForce] = useState(1.0);

  // Drive simulation state
  const [isSimulating, setIsSimulating] = useState(false);
  const [simSpeedKmh, setSimSpeedKmh] = useState(46);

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

  const simTimerRef = useRef(null);
  const simWaypointsRef = useRef([]);
  const simIndexRef = useRef(0);
  const simSpeedRef = useRef(simSpeedKmh);
  simSpeedRef.current = simSpeedKmh;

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
    if (isSimulating) return;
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
        let computedSpeedKmh = speed != null && speed >= 0 ? speed * 3.6 : null;
        let computedHeading = heading != null && !Number.isNaN(heading) ? heading : null;

        const prev = prevSampleRef.current;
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
          accuracy: accuracy || 25,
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
        setGpsError(err.message || 'Location permission denied. You can still use Drive Simulation.');
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1500,
        timeout: 12000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isSimulating, impactThresholdG, triggerCrashIfReady]);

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

      setCurrentGForce(Number(gForce.toFixed(2)));
      setPeakGForce((prev) => (gForce > prev ? Number(gForce.toFixed(2)) : prev));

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

  // Route Drive Simulation following real OSRM street coordinates or toward nearby potholes
  const startSimulation = useCallback(
    (potholes = [], customDestination = null, customRouteCoords = null) => {
      if (simTimerRef.current) clearInterval(simTimerRef.current);

      const startLat = location.lat;
      const startLng = location.lng;
      const active = potholes.filter((p) => p.status !== 'resolved');

      let pts = [];

      if (Array.isArray(customRouteCoords) && customRouteCoords.length >= 2) {
        // Resample street polyline evenly (~65 smooth steps along real streets & turns)
        const targetCount = 65;
        for (let i = 0; i <= targetCount; i++) {
          const exactIdx = (i / targetCount) * (customRouteCoords.length - 1);
          const lo = Math.floor(exactIdx);
          const hi = Math.min(customRouteCoords.length - 1, lo + 1);
          const frac = exactIdx - lo;
          pts.push({
            lat: customRouteCoords[lo][0] + (customRouteCoords[hi][0] - customRouteCoords[lo][0]) * frac,
            lng: customRouteCoords[lo][1] + (customRouteCoords[hi][1] - customRouteCoords[lo][1]) * frac,
          });
        }
      } else {
        let origin = { lat: startLat, lng: startLng };
        let destination;

        if (customDestination && customDestination.lat != null && customDestination.lng != null) {
          destination = { lat: customDestination.lat, lng: customDestination.lng };
        } else {
          let targetPothole = active[0];
          if (active.length > 0) {
            targetPothole = [...active].sort(
              (a, b) =>
                haversineDistanceMeters(startLat, startLng, a.latitude, a.longitude) -
                haversineDistanceMeters(startLat, startLng, b.latitude, b.longitude)
            )[0];
          }

          if (targetPothole) {
            const dist = haversineDistanceMeters(startLat, startLng, targetPothole.latitude, targetPothole.longitude);
            const bearingToTarget =
              dist > 15 ? calculateBearing(startLat, startLng, targetPothole.latitude, targetPothole.longitude) : 25;

            if (dist > 600 || dist < 40) {
              origin = offsetCoordinate(targetPothole.latitude, targetPothole.longitude, 310, (bearingToTarget + 180) % 360);
            }
            destination = offsetCoordinate(targetPothole.latitude, targetPothole.longitude, 180, bearingToTarget);
          } else {
            destination = offsetCoordinate(startLat, startLng, 450, 22);
          }
        }

        const steps = 65;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          pts.push({
            lat: origin.lat + (destination.lat - origin.lat) * t,
            lng: origin.lng + (destination.lng - origin.lng) * t,
          });
        }
      }

      simWaypointsRef.current = pts;
      simIndexRef.current = 0;
      setIsSimulating(true);
      setGpsStatus('simulated');
      setFollowUser(true);

      simTimerRef.current = setInterval(() => {
        const list = simWaypointsRef.current;
        const idx = simIndexRef.current;
        const curr = list[idx];
        const next = list[(idx + 1) % list.length];
        const heading = calculateBearing(curr.lat, curr.lng, next.lat, next.lng);

        const nextLoc = {
          lat: curr.lat,
          lng: curr.lng,
          speedKmh: simSpeedRef.current,
          heading,
          accuracy: 6,
          source: 'simulation',
          timestamp: Date.now(),
        };
        prevSampleRef.current = nextLoc;
        setLocation(nextLoc);
        simIndexRef.current = (idx + 1) % list.length;
      }, 650);
    },
    [location.lat, location.lng]
  );

  const stopSimulation = useCallback(() => {
    if (simTimerRef.current) {
      clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    prevSampleRef.current = null;
    setIsSimulating(false);
    setLocation((prev) => ({ ...prev, speedKmh: 0, source: 'default' }));
  }, []);

  useEffect(() => {
    return () => {
      if (simTimerRef.current) clearInterval(simTimerRef.current);
    };
  }, []);

  const recenterToGps = useCallback(async () => {
    setFollowUser(true);
    if (isSimulating) {
      return { ok: true, lat: latestLocationRef.current.lat, lng: latestLocationRef.current.lng };
    }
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
  }, [isSimulating]);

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
    currentGForce,
    peakGForce,
    isSimulating,
    simSpeedKmh,
    setSimSpeedKmh,
    startSimulation,
    stopSimulation,
  };
}
