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

  // Motion / Accelerometer state
  const [motionSupported, setMotionSupported] = useState(
    () => typeof window !== 'undefined' && 'DeviceMotionEvent' in window
  );
  const [motionPermission, setMotionPermission] = useState('unknown'); // unknown | granted | denied | prompt-required
  const [currentGForce, setCurrentGForce] = useState(1.0);
  const [peakGForce, setPeakGForce] = useState(1.0);

  // Drive simulation state
  const [isSimulating, setIsSimulating] = useState(false);
  const [simSpeedKmh, setSimSpeedKmh] = useState(46);

  const prevSampleRef = useRef(null);
  const latestLocationRef = useRef(location);
  latestLocationRef.current = location;
  const lastAccidentTriggerRef = useRef(0);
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

  // Accelerometer G-Force Accident Detection
  useEffect(() => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setMotionSupported(false);
      return;
    }

    if (typeof DeviceMotionEvent.requestPermission === 'function' && motionPermission !== 'granted') {
      setMotionPermission('prompt-required');
      return;
    }

    setMotionPermission('granted');

    const handleMotion = (event) => {
      const acc = event.accelerationIncludingGravity || event.acceleration;
      if (!acc) return;
      const x = acc.x || 0;
      const y = acc.y || 0;
      const z = acc.z || 0;
      const gForce = Math.sqrt(x * x + y * y + z * z) / GRAVITY;

      setCurrentGForce(Number(gForce.toFixed(2)));
      setPeakGForce((prev) => (gForce > prev ? Number(gForce.toFixed(2)) : prev));

      if (gForce >= impactThresholdG) {
        const cur = prevSampleRef.current || latestLocationRef.current;
        triggerCrashIfReady(gForce, cur.speedKmh || 0, 'accelerometer', {
          lat: cur.lat,
          lng: cur.lng,
        });
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [motionPermission, impactThresholdG, triggerCrashIfReady]);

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

  // Route Drive Simulation toward selected destination or active potholes
  const startSimulation = useCallback(
    (potholes = [], customDestination = null) => {
      if (simTimerRef.current) clearInterval(simTimerRef.current);

      const startLat = location.lat;
      const startLng = location.lng;
      const active = potholes.filter((p) => p.status !== 'resolved');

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
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        pts.push({
          lat: origin.lat + (destination.lat - origin.lat) * t,
          lng: origin.lng + (destination.lng - origin.lng) * t,
        });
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
    currentGForce,
    peakGForce,
    isSimulating,
    simSpeedKmh,
    setSimSpeedKmh,
    startSimulation,
    stopSimulation,
  };
}
