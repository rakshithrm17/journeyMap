import { describe, expect, it } from 'vitest';
import {
  computeExportDurationSeconds,
  ensureEvenDimension,
} from '../src/services';

describe('MapVideoExporter helpers', () => {
  it('forces even pixel dimensions for H.264 MP4 encoding', () => {
    expect(ensureEvenDimension(1080)).toBe(1080);
    expect(ensureEvenDimension(1081)).toBe(1080);
    expect(ensureEvenDimension(501.9)).toBe(500);
    expect(ensureEvenDimension(1)).toBe(2);
  });

  it('computes sensible export durations scaled by leg count', () => {
    expect(computeExportDurationSeconds(1)).toBe(8);
    expect(computeExportDurationSeconds(2)).toBeCloseTo(13.5, 1);
    expect(computeExportDurationSeconds(20)).toBe(45);
  });
});
