import { calculateBearing, haversineDistanceMeters } from './geo';

/**
 * Search real places, roads, and landmarks via OpenStreetMap Nominatim (India prioritized),
 * plus local pothole roads for instant offline fallback.
 */
export async function searchPlaces(query, userCoords = null, localPotholes = []) {
  const q = (query || '').trim();
  if (q.length < 2) return [];

  const localMatches = (localPotholes || [])
    .filter((p) => `${p.title} ${p.road_name}`.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 3)
    .map((p) => ({
      id: `local-ph-${p.id}`,
      name: p.road_name || p.title,
      displayName: `${p.road_name || p.title} (Hazard Zone)`,
      lat: Number(p.latitude),
      lng: Number(p.longitude),
      category: 'Hazard Zone',
    }));

  const buildUrl = (restrictIndia) => {
    const params = new URLSearchParams({
      format: 'jsonv2',
      addressdetails: '1',
      limit: '6',
      q,
    });
    if (restrictIndia) params.set('countrycodes', 'in');
    if (userCoords?.lat != null && userCoords?.lng != null) {
      const d = 0.6;
      params.set(
        'viewbox',
        `${userCoords.lng - d},${userCoords.lat + d},${userCoords.lng + d},${userCoords.lat - d}`
      );
    }
    return `https://nominatim.openstreetmap.org/search?${params.toString()}`;
  };

  try {
    let res = await fetch(buildUrl(true), {
      headers: { Accept: 'application/json' },
    });
    let data = res.ok ? await res.json() : [];
    if (!Array.isArray(data) || data.length === 0) {
      res = await fetch(buildUrl(false), {
        headers: { Accept: 'application/json' },
      });
      data = res.ok ? await res.json() : [];
    }

    const remote = (Array.isArray(data) ? data : []).map((item) => {
      const primary =
        item.name ||
        item.address?.road ||
        item.address?.suburb ||
        item.address?.city ||
        item.display_name.split(',')[0];
      return {
        id: `osm-${item.place_id}`,
        name: primary,
        displayName: item.display_name,
        lat: Number(Number(item.lat).toFixed(6)),
        lng: Number(Number(item.lon).toFixed(6)),
        category: item.type || item.class || 'Place',
      };
    });

    const combined = [...remote, ...localMatches];
    if (userCoords?.lat != null && userCoords?.lng != null) {
      return combined.map((c) => ({
        ...c,
        distanceM: haversineDistanceMeters(userCoords.lat, userCoords.lng, c.lat, c.lng),
      }));
    }
    return combined;
  } catch {
    return localMatches;
  }
}

/**
 * Reverse geocode coordinates into a crisp human-readable road/area label.
 */
export async function reverseGeocodeLabel(lat, lng) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = await res.json();
    const addr = data?.address || {};
    const parts = [
      addr.road || addr.neighbourhood || addr.suburb,
      addr.city || addr.town || addr.state_district,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : data?.display_name?.split(',').slice(0, 2).join(', ') || null;
  } catch {
    return null;
  }
}

function formatManeuverInstruction(step) {
  const maneuver = step.maneuver || {};
  const type = maneuver.type || '';
  const mod = maneuver.modifier || '';
  const road = step.name ? ` onto ${step.name}` : '';

  if (type === 'depart') return `Head ${mod || 'forward'}${road}`;
  if (type === 'arrive') return 'Arrive at destination';
  if (type === 'roundabout' || type === 'rotary') {
    const exit = maneuver.exit ? `take exit ${maneuver.exit}` : 'enter roundabout';
    return `At roundabout, ${exit}${road}`;
  }
  if (type === 'merge') return `Merge ${mod}${road}`.trim();
  if (type === 'fork') return `Keep ${mod || 'straight'} at fork${road}`;
  if (type === 'turn' || type === 'end of road' || type === 'new name' || type === 'continue') {
    const action = mod ? `${mod.replace('_', ' ')}` : 'continue';
    return `${type === 'turn' ? 'Turn ' : ''}${action.charAt(0).toUpperCase() + action.slice(1)}${road}`;
  }
  return `Continue${road}`;
}

export const TRAVEL_MODES = [
  { id: 'car', label: 'Car', avgSpeedKmh: 34, osrmProfile: 'routed-car' },
  { id: 'bike', label: 'Bike', avgSpeedKmh: 28, osrmProfile: 'routed-bike' },
  { id: 'walk', label: 'Walk', avgSpeedKmh: 4.8, osrmProfile: 'routed-foot' },
];

function computeFallbackDurationSec(distanceM, modeId) {
  const mode = TRAVEL_MODES.find((m) => m.id === modeId) || TRAVEL_MODES[0];
  const mps = (mode.avgSpeedKmh * 1000) / 3600;
  return Math.max(20, Math.round((distanceM || 0) / mps));
}

function buildStraightFallbackRoute(origin, destination, modeId = 'car') {
  const distM = haversineDistanceMeters(origin.lat, origin.lng, destination.lat, destination.lng);
  const bearing = Math.round(calculateBearing(origin.lat, origin.lng, destination.lat, destination.lng));
  const coords = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    coords.push([
      origin.lat + (destination.lat - origin.lat) * t,
      origin.lng + (destination.lng - origin.lng) * t,
    ]);
  }
  const durationSec = computeFallbackDurationSec(distM, modeId);
  return {
    mode: modeId,
    coords,
    distanceM: distM,
    durationSec,
    isRoadGeometry: false,
    steps: [
      {
        instruction: `Head ${bearing}° toward ${destination.label || 'destination'}`,
        distanceM: distM,
        durationSec,
        modifier: 'straight',
        type: 'depart',
        location: [origin.lat, origin.lng],
      },
      {
        instruction: `Arrive at ${destination.label || 'destination'}`,
        distanceM: 0,
        durationSec: 0,
        modifier: '',
        type: 'arrive',
        location: [destination.lat, destination.lng],
      },
    ],
  };
}

function parseOsrmRoute(data, origin, modeId) {
  const route = data?.routes?.[0];
  const geoCoords = route?.geometry?.coordinates;
  if (!route || !Array.isArray(geoCoords) || geoCoords.length < 2) {
    return null;
  }

  const coords = geoCoords.map(([lng, lat]) => [lat, lng]);
  const rawSteps = route.legs?.[0]?.steps || [];
  const distanceM = Number(route.distance || 0);
  let durationSec = Number(route.duration || 0);
  if (modeId !== 'car' && (!durationSec || durationSec < distanceM / 12)) {
    durationSec = computeFallbackDurationSec(distanceM, modeId);
  }

  const steps = rawSteps.map((s) => ({
    instruction: formatManeuverInstruction(s),
    distanceM: Number(s.distance || 0),
    durationSec: Number(s.duration || 0),
    modifier: s.maneuver?.modifier || 'straight',
    type: s.maneuver?.type || 'continue',
    location: Array.isArray(s.maneuver?.location)
      ? [s.maneuver.location[1], s.maneuver.location[0]]
      : [origin.lat, origin.lng],
  }));

  return {
    mode: modeId,
    coords,
    distanceM,
    durationSec,
    isRoadGeometry: true,
    steps,
  };
}

async function fetchOsrmSingle(url, origin, modeId, timeoutMs = 2500) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
    if (!res.ok) return null;
    const data = await res.json();
    return parseOsrmRoute(data, origin, modeId);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Fetch real street-level route & turn-by-turn steps via OSRM.
 * Falls back cleanly if offline or if profile mirror is slow.
 */
export async function fetchDrivingRoute(origin, destination, modeId = 'car') {
  if (!origin || !destination) return null;

  if (modeId === 'bike' || modeId === 'walk') {
    const profilePath = modeId === 'walk' ? 'routed-foot' : 'routed-bike';
    const parsedOsm = await fetchOsrmSingle(
      `https://routing.openstreetmap.de/${profilePath}/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=true`,
      origin,
      modeId,
      2000
    );
    if (parsedOsm) return parsedOsm;
  }

  const parsedCar = await fetchOsrmSingle(
    `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=true`,
    origin,
    'car',
    2500
  );
  if (parsedCar) {
    if (modeId === 'car') return parsedCar;
    // Derive realistic Bike / Walk ETA from actual street polyline if specialized mirror is unavailable
    return {
      ...parsedCar,
      mode: modeId,
      durationSec: computeFallbackDurationSec(parsedCar.distanceM, modeId),
    };
  }

  return buildStraightFallbackRoute(origin, destination, modeId);
}

/**
 * Computes routes & ETAs for Car, Bike, and Walk cleanly in parallel without cascading timeouts.
 */
export async function fetchMultiModalRoutes(origin, destination) {
  if (!origin || !destination) return null;

  const [carRaw, bikeRaw, walkRaw] = await Promise.all([
    fetchOsrmSingle(
      `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=true`,
      origin,
      'car',
      2500
    ),
    fetchOsrmSingle(
      `https://routing.openstreetmap.de/routed-bike/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=true`,
      origin,
      'bike',
      2000
    ),
    fetchOsrmSingle(
      `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=true`,
      origin,
      'walk',
      2000
    ),
  ]);

  const baseCar = carRaw || buildStraightFallbackRoute(origin, destination, 'car');
  return {
    car: baseCar,
    bike: bikeRaw || {
      ...baseCar,
      mode: 'bike',
      durationSec: computeFallbackDurationSec(baseCar.distanceM, 'bike'),
    },
    walk: walkRaw || {
      ...baseCar,
      mode: 'walk',
      durationSec: computeFallbackDurationSec(baseCar.distanceM, 'walk'),
    },
  };
}

/**
 * Returns the nearest upcoming maneuver step index along a live navigation route.
 */
export function findClosestStepIndex(userLat, userLng, steps = []) {
  if (userLat == null || userLng == null || !Array.isArray(steps) || steps.length === 0) return 0;
  let bestIdx = 0;
  let bestDist = Infinity;
  steps.forEach((step, idx) => {
    if (!Array.isArray(step.location) || step.location.length < 2) return;
    const d = haversineDistanceMeters(userLat, userLng, step.location[0], step.location[1]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = idx;
    }
  });
  return bestIdx < steps.length - 1 ? bestIdx + 1 : bestIdx;
}

/**
 * Find active potholes that lie within `corridorM` meters of a planned driving polyline.
 */
export function findHazardsAlongRoute(routeCoords = [], potholes = [], corridorM = 65) {
  if (!Array.isArray(routeCoords) || routeCoords.length === 0 || !Array.isArray(potholes)) return [];
  const sampled =
    routeCoords.length > 180
      ? routeCoords.filter((_, i) => i % Math.ceil(routeCoords.length / 180) === 0 || i === routeCoords.length - 1)
      : routeCoords;

  return potholes.filter((p) => {
    if (p.status === 'resolved') return false;
    return sampled.some(([lat, lng]) => haversineDistanceMeters(lat, lng, p.latitude, p.longitude) <= corridorM);
  });
}

export function formatDuration(seconds) {
  const sec = Math.max(0, Math.round(seconds || 0));
  if (sec < 60) return `${sec} sec`;
  const mins = Math.round(sec / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}
