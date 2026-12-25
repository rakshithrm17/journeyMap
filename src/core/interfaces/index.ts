import type { VehicleType } from '../enums';
import type { GeoCoordinate } from '../models/GeoCoordinate';
import type { PhotoAsset } from '../models/PhotoAsset';
import type { Journey } from '../models/Journey';

export interface ValidationIssue {
  readonly code: string;
  readonly message: string;
  readonly severity: 'error' | 'warning';
  readonly field?: string;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: readonly ValidationIssue[];
  readonly warnings: readonly ValidationIssue[];
}

export interface GeocodingResult {
  readonly label: string;
  readonly subtitle?: string;
  readonly coordinate: GeoCoordinate;
}

export interface RouteResult {
  readonly geometry: readonly GeoCoordinate[];
  readonly distanceKm: number;
  readonly source: 'api' | 'geodesic_fallback';
}

export interface IGeocoder {
  search(query: string, limit?: number): Promise<GeocodingResult[]>;
}

export interface IRouteProvider {
  computeRoute(
    from: GeoCoordinate,
    to: GeoCoordinate,
    vehicle: VehicleType,
  ): Promise<RouteResult>;
}

export interface IPhotoProcessor {
  processToThumbnail(file: File, maxSizePx?: number): Promise<PhotoAsset>;
}

export interface IStorageRepository<T> {
  save(key: string, data: T): void;
  load(key: string): T | null;
  remove(key: string): void;
}

export interface IExporter {
  readonly format: string;
  export(journey: Journey, onProgress?: (progress01: number) => void): Promise<Blob>;
}
