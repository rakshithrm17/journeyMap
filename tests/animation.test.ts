import { describe, expect, it } from 'vitest';
import { GeoCoordinate, Journey, OutputMode, Stop, StopRole, VehicleType } from '../src/core';
import { RouteAnimationController } from '../src/services';
import { buildCumulativeDistances, samplePathByDistance } from '../src/utils/geoUtils';

describe('Arc-length path sampling & RouteAnimationController', () => {
  it('samples uniformly along a polyline regardless of vertex density', () => {
    const pts = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 0.1 },
      { lat: 0, lng: 0.2 },
      { lat: 0, lng: 1.0 },
    ];
    const cum = buildCumulativeDistances(pts);
    const half = samplePathByDistance(pts, cum, 0.5);

    expect(half).not.toBeNull();
    // At 50% of total distance (0.5 deg east), vehicle must be around lng ~0.5 (not index 1/2!)
    expect(half!.coordinate.lng).toBeCloseTo(0.5, 1);
    expect(half!.trail.length).toBeGreaterThanOrEqual(2);
  });

  it('preserves fetched real road geometry across photo edits', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO });
    journey.setSource(
      new Stop({
        id: 'src',
        label: 'Bengaluru',
        role: StopRole.SOURCE,
        coordinate: new GeoCoordinate(12.9716, 77.5946),
      }),
      VehicleType.BIKE,
    );
    journey.addDestination(
      new Stop({
        id: 'dst',
        label: 'Sringeri',
        role: StopRole.DESTINATION,
        coordinate: new GeoCoordinate(13.4262, 75.2554),
      }),
    );

    const roadPts = [
      new GeoCoordinate(12.9716, 77.5946),
      new GeoCoordinate(13.05, 76.9),
      new GeoCoordinate(13.3, 76.2),
      new GeoCoordinate(13.4262, 75.2554),
    ];
    journey.updateLegRoute(journey.legs[0].id, roadPts, 336, 'api');
    expect(journey.legs[0].routeSource).toBe('api');

    // Rebuild without changing endpoints or vehicle keeps real road geometry
    journey.rebuildLegs();
    expect(journey.legs[0].routeSource).toBe('api');
    expect(journey.legs[0].distanceKm).toBe(336);

    const controller = new RouteAnimationController(journey);
    const mid = controller.sampleAt(0.5);
    expect(mid).not.toBeNull();
    expect(mid!.traveledKm).toBeCloseTo(168, 0);
  });
});
