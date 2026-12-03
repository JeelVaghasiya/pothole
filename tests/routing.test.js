import { describe, expect, it } from 'vitest';
import { findHazardsAlongRoute, formatDuration } from '../src/lib/routing';

describe('routing helpers', () => {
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
});
