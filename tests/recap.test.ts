import { describe, expect, it } from 'vitest';
import { GeoCoordinate, Stop, StopRole, VehicleType, YearRecap } from '../src/core';
import { RECAP_TIMELINE, RecapAnimationController } from '../src/services';

describe('YearRecap & RecapAnimationController', () => {
  it('assigns distinct colors, optional months, serializes, and animates sequentially to finale', () => {
    const recap = new YearRecap({ title: '2026 Memories' });
    const t1 = recap.addTrip({ title: 'Goa Trip', month: 'March', defaultVehicle: VehicleType.BIKE });
    t1.journey.setSource(
      new Stop({ label: 'Bengaluru', role: StopRole.SOURCE, coordinate: new GeoCoordinate(12.97, 77.59) }),
    );
    t1.journey.addDestination(
      new Stop({ label: 'Goa', role: StopRole.DESTINATION, coordinate: new GeoCoordinate(15.29, 74.12) }),
    );

    const t2 = recap.addTrip({ title: 'Coorg', defaultVehicle: VehicleType.CAR });
    t2.journey.setSource(
      new Stop({ label: 'Mysuru', role: StopRole.SOURCE, coordinate: new GeoCoordinate(12.29, 76.64) }),
    );
    t2.journey.addDestination(
      new Stop({ label: 'Coorg', role: StopRole.DESTINATION, coordinate: new GeoCoordinate(12.42, 75.73) }),
    );

    expect(t1.color).not.toBe(t2.color);
    expect(t1.displayLabel).toBe('March • Goa Trip');
    expect(t2.displayLabel).toBe('Coorg');

    // JSON round-trip preserves everything cleanly
    const restored = YearRecap.fromJSON(recap.toJSON());
    expect(restored.trips).toHaveLength(2);
    expect(restored.trips[0].month).toBe('March');
    expect(restored.totalStops).toBe(4);

    // Timeline plays Trip 1 -> Trip 2 -> Outro Zoom-Out -> Hold
    const controller = new RecapAnimationController(restored);
    expect(controller.sampleAt(0.1)?.activeTripIndex).toBe(0);
    expect(controller.sampleAt(RECAP_TIMELINE.tripsEnd * 0.75)?.activeTripIndex).toBe(1);
    expect(controller.sampleAt(0.85)?.phase).toBe('outro');
    expect(controller.sampleAt(0.96)?.phase).toBe('hold');
  });
});
