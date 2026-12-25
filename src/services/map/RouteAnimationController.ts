import { VEHICLE_CONFIG } from '../../config/vehicleConfig';
import type { Journey, RouteLeg, VehicleType } from '../../core';
import {
  buildCumulativeDistances,
  samplePathByDistance,
  type RawCoordinate,
} from '../../utils/geoUtils';
import { easeInOutCubic } from '../../utils/mathUtils';

export interface LegAnimationCache {
  readonly leg: RouteLeg;
  readonly cumulativeKm: readonly number[];
  readonly totalKm: number;
}

export interface AnimationFrameState {
  readonly activeLegIndex: number;
  readonly activeLeg: RouteLeg;
  readonly activeVehicle: VehicleType;
  readonly activeVehicleEmoji: string;
  readonly activeColor: string;
  readonly coordinate: RawCoordinate;
  readonly bearingDegrees: number;
  readonly activeTrail: RawCoordinate[];
  readonly completedLegIndices: number[];
  readonly traveledKm: number;
}

/**
 * Stateless/pure OOP animation timeline calculator.
 * Given a Journey and normalized progress [0, 1], deterministically computes
 * exact vehicle position, bearing, traveled distance, and revealed road trails.
 */
export class RouteAnimationController {
  private readonly caches: LegAnimationCache[];

  public constructor(journey: Journey) {
    this.caches = journey.legs.map((leg) => {
      const cumulativeKm = buildCumulativeDistances(leg.geometry);
      return {
        leg,
        cumulativeKm,
        totalKm: cumulativeKm[cumulativeKm.length - 1] ?? 0,
      };
    });
  }

  public get legCount(): number {
    return this.caches.length;
  }

  public sampleAt(progress01: number): AnimationFrameState | null {
    if (this.caches.length === 0) return null;

    const clamped = Math.min(1, Math.max(0, progress01));
    const scaled = clamped * this.caches.length;
    const activeLegIndex = Math.min(
      this.caches.length - 1,
      Math.floor(scaled),
    );
    const localRaw = clamped >= 1 ? 1 : scaled - activeLegIndex;
    const localT = easeInOutCubic(localRaw);

    const activeCache = this.caches[activeLegIndex];
    const sample = samplePathByDistance(
      activeCache.leg.geometry,
      activeCache.cumulativeKm,
      localT,
    );
    if (!sample) return null;

    const completedLegIndices: number[] = [];
    let traveledKm = 0;
    for (let i = 0; i < activeLegIndex; i += 1) {
      completedLegIndices.push(i);
      traveledKm += this.caches[i].leg.distanceKm;
    }
    traveledKm += activeCache.leg.distanceKm * localT;

    const meta = VEHICLE_CONFIG[activeCache.leg.vehicle];

    return {
      activeLegIndex,
      activeLeg: activeCache.leg,
      activeVehicle: activeCache.leg.vehicle,
      activeVehicleEmoji: meta.emoji,
      activeColor: meta.routeColor,
      coordinate: sample.coordinate,
      bearingDegrees: sample.bearingDegrees,
      activeTrail: sample.trail,
      completedLegIndices,
      traveledKm,
    };
  }
}
