import { shortestLongitudeDelta, type RawCoordinate } from '../../utils/geoUtils';
import { clamp, lerp, normalizeLongitude } from '../../utils/mathUtils';

/**
 * Frame-rate-independent exponential camera damping (low-pass filter).
 * Keeps the vehicle locked to the exact winding road while making the camera
 * glide smoothly with zero hairpin shaking or jitter.
 */
export class CameraSmoother {
  private current: RawCoordinate | null = null;
  private readonly stiffness: number;

  public constructor(stiffness = 2.6) {
    this.stiffness = Math.max(0.1, stiffness);
  }

  public reset(initial?: RawCoordinate | null): void {
    this.current = initial ? { lat: initial.lat, lng: initial.lng } : null;
  }

  public get position(): RawCoordinate | null {
    return this.current;
  }

  public update(target: RawCoordinate, dtSeconds: number): RawCoordinate {
    if (!this.current) {
      this.current = { lat: target.lat, lng: target.lng };
      return this.current;
    }

    const safeDt = clamp(dtSeconds, 0, 0.25);
    const alpha = 1 - Math.exp(-this.stiffness * safeDt);
    const dLng = shortestLongitudeDelta(this.current.lng, target.lng);

    this.current = {
      lat: lerp(this.current.lat, target.lat, alpha),
      lng: normalizeLongitude(this.current.lng + dLng * alpha),
    };
    return this.current;
  }

  /**
   * Computes a smooth blend between two geographic coordinates (used for outro zoom-out).
   */
  public static blendCoordinates(
    from: RawCoordinate,
    to: RawCoordinate,
    t: number,
  ): RawCoordinate {
    const k = clamp(t, 0, 1);
    const dLng = shortestLongitudeDelta(from.lng, to.lng);
    return {
      lat: lerp(from.lat, to.lat, k),
      lng: normalizeLongitude(from.lng + dLng * k),
    };
  }
}
