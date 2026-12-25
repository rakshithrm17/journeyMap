import type { RecapTrip, YearRecap } from '../../core';
import { clamp, easeInOutCubic } from '../../utils/mathUtils';
import {
  RouteAnimationController,
  type AnimationFrameState,
} from './RouteAnimationController';

export type RecapPhase = 'trip' | 'outro' | 'hold';

export const RECAP_TIMELINE = {
  tripsEnd: 0.78, // 0..78%: play Trip 1, Trip 2, Trip 3... one by one
  outroEnd: 0.91, // 78..91%: smooth zoom-out to full map showing ALL trips
  // 91..100%: gentle hold with full color legend
} as const;

export interface RecapFrameState {
  readonly phase: RecapPhase;
  readonly activeTripIndex: number;
  readonly activeTrip: RecapTrip;
  readonly tripFrame: AnimationFrameState;
  readonly outroZoom01: number;
  readonly completedTripIndices: readonly number[];
  readonly cumulativeKm: number;
}

/**
 * Pure OOP timeline engine for multi-trip Year Recap Reels.
 * Plays each trip sequentially in its own color while keeping completed trips visible,
 * then smoothly unzooms to the grand-finale full map.
 */
export class RecapAnimationController {
  private readonly trips: readonly RecapTrip[];
  private readonly tripControllers: readonly RouteAnimationController[];

  public constructor(recap: YearRecap) {
    this.trips = recap.playableTrips;
    this.tripControllers = this.trips.map((t) => new RouteAnimationController(t.journey));
  }

  public get tripCount(): number {
    return this.trips.length;
  }

  public getTotalDurationSeconds(): number {
    return Math.max(10, Math.min(60, this.trips.length * 6.5 + 3.5));
  }

  public sampleAt(progress01: number): RecapFrameState | null {
    if (this.trips.length === 0) return null;

    const p = clamp(progress01, 0, 1);

    let phase: RecapPhase = 'trip';
    let tripGlobalT = 1;
    let outroZoom01 = 0;

    if (p < RECAP_TIMELINE.tripsEnd) {
      phase = 'trip';
      tripGlobalT = p / RECAP_TIMELINE.tripsEnd;
    } else if (p < RECAP_TIMELINE.outroEnd) {
      phase = 'outro';
      outroZoom01 = easeInOutCubic(
        (p - RECAP_TIMELINE.tripsEnd) / (RECAP_TIMELINE.outroEnd - RECAP_TIMELINE.tripsEnd),
      );
    } else {
      phase = 'hold';
      outroZoom01 = 1;
    }

    const scaled = tripGlobalT * this.trips.length;
    const activeTripIndex = Math.min(this.trips.length - 1, Math.floor(scaled));
    const localTripProgress =
      phase === 'trip'
        ? Math.min(0.78, (scaled - activeTripIndex) * 0.78) // skip individual outro per trip
        : 1;

    const tripFrame = this.tripControllers[activeTripIndex].sampleAt(localTripProgress);
    if (!tripFrame) return null;

    const completedTripIndices: number[] = [];
    let cumulativeKm = 0;
    for (let i = 0; i < activeTripIndex; i += 1) {
      completedTripIndices.push(i);
      cumulativeKm += this.trips[i].journey.totalDistanceKm;
    }
    cumulativeKm += tripFrame.traveledKm;

    return {
      phase,
      activeTripIndex,
      activeTrip: this.trips[activeTripIndex],
      tripFrame,
      outroZoom01,
      completedTripIndices,
      cumulativeKm,
    };
  }
}
