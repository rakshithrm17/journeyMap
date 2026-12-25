import { APP_CONFIG } from '../../config/appConfig';
import { isValidVehicleType } from '../../config/vehicleConfig';
import { generateId } from '../../utils/fileUtils';
import { interpolateGreatCircle } from '../../utils/geoUtils';
import { AspectRatio, OutputMode, StopRole, VehicleType } from '../enums';
import { InvalidVehicleError, ValidationError } from '../errors/AppError';
import { GeoCoordinate } from './GeoCoordinate';
import { RouteLeg, type RouteGeometrySource } from './RouteLeg';
import { Stop, type StopJSON } from './Stop';

export interface JourneyJSON {
  readonly id: string;
  readonly title: string;
  readonly outputMode: OutputMode;
  readonly aspectRatio: AspectRatio;
  readonly defaultVehicle: VehicleType;
  readonly returnToSource: boolean;
  readonly returnVehicleOverride: VehicleType | null;
  readonly destinationVehicleOverrides: Record<string, VehicleType>;
  readonly source: StopJSON | null;
  readonly destinations: readonly StopJSON[];
}

export class Journey {
  public readonly id: string;
  public readonly outputMode: OutputMode;

  private _title: string;
  private _aspectRatio: AspectRatio;
  private _defaultVehicle: VehicleType;
  private _returnToSource: boolean;
  private _returnVehicleOverride: VehicleType | null;
  private _source: Stop | null;
  private _destinations: Stop[];
  private _destinationVehicleOverrides: Map<string, VehicleType>;
  private _legs: RouteLeg[];

  public constructor(props: {
    id?: string;
    title?: string;
    outputMode: OutputMode;
    aspectRatio?: AspectRatio;
    defaultVehicle?: VehicleType;
  }) {
    const defaultVehicle = props.defaultVehicle ?? VehicleType.CAR;
    if (!isValidVehicleType(defaultVehicle)) {
      throw new InvalidVehicleError(defaultVehicle);
    }

    this.id = props.id ?? generateId('journey');
    this.outputMode = props.outputMode;
    this._title = (props.title ?? 'My Journey').trim() || 'My Journey';
    this._aspectRatio = props.aspectRatio ?? AspectRatio.PORTRAIT_9_16;
    this._defaultVehicle = defaultVehicle;
    this._returnToSource = false;
    this._returnVehicleOverride = null;
    this._source = null;
    this._destinations = [];
    this._destinationVehicleOverrides = new Map();
    this._legs = [];
  }

  public get title(): string {
    return this._title;
  }

  public get aspectRatio(): AspectRatio {
    return this._aspectRatio;
  }

  public get defaultVehicle(): VehicleType {
    return this._defaultVehicle;
  }

  public get returnToSource(): boolean {
    return this._returnToSource;
  }

  public get source(): Stop | null {
    return this._source;
  }

  public get destinations(): readonly Stop[] {
    return [...this._destinations];
  }

  public get legs(): readonly RouteLeg[] {
    return [...this._legs];
  }

  public get totalDistanceKm(): number {
    return this._legs.reduce((sum, leg) => sum + leg.distanceKm, 0);
  }

  public setTitle(title: string): void {
    // Allow clearing the input freely while typing; display/export applies fallback.
    this._title = title;
  }

  public get displayTitle(): string {
    return this._title.trim() || 'My Journey';
  }

  public setAspectRatio(ratio: AspectRatio): void {
    this._aspectRatio = ratio;
  }

  public setSource(stop: Stop, defaultVehicle?: VehicleType): void {
    if (stop.role !== StopRole.SOURCE) {
      throw new ValidationError('Source stop must have role "source".', 'INVALID_STOP_ROLE');
    }
    if (defaultVehicle !== undefined) {
      if (!isValidVehicleType(defaultVehicle)) {
        throw new InvalidVehicleError(defaultVehicle);
      }
      this._defaultVehicle = defaultVehicle;
    }
    this._source = stop;
    this.rebuildLegs();
  }

  public setDefaultVehicle(vehicle: VehicleType): void {
    if (!isValidVehicleType(vehicle)) {
      throw new InvalidVehicleError(vehicle);
    }
    this._defaultVehicle = vehicle;
    for (const leg of this._legs) {
      leg.applyDefaultVehicle(vehicle);
    }
  }

  public addDestination(stop: Stop, vehicleOverride?: VehicleType): void {
    if (!this._source) {
      throw new ValidationError(
        'Please set a source stop before adding destinations.',
        'SOURCE_REQUIRED',
      );
    }
    if (stop.role !== StopRole.DESTINATION) {
      throw new ValidationError(
        'Destination stop must have role "destination".',
        'INVALID_STOP_ROLE',
      );
    }
    if (vehicleOverride !== undefined && !isValidVehicleType(vehicleOverride)) {
      throw new InvalidVehicleError(vehicleOverride);
    }

    const previousStop =
      this._destinations.length > 0
        ? this._destinations[this._destinations.length - 1]
        : this._source;

    if (
      previousStop.coordinate.equals(
        stop.coordinate,
        APP_CONFIG.minStopDistanceMeters,
      )
    ) {
      throw new ValidationError(
        `"${stop.label}" is at the same location as the previous stop "${previousStop.label}".`,
        'DUPLICATE_CONSECUTIVE_STOP',
      );
    }

    this._destinations.push(stop);
    if (vehicleOverride !== undefined) {
      this._destinationVehicleOverrides.set(stop.id, vehicleOverride);
    }
    this.rebuildLegs();
  }

  public removeDestination(stopId: string): void {
    const next = this._destinations.filter((stop) => stop.id !== stopId);
    if (next.length === this._destinations.length) {
      return;
    }
    this._destinations = next;
    this._destinationVehicleOverrides.delete(stopId);

    // Avoid dangling return leg if no destinations remain.
    if (this._destinations.length === 0) {
      this._returnToSource = false;
      this._returnVehicleOverride = null;
    }
    this.rebuildLegs();
  }

  public reorderDestinations(fromIndex: number, toIndex: number): void {
    const len = this._destinations.length;
    if (fromIndex < 0 || fromIndex >= len || toIndex < 0 || toIndex >= len) {
      throw new ValidationError(
        'Destination reorder index is out of bounds.',
        'INVALID_REORDER_INDEX',
      );
    }
    if (fromIndex === toIndex) return;

    const updated = [...this._destinations];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    this._destinations = updated;
    this.rebuildLegs();
  }

  public updateStopPhoto(stopId: string, photo: Stop['photo']): void {
    if (this._source?.id === stopId) {
      this._source = this._source.withPhoto(photo);
      return;
    }
    this._destinations = this._destinations.map((stop) =>
      stop.id === stopId ? stop.withPhoto(photo) : stop,
    );
  }

  public setLegVehicle(legId: string, vehicle: VehicleType): void {
    if (!isValidVehicleType(vehicle)) {
      throw new InvalidVehicleError(vehicle);
    }
    const leg = this._legs.find((item) => item.id === legId);
    if (!leg) {
      throw new ValidationError(`Leg "${legId}" not found.`, 'LEG_NOT_FOUND');
    }
    if (leg.isReturnLeg) {
      this._returnVehicleOverride = vehicle;
    } else {
      this._destinationVehicleOverrides.set(leg.toStopId, vehicle);
    }
    leg.overrideVehicle(vehicle);
  }

  public resetLegVehicleToDefault(legId: string): void {
    const leg = this._legs.find((item) => item.id === legId);
    if (!leg) {
      throw new ValidationError(`Leg "${legId}" not found.`, 'LEG_NOT_FOUND');
    }
    if (leg.isReturnLeg) {
      this._returnVehicleOverride = null;
    } else {
      this._destinationVehicleOverrides.delete(leg.toStopId);
    }
    leg.resetToDefault(this._defaultVehicle);
  }

  public setReturnToSource(enabled: boolean, returnVehicleOverride?: VehicleType): void {
    if (returnVehicleOverride !== undefined && !isValidVehicleType(returnVehicleOverride)) {
      throw new InvalidVehicleError(returnVehicleOverride);
    }
    if (enabled && (!this._source || this._destinations.length === 0)) {
      this._returnToSource = false;
      this._returnVehicleOverride = null;
      this.rebuildLegs();
      return;
    }

    this._returnToSource = enabled;
    if (!enabled) {
      this._returnVehicleOverride = null;
    } else if (returnVehicleOverride !== undefined) {
      this._returnVehicleOverride = returnVehicleOverride;
    }
    this.rebuildLegs();
  }

  public updateLegRoute(
    legId: string,
    geometry: readonly GeoCoordinate[],
    distanceKm: number,
    routeSource: RouteGeometrySource,
  ): void {
    const leg = this._legs.find((item) => item.id === legId);
    if (!leg) return;
    leg.setRouteGeometry(geometry, distanceKm, routeSource);
  }

  public getOrderedStops(): Stop[] {
    if (!this._source) return [];
    const stops = [this._source, ...this._destinations];
    if (this._returnToSource && this._destinations.length > 0) {
      stops.push(this._source);
    }
    return stops;
  }

  /**
   * Deterministically rebuilds all legs from current stops and vehicle overrides.
   * Guarantees idempotency for returnToSource, preserves manual leg overrides,
   * and reuses already-fetched road geometries when endpoints and vehicle still match.
   */
  public rebuildLegs(): void {
    const previousByKey = new Map<string, RouteLeg>();
    for (const prev of this._legs) {
      previousByKey.set(`${prev.fromStopId}->${prev.toStopId}:${prev.vehicle}`, prev);
    }

    const orderedStops = this.getOrderedStops();
    const nextLegs: RouteLeg[] = [];

    for (let i = 0; i < orderedStops.length - 1; i += 1) {
      const from = orderedStops[i];
      const to = orderedStops[i + 1];
      const isReturnLeg =
        this._returnToSource &&
        this._destinations.length > 0 &&
        i === orderedStops.length - 2;

      const override = isReturnLeg
        ? this._returnVehicleOverride
        : (this._destinationVehicleOverrides.get(to.id) ?? null);
      const vehicle = override ?? this._defaultVehicle;
      const existing = previousByKey.get(`${from.id}->${to.id}:${vehicle}`);

      const geometry = existing
        ? existing.geometry
        : interpolateGreatCircle(
            from.coordinate,
            to.coordinate,
            APP_CONFIG.geodesicSamplePoints,
          ).map((pt) => new GeoCoordinate(pt.lat, pt.lng));

      nextLegs.push(
        new RouteLeg({
          id: isReturnLeg ? `leg-return-${from.id}` : `leg-${from.id}-${to.id}`,
          fromStopId: from.id,
          toStopId: to.id,
          vehicle,
          isVehicleOverridden: override !== null,
          isReturnLeg,
          distanceKm: existing ? existing.distanceKm : from.coordinate.distanceToKm(to.coordinate),
          routeSource: existing ? existing.routeSource : 'geodesic_fallback',
          geometry,
        }),
      );
    }

    this._legs = nextLegs;
  }

  public toJSON(): JourneyJSON {
    return {
      id: this.id,
      title: this._title,
      outputMode: this.outputMode,
      aspectRatio: this._aspectRatio,
      defaultVehicle: this._defaultVehicle,
      returnToSource: this._returnToSource,
      returnVehicleOverride: this._returnVehicleOverride,
      destinationVehicleOverrides: Object.fromEntries(this._destinationVehicleOverrides),
      source: this._source ? this._source.toJSON() : null,
      destinations: this._destinations.map((d) => d.toJSON()),
    };
  }

  public static fromJSON(json: JourneyJSON): Journey {
    const journey = new Journey({
      id: json.id,
      title: json.title,
      outputMode: json.outputMode,
      aspectRatio: json.aspectRatio,
      defaultVehicle: json.defaultVehicle,
    });
    if (json.source) {
      journey.setSource(Stop.fromJSON(json.source));
    }
    for (const destJson of json.destinations) {
      const override = json.destinationVehicleOverrides[destJson.id];
      journey.addDestination(Stop.fromJSON(destJson), override);
    }
    if (json.returnToSource) {
      journey.setReturnToSource(true, json.returnVehicleOverride ?? undefined);
    }
    return journey;
  }
}
