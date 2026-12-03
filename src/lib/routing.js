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

/**
 * Fetch real street-level driving route & turn-by-turn steps via OSRM public router.
 * Falls back cleanly to interpolated multi-point path if offline.
 */
export async function fetchDrivingRoute(origin, destination) {
  if (!origin || !destination) return null;

  const fallbackRoute = () => {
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
    return {
      coords,
      distanceM: distM,
      durationSec: Math.max(30, Math.round(distM / 8.5)),
      isRoadGeometry: false,
      steps: [
        {
          instruction: `Head ${bearing}° toward ${destination.label || 'destination'}`,
          distanceM: distM,
          durationSec: Math.max(30, Math.round(distM / 8.5)),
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
  };

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=true`;
    const res = await fetch(url);
    if (!res.ok) return fallbackRoute();
    const data = await res.json();
    const route = data?.routes?.[0];
    const geoCoords = route?.geometry?.coordinates;
    if (!route || !Array.isArray(geoCoords) || geoCoords.length < 2) {
      return fallbackRoute();
    }

    const coords = geoCoords.map(([lng, lat]) => [lat, lng]);
    const rawSteps = route.legs?.[0]?.steps || [];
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
      coords,
      distanceM: Number(route.distance || 0),
      durationSec: Number(route.duration || 0),
      isRoadGeometry: true,
      steps,
    };
  } catch {
    return fallbackRoute();
  }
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
