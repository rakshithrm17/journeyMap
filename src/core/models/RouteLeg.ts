import { VehicleType } from '../enums';
import { InvalidVehicleError } from '../errors/AppError';
import { isValidVehicleType } from '../../config/vehicleConfig';
import { GeoCoordinate, type GeoCoordinateJSON } from './GeoCoordinate';

export interface RouteLegJSON {
  readonly id: string;
  readonly fromStopId: string;
  readonly toStopId: string;
  readonly vehicle: VehicleType;
  readonly isVehicleOverridden: boolean;
  readonly isReturnLeg: boolean;
  readonly distanceKm: number;
  readonly geometry: readonly GeoCoordinateJSON[];
}

export class RouteLeg {
  public readonly id: string;
  public readonly fromStopId: string;
  public readonly toStopId: string;
  public readonly isReturnLeg: boolean;
  public readonly distanceKm: number;
  public readonly geometry: readonly GeoCoordinate[];

  private _vehicle: VehicleType;
  private _isVehicleOverridden: boolean;

  public constructor(props: {
    id: string;
    fromStopId: string;
    toStopId: string;
    vehicle: VehicleType;
    isVehicleOverridden: boolean;
    isReturnLeg: boolean;
    distanceKm: number;
    geometry: readonly GeoCoordinate[];
  }) {
    if (!isValidVehicleType(props.vehicle)) {
      throw new InvalidVehicleError(props.vehicle);
    }
    this.id = props.id;
    this.fromStopId = props.fromStopId;
    this.toStopId = props.toStopId;
    this._vehicle = props.vehicle;
    this._isVehicleOverridden = props.isVehicleOverridden;
    this.isReturnLeg = props.isReturnLeg;
    this.distanceKm = props.distanceKm;
    this.geometry = props.geometry;
  }

  public get vehicle(): VehicleType {
    return this._vehicle;
  }

  public get isVehicleOverridden(): boolean {
    return this._isVehicleOverridden;
  }

  public resolveVehicle(defaultVehicle: VehicleType): VehicleType {
    return this._isVehicleOverridden ? this._vehicle : defaultVehicle;
  }

  public applyDefaultVehicle(defaultVehicle: VehicleType): void {
    if (!isValidVehicleType(defaultVehicle)) {
      throw new InvalidVehicleError(defaultVehicle);
    }
    if (!this._isVehicleOverridden) {
      this._vehicle = defaultVehicle;
    }
  }

  public overrideVehicle(vehicle: VehicleType): void {
    if (!isValidVehicleType(vehicle)) {
      throw new InvalidVehicleError(vehicle);
    }
    this._vehicle = vehicle;
    this._isVehicleOverridden = true;
  }

  public resetToDefault(defaultVehicle: VehicleType): void {
    if (!isValidVehicleType(defaultVehicle)) {
      throw new InvalidVehicleError(defaultVehicle);
    }
    this._vehicle = defaultVehicle;
    this._isVehicleOverridden = false;
  }

  public toJSON(): RouteLegJSON {
    return {
      id: this.id,
      fromStopId: this.fromStopId,
      toStopId: this.toStopId,
      vehicle: this._vehicle,
      isVehicleOverridden: this._isVehicleOverridden,
      isReturnLeg: this.isReturnLeg,
      distanceKm: this.distanceKm,
      geometry: this.geometry.map((pt) => pt.toJSON()),
    };
  }
}
