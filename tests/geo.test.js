import { describe, expect, it } from 'vitest';
import {
  angularDifference,
  calculateBearing,
  evaluateHazardsAhead,
  formatDistance,
  haversineDistanceMeters,
  offsetCoordinate,
} from '../src/lib/geo';

describe('RoadKavachIndia Geo, 100m Proximity & Hazard Engine', () => {
  it('computes accurate Haversine distances and offset coordinates', () => {
    const origin = { lat: 23.0225, lng: 72.5714 };
    const pointNorth = offsetCoordinate(origin.lat, origin.lng, 250, 0);
    const dist = haversineDistanceMeters(origin.lat, origin.lng, pointNorth.lat, pointNorth.lng);
    expect(Math.abs(dist - 250)).toBeLessThan(2);
  });

  it('computes bearing and angular difference correctly across 0/360 wraparound', () => {
    const origin = { lat: 23.0225, lng: 72.5714 };
    const north = offsetCoordinate(origin.lat, origin.lng, 200, 0);
    const bearing = calculateBearing(origin.lat, origin.lng, north.lat, north.lng);
    expect(angularDifference(bearing, 0)).toBeLessThan(1);
    expect(angularDifference(355, 5)).toBe(10);
  });

  it('tracks potholes within 100m range and surrounding area while ignoring resolved ones', () => {
    const origin = { lat: 23.0225, lng: 72.5714 };
    const within100 = offsetCoordinate(origin.lat, origin.lng, 75, 10);
    const ahead200 = offsetCoordinate(origin.lat, origin.lng, 180, 10);
    const behind = offsetCoordinate(origin.lat, origin.lng, 160, 180);

    const potholes = [
      {
        id: 'p-100m',
        title: 'Within 100m Hazard',
        road_name: 'Main St',
        latitude: within100.lat,
        longitude: within100.lng,
        severity: 'critical',
        status: 'active',
        recommended_speed_kmh: 15,
        warning_radius_m: 300,
      },
      {
        id: 'p-ahead',
        title: 'Ahead Hazard',
        road_name: 'Main St',
        latitude: ahead200.lat,
        longitude: ahead200.lng,
        severity: 'severe',
        status: 'active',
        recommended_speed_kmh: 20,
        warning_radius_m: 300,
      },
      {
        id: 'p-behind',
        title: 'Behind Hazard',
        road_name: 'Main St',
        latitude: behind.lat,
        longitude: behind.lng,
        severity: 'severe',
        status: 'active',
        recommended_speed_kmh: 20,
        warning_radius_m: 300,
      },
      {
        id: 'p-resolved',
        title: 'Repaired Hazard',
        road_name: 'Main St',
        latitude: within100.lat,
        longitude: within100.lng,
        severity: 'critical',
        status: 'resolved',
        recommended_speed_kmh: 15,
        warning_radius_m: 300,
      },
    ];

    const fastEval = evaluateHazardsAhead({
      userLat: origin.lat,
      userLng: origin.lng,
      heading: 5,
      speedKmh: 45,
      potholes,
    });
    expect(fastEval.within100m).toHaveLength(1);
    expect(fastEval.surroundingCount).toBe(3);
    expect(fastEval.hazardsInRange).toHaveLength(2);
    expect(fastEval.primaryHazard.id).toBe('p-100m');
    expect(fastEval.shouldReduceSpeed).toBe(true);

    const parkedEval = evaluateHazardsAhead({
      userLat: origin.lat,
      userLng: origin.lng,
      heading: 5,
      speedKmh: 0,
      potholes,
    });
    expect(parkedEval.shouldReduceSpeed).toBe(false);
  });

  it('formats distances cleanly in meters and kilometers', () => {
    expect(formatDistance(142.4)).toBe('142 m');
    expect(formatDistance(1450)).toBe('1.45 km');
    expect(formatDistance(Number.NaN)).toBe('--');
  });
});
