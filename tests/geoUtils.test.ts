import { describe, expect, it } from 'vitest';
import {
  computeBearingDegrees,
  haversineDistanceKm,
  interpolateGreatCircle,
  shortestLongitudeDelta,
} from '../src/utils/geoUtils';
import { clamp, easeInOutCubic, lerp, normalizeLongitude } from '../src/utils/mathUtils';

describe('geoUtils & mathUtils', () => {
  it('calculates reasonable Bengaluru -> Mysuru distance (~125-145 km)', () => {
    const km = haversineDistanceKm(
      { lat: 12.9716, lng: 77.5946 },
      { lat: 12.2958, lng: 76.6394 },
    );
    expect(km).toBeGreaterThan(120);
    expect(km).toBeLessThan(145);
  });

  it('computes cardinal compass bearings accurately', () => {
    const east = computeBearingDegrees({ lat: 0, lng: 0 }, { lat: 0, lng: 10 });
    const north = computeBearingDegrees({ lat: 0, lng: 0 }, { lat: 10, lng: 0 });
    expect(east).toBeCloseTo(90, 1);
    expect(north).toBeCloseTo(0, 1);
  });

  it('normalizes longitudes and shortest antimeridian deltas', () => {
    expect(normalizeLongitude(190)).toBe(-170);
    expect(normalizeLongitude(-190)).toBe(170);
    expect(shortestLongitudeDelta(170, -170)).toBeCloseTo(20, 6);
    expect(shortestLongitudeDelta(-170, 170)).toBeCloseTo(-20, 6);
  });

  it('clamps, lerps, and eases cleanly', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(Number.NaN, 0, 1)).toBe(0);
    expect(lerp(10, 20, 0.5)).toBe(15);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
  });

  it('handles identical points in great-circle interpolation without NaN', () => {
    const pts = interpolateGreatCircle({ lat: 10, lng: 20 }, { lat: 10, lng: 20 }, 16);
    expect(pts).toHaveLength(2);
    expect(Number.isNaN(pts[0].lat)).toBe(false);
  });
});
