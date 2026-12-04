import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchMultiModalRoutes,
  findClosestStepIndex,
  findHazardsAlongRoute,
  formatDuration,
  TRAVEL_MODES,
} from '../src/lib/routing';

describe('routing helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('formats durations cleanly in sec, min, and hr', () => {
    expect(formatDuration(45)).toBe('45 sec');
    expect(formatDuration(180)).toBe('3 min');
    expect(formatDuration(4500)).toBe('1 hr 15 min');
  });

  it('detects active potholes inside the route corridor while ignoring resolved ones', () => {
    const route = [
      [23.0225, 72.5714],
      [23.025, 72.573],
      [23.028, 72.575],
    ];
    const potholes = [
      { id: '1', status: 'active', latitude: 23.0251, longitude: 72.5731 },
      { id: '2', status: 'resolved', latitude: 23.0251, longitude: 72.5731 },
      { id: '3', status: 'active', latitude: 23.09, longitude: 72.65 },
    ];
    const hits = findHazardsAlongRoute(route, potholes, 80);
    expect(hits.map((h) => h.id)).toEqual(['1']);
  });

  it('returns multi-modal car, bike, and walk routes even when external routing APIs fall back', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const routes = await fetchMultiModalRoutes(
      { lat: 12.912, lng: 77.562, label: 'Your location' },
      { lat: 12.922, lng: 77.572, label: 'Destination' }
    );
    expect(TRAVEL_MODES.map((m) => m.id)).toEqual(['car', 'bike', 'walk']);
    expect(routes.car.coords.length).toBeGreaterThan(2);
    expect(routes.bike.distanceM).toBeGreaterThan(0);
    expect(routes.walk.durationSec).toBeGreaterThan(routes.bike.durationSec);
    expect(routes.bike.durationSec).toBeGreaterThanOrEqual(routes.car.durationSec);
  });

  it('picks the next upcoming maneuver step along active turn-by-turn navigation', () => {
    const steps = [
      { instruction: 'Depart', location: [12.910, 77.560] },
      { instruction: 'Turn left', location: [12.915, 77.565] },
      { instruction: 'Arrive', location: [12.920, 77.570] },
    ];
    expect(findClosestStepIndex(12.9101, 77.5601, steps)).toBe(1);
    expect(findClosestStepIndex(12.9151, 77.5651, steps)).toBe(2);
    expect(findClosestStepIndex(12.9201, 77.5701, steps)).toBe(2);
  });
});
