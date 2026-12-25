import { describe, expect, it, vi } from 'vitest';
import { GeoCoordinate, VehicleType } from '../src/core';
import {
  GeodesicRouteService,
  LocalStorageRepository,
  OsrmRouteService,
  PhotonGeocoderService,
  ThemeService,
  type StorageLike,
} from '../src/services';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('PhotonGeocoderService', () => {
  it('filters invalid coordinates and caches repeated queries', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            geometry: { coordinates: [77.5946, 12.9716] },
            properties: { name: 'Bengaluru', state: 'Karnataka', country: 'India' },
          },
          {
            geometry: { coordinates: [999, 12.0] },
            properties: { name: 'Corrupt Place' },
          },
        ],
      }),
    });

    const service = new PhotonGeocoderService({ fetchImpl: fetchMock as unknown as typeof fetch });
    const first = await service.search('Bengaluru');
    const second = await service.search('bengaluru');

    expect(first).toHaveLength(1);
    expect(first[0].label).toBe('Bengaluru');
    expect(first[0].subtitle).toBe('Karnataka, India');
    expect(second).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns empty array on short queries or network failure', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('Offline'));
    const service = new PhotonGeocoderService({ fetchImpl: fetchMock as unknown as typeof fetch });

    expect(await service.search('a')).toEqual([]);
    expect(await service.search('Mysuru')).toEqual([]);
  });
});

describe('GeodesicRouteService & OsrmRouteService', () => {
  const bengaluru = new GeoCoordinate(12.9716, 77.5946);
  const mysuru = new GeoCoordinate(12.2958, 76.6394);

  it('uses geodesic arc directly for airplane and boat without calling OSRM', async () => {
    const fetchMock = vi.fn();
    const service = new OsrmRouteService({ fetchImpl: fetchMock as unknown as typeof fetch });

    const flight = await service.computeRoute(bengaluru, mysuru, VehicleType.AIRPLANE);
    const boat = await service.computeRoute(bengaluru, mysuru, VehicleType.BOAT);

    expect(flight.source).toBe('geodesic_fallback');
    expect(boat.source).toBe('geodesic_fallback');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns OSRM road route when API succeeds and caches it', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        code: 'Ok',
        routes: [
          {
            distance: 145000,
            geometry: {
              coordinates: [
                [77.5946, 12.9716],
                [77.1, 12.6],
                [76.6394, 12.2958],
              ],
            },
          },
        ],
      }),
    });

    const service = new OsrmRouteService({ fetchImpl: fetchMock as unknown as typeof fetch });
    const r1 = await service.computeRoute(bengaluru, mysuru, VehicleType.CAR);
    const r2 = await service.computeRoute(bengaluru, mysuru, VehicleType.CAR);

    expect(r1.source).toBe('api');
    expect(r1.distanceKm).toBeCloseTo(145, 1);
    expect(r2.source).toBe('api');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gracefully falls back to geodesic arc when OSRM fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 429 });
    const service = new OsrmRouteService({
      fetchImpl: fetchMock as unknown as typeof fetch,
      fallback: new GeodesicRouteService(),
    });

    const result = await service.computeRoute(bengaluru, mysuru, VehicleType.BIKE);
    expect(result.source).toBe('geodesic_fallback');
    expect(result.geometry.length).toBeGreaterThan(10);
  });
});

describe('LocalStorageRepository & ThemeService', () => {
  it('saves, loads, handles corrupt JSON, and removes entries safely', () => {
    const storage = createMemoryStorage();
    const repo = new LocalStorageRepository<{ name: string }>(storage);

    repo.save('draft', { name: 'Goa Trip' });
    expect(repo.load('draft')).toEqual({ name: 'Goa Trip' });

    storage.setItem('bad', '{not-json');
    expect(repo.load('bad')).toBeNull();

    repo.remove('draft');
    expect(repo.load('draft')).toBeNull();
  });

  it('persists and toggles light/dark theme cleanly', () => {
    const storage = createMemoryStorage();
    const themeService = new ThemeService(storage);

    expect(themeService.getInitialTheme()).toBe('light');
    expect(themeService.toggle('light')).toBe('dark');
    expect(themeService.getInitialTheme()).toBe('dark');
    expect(themeService.toggle('dark')).toBe('light');
  });
});
