import { describe, expect, it } from 'vitest';
import { GeoCoordinate, Journey, OutputMode, Stop, StopRole, VehicleType } from '../src/core';
import {
  ANIMATION_TIMELINE,
  CameraSmoother,
  RouteAnimationController,
  computeLegZoom,
} from '../src/services';
import {
  buildCumulativeDistances,
  samplePathByDistance,
  simplifyPolyline,
} from '../src/utils/geoUtils';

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
    // Midpoint of the active move window (excluding the 14% arrival dwell)
    const midMoveProgress = ANIMATION_TIMELINE.travelEnd * (0.5 * 0.86);
    const mid = controller.sampleAt(midMoveProgress);
    expect(mid).not.toBeNull();
    expect(mid!.phase).toBe('travel');
    expect(mid!.traveledKm).toBeCloseTo(168, 0);

    // Arrival dwell highlights the destination stop
    const dwell = controller.sampleAt(ANIMATION_TIMELINE.travelEnd * 0.92);
    expect(dwell?.phase).toBe('dwell');
    expect(dwell?.highlightedStopId).toBe('dst');

    const outro = controller.sampleAt(0.85);
    expect(outro?.phase).toBe('outro');
    expect(outro?.outroZoom01).toBeGreaterThan(0);
    expect(outro?.outroZoom01).toBeLessThan(1);

    const hold = controller.sampleAt(0.98);
    expect(hold?.phase).toBe('hold');
    expect(hold?.outroZoom01).toBe(1);
    expect(hold?.traveledKm).toBeCloseTo(336, 0);
  });

  it('smooths sudden road turns via CameraSmoother exponential damping', () => {
    const smoother = new CameraSmoother(2.4);
    const start = smoother.update({ lat: 13.0, lng: 76.0 }, 0.016);
    expect(start.lat).toBe(13.0);

    // Sudden sharp turn should move smoothly a fraction toward target (zero snap/shake)
    const next = smoother.update({ lat: 13.5, lng: 76.5 }, 0.016);
    expect(next.lat).toBeGreaterThan(13.0);
    expect(next.lat).toBeLessThan(13.1);

    const blended = CameraSmoother.blendCoordinates(
      { lat: 12, lng: 76 },
      { lat: 14, lng: 78 },
      0.5,
    );
    expect(blended.lat).toBeCloseTo(13, 5);
    expect(blended.lng).toBeCloseTo(77, 5);
  });

  it('simplifies massive road polylines while keeping endpoints & bends', () => {
    const dense = Array.from({ length: 1200 }, (_, i) => ({
      lat: 12 + Math.sin(i / 40) * 0.2,
      lng: 75 + (i / 1200) * 2.5,
    }));
    const simplified = simplifyPolyline(dense, 120);
    expect(simplified.length).toBeLessThanOrEqual(120);
    expect(simplified.length).toBeGreaterThan(20);
    expect(simplified[0]).toEqual(dense[0]);
    expect(simplified[simplified.length - 1]).toEqual(dense[dense.length - 1]);
  });

  it('computes tighter zoom for short legs than long flights', () => {
    expect(computeLegZoom(120)).toBeGreaterThan(computeLegZoom(450));
    expect(computeLegZoom(450)).toBeGreaterThan(computeLegZoom(4000));
  });
});
