import { APP_CONFIG } from '../../config/appConfig';
import {
  GeoCoordinate,
  type IRouteProvider,
  type RouteResult,
  type VehicleType,
} from '../../core';
import { interpolateGreatCircle } from '../../utils/geoUtils';

export class GeodesicRouteService implements IRouteProvider {
  public async computeRoute(
    from: GeoCoordinate,
    to: GeoCoordinate,
    _vehicle: VehicleType,
  ): Promise<RouteResult> {
    const rawPoints = interpolateGreatCircle(
      from,
      to,
      APP_CONFIG.geodesicSamplePoints,
    );
    return {
      geometry: rawPoints.map((pt) => new GeoCoordinate(pt.lat, pt.lng)),
      distanceKm: from.distanceToKm(to),
      source: 'geodesic_fallback',
    };
  }
}
