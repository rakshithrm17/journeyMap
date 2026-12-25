import { describe, expect, it } from 'vitest';
import {
  GeoCoordinate,
  InvalidCoordinateError,
  InvalidVehicleError,
  Journey,
  JourneyValidator,
  OutputMode,
  PhotoAsset,
  PhotoValidationError,
  Stop,
  StopRole,
  ValidationError,
  VehicleType,
} from '../src/core';

const BENGALURU = new GeoCoordinate(12.9716, 77.5946);
const MYSURU = new GeoCoordinate(12.2958, 76.6394);
const KOCHI = new GeoCoordinate(9.9312, 76.2673);
const LONDON = new GeoCoordinate(51.5072, -0.1276);
const TOKYO = new GeoCoordinate(35.6762, 139.6503);
const SAN_FRANCISCO = new GeoCoordinate(37.7749, -122.4194);

function makeSource(label = 'Bengaluru', coord = BENGALURU): Stop {
  return new Stop({ id: 'src-1', label, role: StopRole.SOURCE, coordinate: coord });
}

function makeDest(id: string, label: string, coord: GeoCoordinate): Stop {
  return new Stop({ id, label, role: StopRole.DESTINATION, coordinate: coord });
}

describe('GeoCoordinate & Stop validation (Edge cases 1-3)', () => {
  it('rejects blank or whitespace-only stop names', () => {
    expect(
      () => new Stop({ label: '   ', role: StopRole.SOURCE, coordinate: BENGALURU }),
    ).toThrow(ValidationError);

    const res = JourneyValidator.validateStopInput('   ', 12.97, 77.59, VehicleType.CAR);
    expect(res.valid).toBe(false);
    expect(res.errors[0].code).toBe('BLANK_STOP_LABEL');
  });

  it('rejects out-of-range and non-finite coordinates', () => {
    expect(() => new GeoCoordinate(95, 77)).toThrow(InvalidCoordinateError);
    expect(() => new GeoCoordinate(12, 190)).toThrow(InvalidCoordinateError);
    expect(() => new GeoCoordinate(Number.NaN, 77)).toThrow(InvalidCoordinateError);
    expect(() => new GeoCoordinate(Number.POSITIVE_INFINITY, 0)).toThrow(InvalidCoordinateError);
  });

  it('rejects unsupported vehicle types', () => {
    const res = JourneyValidator.validateStopInput(
      'Bengaluru',
      12.97,
      77.59,
      'spaceship',
    );
    expect(res.valid).toBe(false);
    expect(res.errors[0].code).toBe('INVALID_VEHICLE');

    expect(
      () =>
        new Journey({
          outputMode: OutputMode.VIDEO,
          defaultVehicle: 'submarine' as VehicleType,
        }),
    ).toThrow(InvalidVehicleError);
  });
});

describe('Journey domain invariants (Edge cases 4-10)', () => {
  it('blocks adding a destination before source is set', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO });
    expect(() => journey.addDestination(makeDest('d1', 'Mysuru', MYSURU))).toThrow(
      ValidationError,
    );
  });

  it('blocks duplicate consecutive stop within 10 meters', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO });
    journey.setSource(makeSource('Bengaluru', BENGALURU), VehicleType.CAR);
    expect(() =>
      journey.addDestination(
        makeDest('d-dup', 'Bengaluru Again', new GeoCoordinate(12.97161, 77.59461)),
      ),
    ).toThrow(ValidationError);
  });

  it('ignores returnToSource when there are zero destinations', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO });
    journey.setSource(makeSource(), VehicleType.CAR);
    journey.setReturnToSource(true);
    expect(journey.returnToSource).toBe(false);
    expect(journey.legs).toHaveLength(0);
  });

  it('keeps returnToSource idempotent across repeated toggles', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO });
    journey.setSource(makeSource(), VehicleType.CAR);
    journey.addDestination(makeDest('d1', 'Mysuru', MYSURU));

    journey.setReturnToSource(true);
    journey.setReturnToSource(true);
    expect(journey.legs).toHaveLength(2);
    expect(journey.legs[1].isReturnLeg).toBe(true);
    expect(journey.legs[1].toStopId).toBe('src-1');

    journey.setReturnToSource(false);
    expect(journey.legs).toHaveLength(1);

    journey.setReturnToSource(true);
    expect(journey.legs).toHaveLength(2);
    expect(journey.legs.filter((l) => l.isReturnLeg)).toHaveLength(1);
  });

  it('auto-disables returnToSource when the last destination is removed', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO });
    journey.setSource(makeSource(), VehicleType.CAR);
    journey.addDestination(makeDest('d1', 'Mysuru', MYSURU));
    journey.setReturnToSource(true);
    expect(journey.legs).toHaveLength(2);

    journey.removeDestination('d1');
    expect(journey.returnToSource).toBe(false);
    expect(journey.legs).toHaveLength(0);
  });

  it('propagates defaultVehicle only to non-overridden legs', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO });
    journey.setSource(makeSource(), VehicleType.CAR);
    journey.addDestination(makeDest('d1', 'Mysuru', MYSURU));
    journey.addDestination(makeDest('d2', 'Kochi', KOCHI), VehicleType.AIRPLANE);
    journey.setReturnToSource(true);

    expect(journey.legs.map((l) => l.vehicle)).toEqual([
      VehicleType.CAR,
      VehicleType.AIRPLANE,
      VehicleType.CAR,
    ]);

    journey.setDefaultVehicle(VehicleType.BIKE);
    expect(journey.legs.map((l) => l.vehicle)).toEqual([
      VehicleType.BIKE,
      VehicleType.AIRPLANE, // manually overridden leg stays airplane
      VehicleType.BIKE,
    ]);

    // Resetting the overridden leg syncs it back to current default (bike)
    journey.resetLegVehicleToDefault(journey.legs[1].id);
    expect(journey.legs[1].vehicle).toBe(VehicleType.BIKE);
    expect(journey.legs[1].isVehicleOverridden).toBe(false);
  });

  it('rebuilds legs cleanly after reordering or deleting a middle destination', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO });
    journey.setSource(makeSource(), VehicleType.CAR);
    journey.addDestination(makeDest('d1', 'Mysuru', MYSURU));
    journey.addDestination(makeDest('d2', 'Kochi', KOCHI));
    journey.setReturnToSource(true);

    journey.reorderDestinations(1, 0);
    expect(journey.destinations.map((d) => d.id)).toEqual(['d2', 'd1']);
    expect(journey.legs[0].toStopId).toBe('d2');
    expect(journey.legs[1].fromStopId).toBe('d2');
    expect(journey.legs[1].toStopId).toBe('d1');
    expect(journey.legs[2].isReturnLeg).toBe(true);
    expect(journey.legs[2].fromStopId).toBe('d1');

    journey.removeDestination('d2');
    expect(journey.legs).toHaveLength(2);
    expect(journey.legs[0].fromStopId).toBe('src-1');
    expect(journey.legs[0].toStopId).toBe('d1');
    expect(journey.legs[1].isReturnLeg).toBe(true);
  });

  it('emits a friendly warning when car/bike is picked for very long distance', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO });
    journey.setSource(makeSource('Bengaluru', BENGALURU), VehicleType.CAR);
    journey.addDestination(makeDest('d1', 'London', LONDON));

    const result = JourneyValidator.canExport(journey);
    expect(result.valid).toBe(true);
    expect(result.warnings.some((w) => w.code === 'LONG_ROAD_DISTANCE')).toBe(true);
  });

  it('keeps Tokyo -> San Francisco flight path across the Pacific (antimeridian)', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO });
    journey.setSource(makeSource('Tokyo', TOKYO), VehicleType.AIRPLANE);
    journey.addDestination(makeDest('d1', 'San Francisco', SAN_FRANCISCO));

    const leg = journey.legs[0];
    expect(leg.distanceKm).toBeGreaterThan(8000);
    expect(leg.distanceKm).toBeLessThan(9000);
    // Midpoint longitude over the Pacific should NOT pass through Europe (~0..40)
    const mid = leg.geometry[Math.floor(leg.geometry.length / 2)];
    expect(Math.abs(mid.lng)).toBeGreaterThan(100);
  });

  it('round-trips Journey serialization cleanly via toJSON / fromJSON', () => {
    const original = new Journey({
      title: 'South India Trip',
      outputMode: OutputMode.VIDEO,
      defaultVehicle: VehicleType.CAR,
    });
    const photo = new PhotoAsset({
      thumbnailDataUrl: 'data:image/webp;base64,UklGRg==',
      mimeType: 'image/webp',
      sizeBytes: 1200,
      width: 128,
      height: 128,
      originalName: 'palace.webp',
    });

    original.setSource(makeSource(), VehicleType.CAR);
    original.addDestination(makeDest('d1', 'Mysuru', MYSURU).withPhoto(photo));
    original.addDestination(makeDest('d2', 'Kochi', KOCHI), VehicleType.BOAT);
    original.setReturnToSource(true, VehicleType.AIRPLANE);

    const restored = Journey.fromJSON(original.toJSON());
    expect(restored.title).toBe('South India Trip');
    expect(restored.destinations[0].photo?.originalName).toBe('palace.webp');
    expect(restored.legs.map((l) => l.vehicle)).toEqual([
      VehicleType.CAR,
      VehicleType.BOAT,
      VehicleType.AIRPLANE,
    ]);
  });
});

describe('Photo & Export readiness validation (Edge cases 12-15)', () => {
  it('rejects unsupported photo formats, empty files, and >10MB files', () => {
    expect(
      JourneyValidator.validatePhotoFile({ type: 'application/pdf', size: 1000, name: 'doc.pdf' })
        .valid,
    ).toBe(false);
    expect(
      JourneyValidator.validatePhotoFile({ type: 'image/png', size: 0, name: 'empty.png' }).valid,
    ).toBe(false);
    expect(
      JourneyValidator.validatePhotoFile({
        type: 'image/jpeg',
        size: 12 * 1024 * 1024,
        name: 'huge.jpg',
      }).valid,
    ).toBe(false);
    expect(
      JourneyValidator.validatePhotoFile({ type: 'image/webp', size: 50000, name: 'ok.webp' })
        .valid,
    ).toBe(true);
    expect(
      () =>
        new PhotoAsset({
          thumbnailDataUrl: 'javascript:alert(1)',
          mimeType: 'image/png',
          sizeBytes: 100,
          width: 64,
          height: 64,
          originalName: 'bad.png',
        }),
    ).toThrow(PhotoValidationError);
  });

  it('blocks Video export with only Source, but allows Image export with only Source', () => {
    const videoJourney = new Journey({ outputMode: OutputMode.VIDEO });
    videoJourney.setSource(makeSource(), VehicleType.CAR);
    expect(JourneyValidator.canExport(videoJourney).valid).toBe(false);
    expect(JourneyValidator.canExport(videoJourney).errors[0].code).toBe(
      'VIDEO_NEEDS_DESTINATION',
    );

    const imageJourney = new Journey({ outputMode: OutputMode.IMAGE });
    imageJourney.setSource(makeSource(), VehicleType.CAR);
    expect(JourneyValidator.canExport(imageJourney).valid).toBe(true);
  });

  it('allows clearing journey title while typing and falls back via displayTitle', () => {
    const journey = new Journey({ outputMode: OutputMode.VIDEO, title: 'My Trip' });
    journey.setTitle('');
    expect(journey.title).toBe('');
    expect(journey.displayTitle).toBe('My Journey');
    journey.setTitle('Coorg Ride');
    expect(journey.displayTitle).toBe('Coorg Ride');
  });
});
