import { VehicleType } from '../core/enums';

export interface VehicleMeta {
  readonly type: VehicleType;
  readonly label: string;
  readonly emoji: string;
  readonly routeColor: string;
  readonly averageSpeedKmh: number;
  readonly supportsRoadRouting: boolean;
  readonly arcLiftFactor: number;
}

export const VEHICLE_CONFIG: Readonly<Record<VehicleType, VehicleMeta>> = {
  [VehicleType.CAR]: {
    type: VehicleType.CAR,
    label: 'Car',
    emoji: '🚗',
    routeColor: '#2563eb',
    averageSpeedKmh: 80,
    supportsRoadRouting: true,
    arcLiftFactor: 0,
  },
  [VehicleType.BIKE]: {
    type: VehicleType.BIKE,
    label: 'Bike',
    emoji: '🏍️',
    routeColor: '#16a34a',
    averageSpeedKmh: 45,
    supportsRoadRouting: true,
    arcLiftFactor: 0,
  },
  [VehicleType.TRAIN]: {
    type: VehicleType.TRAIN,
    label: 'Train',
    emoji: '🚆',
    routeColor: '#ea580c',
    averageSpeedKmh: 95,
    supportsRoadRouting: true,
    arcLiftFactor: 0,
  },
  [VehicleType.AIRPLANE]: {
    type: VehicleType.AIRPLANE,
    label: 'Airplane',
    emoji: '✈️',
    routeColor: '#dc2626',
    averageSpeedKmh: 820,
    supportsRoadRouting: false,
    arcLiftFactor: 0.25,
  },
  [VehicleType.BOAT]: {
    type: VehicleType.BOAT,
    label: 'Boat',
    emoji: '🚢',
    routeColor: '#0891b2',
    averageSpeedKmh: 38,
    supportsRoadRouting: false,
    arcLiftFactor: 0.08,
  },
};

export const ALL_VEHICLES: readonly VehicleType[] = [
  VehicleType.CAR,
  VehicleType.BIKE,
  VehicleType.TRAIN,
  VehicleType.AIRPLANE,
  VehicleType.BOAT,
];

export function isValidVehicleType(value: unknown): value is VehicleType {
  return (
    typeof value === 'string' &&
    ALL_VEHICLES.includes(value as VehicleType)
  );
}
