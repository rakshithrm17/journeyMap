import { VEHICLE_CONFIG } from '../../config/vehicleConfig';
import type { Journey, RouteLeg, VehicleType } from '../../core';
import {
  buildCumulativeDistances,
  samplePathByDistance,
  type RawCoordinate,
} from '../../utils/geoUtils';
import { clamp, easeInOutCubic } from '../../utils/mathUtils';

export type AnimationPhase = 'travel' | 'outro' | 'hold';

export const ANIMATION_TIMELINE = {
  travelEnd: 0.78, // 0..78%: smooth road travel
  outroEnd: 0.92, // 78..92%: smooth zoom-out to full route overview
  // 92..100%: gentle hold showing entire completed trip
} as const;

export interface LegAnimationCache {
  readonly leg: RouteLeg;
  readonly cumulativeKm: readonly number[];
  readonly totalKm: number;
}

export interface AnimationFrameState {
  readonly phase: AnimationPhase;
  readonly travelProgress01: number;
  readonly outroZoom01: number;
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
 * Pure OOP animation timeline calculator.
 * Given a Journey and normalized progress [0, 1], deterministically computes
 * travel vs. outro zoom-out phase, exact vehicle position on the road,
 * traveled distance, and revealed road trails.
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

    const p = clamp(progress01, 0, 1);

    let phase: AnimationPhase = 'travel';
    let travelProgress01 = 1;
    let outroZoom01 = 0;

    if (p < ANIMATION_TIMELINE.travelEnd) {
      phase = 'travel';
      travelProgress01 = p / ANIMATION_TIMELINE.travelEnd;
      outroZoom01 = 0;
    } else if (p < ANIMATION_TIMELINE.outroEnd) {
      phase = 'outro';
      travelProgress01 = 1;
      outroZoom01 = easeInOutCubic(
        (p - ANIMATION_TIMELINE.travelEnd) /
          (ANIMATION_TIMELINE.outroEnd - ANIMATION_TIMELINE.travelEnd),
      );
    } else {
      phase = 'hold';
      travelProgress01 = 1;
      outroZoom01 = 1;
    }

    const scaled = travelProgress01 * this.caches.length;
    const activeLegIndex = Math.min(
      this.caches.length - 1,
      Math.floor(scaled),
    );
    const localRaw = travelProgress01 >= 1 ? 1 : scaled - activeLegIndex;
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
      phase,
      travelProgress01,
      outroZoom01,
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
