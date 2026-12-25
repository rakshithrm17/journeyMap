import { clamp, degToRad, normalizeLongitude, radToDeg } from './mathUtils';

const EARTH_RADIUS_KM = 6371.0088;

export interface RawCoordinate {
  readonly lat: number;
  readonly lng: number;
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineDistanceKm(a: RawCoordinate, b: RawCoordinate): number {
  const dLat = degToRad(b.lat - a.lat);
  const dLng = degToRad(b.lng - a.lng);
  const lat1 = degToRad(a.lat);
  const lat2 = degToRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const centralAngle = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_KM * centralAngle;
}

/**
 * Initial forward compass bearing (0..360 degrees) from coordinate a to b.
 */
export function computeBearingDegrees(a: RawCoordinate, b: RawCoordinate): number {
  const lat1 = degToRad(a.lat);
  const lat2 = degToRad(b.lat);
  const dLng = degToRad(b.lng - a.lng);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (radToDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Samples the shortest spherical great-circle path (slerp) between two points.
 * Correctly crosses the antimeridian (+/-180 deg) without wrapping the long way around.
 */
export function interpolateGreatCircle(
  from: RawCoordinate,
  to: RawCoordinate,
  segments = 64,
): RawCoordinate[] {
  const count = Math.max(2, Math.floor(segments));
  const lat1 = degToRad(from.lat);
  const lng1 = degToRad(from.lng);
  const lat2 = degToRad(to.lat);
  const lng2 = degToRad(to.lng);

  const x1 = Math.cos(lat1) * Math.cos(lng1);
  const y1 = Math.cos(lat1) * Math.sin(lng1);
  const z1 = Math.sin(lat1);

  const x2 = Math.cos(lat2) * Math.cos(lng2);
  const y2 = Math.cos(lat2) * Math.sin(lng2);
  const z2 = Math.sin(lat2);

  const dot = clamp(x1 * x2 + y1 * y2 + z1 * z2, -1, 1);
  const omega = Math.acos(dot);

  if (omega < 1e-6) {
    return [{ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng }];
  }

  const sinOmega = Math.sin(omega);
  const points: RawCoordinate[] = [];

  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const weightA = Math.sin((1 - t) * omega) / sinOmega;
    const weightB = Math.sin(t * omega) / sinOmega;

    const x = weightA * x1 + weightB * x2;
    const y = weightA * y1 + weightB * y2;
    const z = weightA * z1 + weightB * z2;

    const lat = radToDeg(Math.atan2(z, Math.sqrt(x * x + y * y)));
    const lng = normalizeLongitude(radToDeg(Math.atan2(y, x)));
    points.push({ lat, lng });
  }

  return points;
}

/**
 * Computes shortest signed longitude difference between two points in [-180, 180].
 */
export function shortestLongitudeDelta(fromLng: number, toLng: number): number {
  let delta = normalizeLongitude(toLng) - normalizeLongitude(fromLng);
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
}
