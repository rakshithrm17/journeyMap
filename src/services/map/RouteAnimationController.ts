import { VEHICLE_CONFIG } from '../../config/vehicleConfig';
import type { Journey, RouteLeg, VehicleType } from '../../core';
import {
  buildCumulativeDistances,
  samplePathByDistance,
  type RawCoordinate,
} from '../../utils/geoUtils';
import { clamp, easeInOutCubic } from '../../utils/mathUtils';

export type AnimationPhase = 'travel' | 'dwell' | 'outro' | 'hold';

export const ANIMATION_TIMELINE = {
  travelEnd: 0.78, // 0..78%: smooth destination-to-destination road travel
  outroEnd: 0.92, // 78..92%: smooth zoom-out to full route overview
  // 92..100%: gentle hold showing entire completed trip
} as const;

/** Fraction of each leg slot reserved for arriving/pausing on the destination stop. */
const LEG_DWELL_FRACTION = 0.14;

export interface LegAnimationCache {
  readonly leg: RouteLeg;
  readonly cumulativeKm: readonly number[];
  readonly totalKm: number;
  readonly targetZoom: number;
}

export interface AnimationFrameState {
  readonly phase: AnimationPhase;
  readonly travelProgress01: number;
  readonly outroZoom01: number;
  readonly activeLegIndex: number;
  readonly localLegProgress01: number;
  readonly targetZoom: number;
  readonly activeLeg: RouteLeg;
  readonly activeVehicle: VehicleType;
  readonly activeVehicleEmoji: string;
  readonly activeColor: string;
  readonly coordinate: RawCoordinate;
  readonly bearingDegrees: number;
  readonly completedLegIndices: number[];
  readonly highlightedStopId: string | null;
  readonly traveledKm: number;
}

/**
 * Picks a comfortable zoomed-in camera zoom level based on the ACTIVE leg's distance,
 * so the viewer travels leg-by-leg instead of cramming all stops into one frame.
 */
export function computeLegZoom(distanceKm: number): number {
  if (distanceKm <= 25) return 11.4;
  if (distanceKm <= 80) return 10.2;
  if (distanceKm <= 180) return 9.3;
  if (distanceKm <= 380) return 8.4;
  if (distanceKm <= 750) return 7.6;
  if (distanceKm <= 1500) return 6.4;
  if (distanceKm <= 3500) return 5.0;
  return 3.6;
}

/**
 * Pure OOP animation timeline calculator.
 * Given a Journey and normalized progress [0, 1], deterministically computes
 * per-leg progress (for GPU line-gradient rendering with zero geometry rebuilds),
 * destination dwell highlights, zoomed leg camera target, and outro zoom-out.
 */
export class RouteAnimationController {
  private readonly caches: LegAnimationCache[];

  public constructor(journey: Journey) {
    this.caches = journey.legs.map((leg) => {
      const cumulativeKm = buildCumulativeDistances(leg.geometry);
      const totalKm = cumulativeKm[cumulativeKm.length - 1] ?? leg.distanceKm;
      return {
        leg,
        cumulativeKm,
        totalKm,
        targetZoom: computeLegZoom(Math.max(leg.distanceKm, totalKm)),
      };
    });
  }

  public get legCount(): number {
    return this.caches.length;
  }

  public getLegZoom(legIndex: number): number {
    return this.caches[legIndex]?.targetZoom ?? 8;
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
    const slotT = travelProgress01 >= 1 ? 1 : scaled - activeLegIndex;

    let localLegProgress01 = 1;
    let highlightedStopId: string | null = null;
    const activeCache = this.caches[activeLegIndex];

    if (phase === 'travel') {
      const moveWindow = 1 - LEG_DWELL_FRACTION;
      if (slotT < moveWindow) {
        localLegProgress01 = easeInOutCubic(slotT / moveWindow);
        if (slotT < 0.08) {
          highlightedStopId = activeCache.leg.fromStopId;
        }
      } else {
        // Brief destination arrival dwell showing Polaroid photo nicely
        phase = 'dwell';
        localLegProgress01 = 1;
        highlightedStopId = activeCache.leg.toStopId;
      }
    } else {
      localLegProgress01 = 1;
    }

    const sample = samplePathByDistance(
      activeCache.leg.geometry,
      activeCache.cumulativeKm,
      localLegProgress01,
    );
    if (!sample) return null;

    const completedLegIndices: number[] = [];
    let traveledKm = 0;
    for (let i = 0; i < activeLegIndex; i += 1) {
      completedLegIndices.push(i);
      traveledKm += this.caches[i].leg.distanceKm;
    }
    traveledKm += activeCache.leg.distanceKm * localLegProgress01;

    const meta = VEHICLE_CONFIG[activeCache.leg.vehicle];

    return {
      phase,
      travelProgress01,
      outroZoom01,
      activeLegIndex,
      localLegProgress01,
      targetZoom: activeCache.targetZoom,
      activeLeg: activeCache.leg,
      activeVehicle: activeCache.leg.vehicle,
      activeVehicleEmoji: meta.emoji,
      activeColor: meta.routeColor,
      coordinate: sample.coordinate,
      bearingDegrees: sample.bearingDegrees,
      completedLegIndices,
      highlightedStopId,
      traveledKm,
    };
  }
}
