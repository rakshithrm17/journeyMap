import { EXTERNAL_ENDPOINTS } from '../../config/appConfig';
import { VEHICLE_CONFIG } from '../../config/vehicleConfig';
import {
  GeoCoordinate,
  type IRouteProvider,
  type RouteResult,
  VehicleType,
} from '../../core';
import { Logger } from '../../utils/logger';
import { simplifyPolyline } from '../../utils/geoUtils';
import { GeodesicRouteService } from './GeodesicRouteService';

interface OsrmRouteResponse {
  readonly code?: string;
  readonly routes?: readonly {
    readonly distance?: number;
    readonly geometry?: {
      readonly coordinates?: readonly (readonly [number, number])[];
    };
  }[];
}

export class OsrmRouteService implements IRouteProvider {
  private readonly logger = new Logger('OsrmRouteService');
  private readonly cache = new Map<string, RouteResult>();
  private readonly fallback: IRouteProvider;
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;

  public constructor(
    options: {
      fetchImpl?: typeof fetch;
      fallback?: IRouteProvider;
      baseUrl?: string;
    } = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.fallback = options.fallback ?? new GeodesicRouteService();
    this.baseUrl = options.baseUrl ?? EXTERNAL_ENDPOINTS.osrmRouting;
  }

  public async computeRoute(
    from: GeoCoordinate,
    to: GeoCoordinate,
    vehicle: VehicleType,
  ): Promise<RouteResult> {
    // Airplanes and boats always use smooth spherical arcs locally.
    if (!VEHICLE_CONFIG[vehicle].supportsRoadRouting) {
      return this.fallback.computeRoute(from, to, vehicle);
    }

    const cacheKey = `${vehicle}:${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(4)},${to.lng.toFixed(4)}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const profile = vehicle === VehicleType.BIKE ? 'cycling' : 'driving';
    const url = `${this.baseUrl}${profile}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;

    try {
      const response = await this.fetchImpl(url);
      if (!response.ok) {
        this.logger.warn(`OSRM returned HTTP ${response.status}; using geodesic fallback`);
        return this.fallback.computeRoute(from, to, vehicle);
      }

      const payload = (await response.json()) as OsrmRouteResponse;
      const route = payload.routes?.[0];
      const rawCoords = route?.geometry?.coordinates;

      if (payload.code !== 'Ok' || !route || !rawCoords || rawCoords.length < 2) {
        return this.fallback.computeRoute(from, to, vehicle);
      }

      const rawValid = rawCoords
        .filter(([lng, lat]) => GeoCoordinate.isValidValues(lat, lng))
        .map(([lng, lat]) => new GeoCoordinate(lat, lng));

      if (rawValid.length < 2) {
        return this.fallback.computeRoute(from, to, vehicle);
      }

      // Simplify huge 5,000+ vertex highway routes to ~360 crisp bend-preserving points
      const geometry = simplifyPolyline(rawValid, 360);

      const result: RouteResult = {
        geometry,
        distanceKm: (route.distance ?? 0) / 1000,
        source: 'api',
      };
      this.cache.set(cacheKey, result);
      return result;
    } catch (error) {
      this.logger.warn('OSRM routing failed; falling back to geodesic arc', error);
      return this.fallback.computeRoute(from, to, vehicle);
    }
  }
}
