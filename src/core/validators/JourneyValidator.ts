import { APP_CONFIG } from '../../config/appConfig';
import { VEHICLE_CONFIG, isValidVehicleType } from '../../config/vehicleConfig';
import { OutputMode, VehicleType } from '../enums';
import type { ValidationIssue, ValidationResult } from '../interfaces';
import { GeoCoordinate } from '../models/GeoCoordinate';
import type { Journey } from '../models/Journey';
import type { Stop } from '../models/Stop';

export class JourneyValidator {
  public static validateStopInput(
    label: string,
    lat: number,
    lng: number,
    vehicle?: unknown,
  ): ValidationResult {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!label.trim()) {
      errors.push({
        code: 'BLANK_STOP_LABEL',
        message: 'Location name is required.',
        severity: 'error',
        field: 'label',
      });
    }

    if (!GeoCoordinate.isValidValues(lat, lng)) {
      errors.push({
        code: 'INVALID_COORDINATE',
        message: 'Coordinates must be valid finite numbers (lat -90..90, lng -180..180).',
        severity: 'error',
        field: 'coordinate',
      });
    }

    if (vehicle !== undefined && !isValidVehicleType(vehicle)) {
      errors.push({
        code: 'INVALID_VEHICLE',
        message: 'Please select a valid vehicle: Car, Bike, Train, Airplane, or Boat.',
        severity: 'error',
        field: 'vehicle',
      });
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  public static validateLeg(
    from: Stop,
    to: Stop,
    vehicle: VehicleType,
  ): ValidationIssue[] {
    const warnings: ValidationIssue[] = [];
    const distanceKm = from.coordinate.distanceToKm(to.coordinate);

    if (
      VEHICLE_CONFIG[vehicle].supportsRoadRouting &&
      distanceKm > APP_CONFIG.longDistanceRoadWarningKm
    ) {
      warnings.push({
        code: 'LONG_ROAD_DISTANCE',
        message: `Distance is ~${Math.round(distanceKm).toLocaleString()} km for ${VEHICLE_CONFIG[vehicle].label}. Consider Airplane or Boat.`,
        severity: 'warning',
        field: 'vehicle',
      });
    }

    return warnings;
  }

  public static validatePhotoFile(file: {
    readonly type: string;
    readonly size: number;
    readonly name: string;
  }): ValidationResult {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (
      !APP_CONFIG.allowedPhotoMimeTypes.includes(
        file.type as (typeof APP_CONFIG.allowedPhotoMimeTypes)[number],
      )
    ) {
      errors.push({
        code: 'UNSUPPORTED_PHOTO_TYPE',
        message: `"${file.name}" is not a supported image. Use JPEG, PNG, or WebP.`,
        severity: 'error',
        field: 'photo',
      });
    }

    if (file.size <= 0) {
      errors.push({
        code: 'EMPTY_PHOTO_FILE',
        message: `"${file.name}" appears to be empty.`,
        severity: 'error',
        field: 'photo',
      });
    } else if (file.size > APP_CONFIG.maxPhotoUploadBytes) {
      errors.push({
        code: 'PHOTO_TOO_LARGE',
        message: `"${file.name}" exceeds the 10 MB limit. Please pick a smaller photo.`,
        severity: 'error',
        field: 'photo',
      });
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  public static canExport(journey: Journey): ValidationResult {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!journey.source) {
      errors.push({
        code: 'MISSING_SOURCE',
        message: 'Please select a starting source location first.',
        severity: 'error',
        field: 'source',
      });
      return { valid: false, errors, warnings };
    }

    if (journey.outputMode === OutputMode.VIDEO && journey.destinations.length === 0) {
      errors.push({
        code: 'VIDEO_NEEDS_DESTINATION',
        message: 'Add at least 1 destination to animate your journey video.',
        severity: 'error',
        field: 'destinations',
      });
    }

    const orderedStops = journey.getOrderedStops();
    for (let i = 0; i < journey.legs.length; i += 1) {
      const leg = journey.legs[i];
      warnings.push(
        ...JourneyValidator.validateLeg(
          orderedStops[i],
          orderedStops[i + 1],
          leg.vehicle,
        ),
      );
    }

    return { valid: errors.length === 0, errors, warnings };
  }
}
