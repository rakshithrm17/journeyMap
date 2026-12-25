export class AppError extends Error {
  public readonly code: string;

  public constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  public constructor(message: string, code = 'VALIDATION_ERROR') {
    super(code, message);
  }
}

export class InvalidCoordinateError extends ValidationError {
  public constructor(lat: number, lng: number) {
    super(
      `Invalid coordinate (${lat}, ${lng}). Latitude must be [-90, 90] and longitude [-180, 180].`,
      'INVALID_COORDINATE',
    );
  }
}

export class InvalidVehicleError extends ValidationError {
  public constructor(vehicle: unknown) {
    super(
      `Unsupported vehicle "${String(vehicle)}". Allowed: car, bike, train, airplane, boat.`,
      'INVALID_VEHICLE',
    );
  }
}

export class PhotoValidationError extends ValidationError {
  public constructor(message: string) {
    super(message, 'PHOTO_VALIDATION_ERROR');
  }
}

export class RateLimitError extends AppError {
  public readonly retryAfterMs?: number;

  public constructor(message: string, retryAfterMs?: number) {
    super('RATE_LIMIT', message);
    this.retryAfterMs = retryAfterMs;
  }
}

export class ExportError extends AppError {
  public constructor(message: string) {
    super('EXPORT_ERROR', message);
  }
}
