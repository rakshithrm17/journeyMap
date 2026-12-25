import { InvalidCoordinateError } from '../errors/AppError';
import { haversineDistanceKm, type RawCoordinate } from '../../utils/geoUtils';

export interface GeoCoordinateJSON {
  readonly lat: number;
  readonly lng: number;
}

export class GeoCoordinate implements RawCoordinate {
  public readonly lat: number;
  public readonly lng: number;

  public constructor(lat: number, lng: number) {
    if (!GeoCoordinate.isValidValues(lat, lng)) {
      throw new InvalidCoordinateError(lat, lng);
    }
    this.lat = lat;
    this.lng = lng;
  }

  public static isValidValues(lat: number, lng: number): boolean {
    return (
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    );
  }

  public static fromJSON(json: GeoCoordinateJSON): GeoCoordinate {
    return new GeoCoordinate(json.lat, json.lng);
  }

  public distanceToKm(other: GeoCoordinate): number {
    return haversineDistanceKm(this, other);
  }

  public equals(other: GeoCoordinate, toleranceMeters = 10): boolean {
    return this.distanceToKm(other) * 1000 <= toleranceMeters;
  }

  public toLngLatTuple(): [number, number] {
    return [this.lng, this.lat];
  }

  public toJSON(): GeoCoordinateJSON {
    return { lat: this.lat, lng: this.lng };
  }
}
