const EARTH_RADIUS_M = 6371000;

export const SEVERITY_META = {
  low: {
    label: 'Low',
    color: '#004c80',
    bgClass: 'bg-accent-subtle text-accent-text border-accent-border',
    badgeHex: '#005fa0',
    defaultSpeed: 40,
    rank: 1,
  },
  moderate: {
    label: 'Moderate',
    color: '#4f3100',
    bgClass: 'bg-warning-subtle text-warning-text border-warning-border',
    badgeHex: '#865600',
    defaultSpeed: 30,
    rank: 2,
  },
  severe: {
    label: 'Severe',
    color: '#694200',
    bgClass: 'bg-warning-subtle text-warning-text border-warning-border',
    badgeHex: '#865600',
    defaultSpeed: 20,
    rank: 3,
  },
  critical: {
    label: 'Critical',
    color: '#6f000a',
    bgClass: 'bg-danger-subtle text-danger-text border-danger-border',
    badgeHex: '#b90018',
    defaultSpeed: 15,
    rank: 4,
  },
};

export const STATUS_META = {
  active: { label: 'Active Hazard', color: '#b90018', bgClass: 'bg-danger-subtle text-danger-text border-danger-border' },
  verified: { label: 'Verified', color: '#865600', bgClass: 'bg-warning-subtle text-warning-text border-warning-border' },
  repair_scheduled: {
    label: 'Repair Scheduled',
    color: '#005fa0',
    bgClass: 'bg-accent-subtle text-accent-text border-accent-border',
  },
  resolved: { label: 'Resolved', color: '#00763a', bgClass: 'bg-success-subtle text-success-text border-success-border' },
};

export function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

export function toDegrees(rad) {
  return (rad * 180) / Math.PI;
}

/**
 * Haversine distance in meters between two lat/lng coordinates.
 */
export function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Initial compass bearing in degrees [0, 360) from point 1 to point 2.
 */
export function calculateBearing(lat1, lon1, lat2, lon2) {
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const lam1 = toRadians(lon1);
  const lam2 = toRadians(lon2);

  const y = Math.sin(lam2 - lam1) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(lam2 - lam1);
  const theta = Math.atan2(y, x);
  return (toDegrees(theta) + 360) % 360;
}

/**
 * Shortest angular difference in degrees [0, 180].
 */
export function angularDifference(degA, degB) {
  const diff = Math.abs(degA - degB) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return '--';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

/**
 * Evaluates active potholes relative to the user's current position, heading, and speed.
 * Returns sorted warnings and whether the driver should reduce speed.
 */
export function evaluateHazardsAhead({
  userLat,
  userLng,
  heading,
  speedKmh,
  potholes,
  defaultWarningRadiusM = 280,
  criticalAlertRadiusM = 100,
}) {
  if (userLat == null || userLng == null || !Array.isArray(potholes)) {
    return {
      hazardsInRange: [],
      within100m: [],
      surroundingCount: 0,
      primaryHazard: null,
      shouldReduceSpeed: false,
    };
  }

  const activePotholes = potholes.filter((p) => p.status !== 'resolved');
  const hasHeading = Number.isFinite(heading) && speedKmh > 3;

  const withDistance = activePotholes.map((p) => {
    const distanceM = haversineDistanceMeters(userLat, userLng, p.latitude, p.longitude);
    const bearingDeg = calculateBearing(userLat, userLng, p.latitude, p.longitude);
    const radiusM = p.warning_radius_m || defaultWarningRadiusM;
    const angleDiff = hasHeading ? angularDifference(heading, bearingDeg) : 0;

    const isWithin100m = distanceM <= 100;
    const isInSurroundingArea = distanceM <= 2500;
    const isInWay = !hasHeading || angleDiff <= 75 || distanceM <= 100;
    const inRange = distanceM <= radiusM && isInWay;
    const isCriticalClose = distanceM <= Math.min(criticalAlertRadiusM, radiusM * 0.45) && isInWay;
    const recommendedSpeed = p.recommended_speed_kmh || SEVERITY_META[p.severity]?.defaultSpeed || 25;
    const overSpeed = speedKmh > recommendedSpeed;

    return {
      ...p,
      distanceM,
      bearingDeg,
      angleDiff,
      isWithin100m,
      isInSurroundingArea,
      isInWay,
      inRange,
      isCriticalClose,
      recommendedSpeed,
      overSpeed,
    };
  });

  const within100m = withDistance
    .filter((item) => item.isWithin100m)
    .sort((a, b) => a.distanceM - b.distanceM);

  const surroundingCount = withDistance.filter((item) => item.isInSurroundingArea).length;

  const evaluated = withDistance
    .filter((item) => item.inRange)
    .sort((a, b) => a.distanceM - b.distanceM);

  const primaryHazard = evaluated[0] || null;
  const isMoving = Number.isFinite(speedKmh) && speedKmh >= 5;
  const shouldReduceSpeed = Boolean(
    primaryHazard &&
      isMoving &&
      (primaryHazard.overSpeed || primaryHazard.isCriticalClose || primaryHazard.severity === 'critical')
  );

  return {
    hazardsInRange: evaluated,
    within100m,
    surroundingCount,
    primaryHazard,
    shouldReduceSpeed,
  };
}

/**
 * Generates an offset coordinate given distance (m) and bearing (deg) from origin.
 */
export function offsetCoordinate(lat, lng, distanceMeters, bearingDeg) {
  const delta = distanceMeters / EARTH_RADIUS_M;
  const theta = toRadians(bearingDeg);
  const phi1 = toRadians(lat);
  const lambda1 = toRadians(lng);

  const phi2 = Math.asin(
    Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta)
  );
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
      Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2)
    );

  return {
    lat: Number(toDegrees(phi2).toFixed(6)),
    lng: Number(toDegrees(lambda2).toFixed(6)),
  };
}
