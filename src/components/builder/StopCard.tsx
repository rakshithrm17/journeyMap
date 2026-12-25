import { VEHICLE_CONFIG } from '../../config/vehicleConfig';
import type { IPhotoProcessor, PhotoAsset, Stop, VehicleType } from '../../core';
import { PhotoPinUploader } from './PhotoPinUploader';
import { VehicleSelector } from '../common/VehicleSelector';

interface StopCardProps {
  readonly stop: Stop;
  readonly badgeText: string;
  readonly isSource?: boolean;
  readonly vehicle?: VehicleType;
  readonly isVehicleOverridden?: boolean;
  readonly defaultVehicle?: VehicleType;
  readonly photoProcessor: IPhotoProcessor;
  readonly onPhotoChange: (photo: PhotoAsset | null) => void;
  readonly onVehicleChange?: (vehicle: VehicleType) => void;
  readonly onResetVehicle?: () => void;
  readonly onMoveUp?: () => void;
  readonly onMoveDown?: () => void;
  readonly onRemove?: () => void;
}

export function StopCard({
  stop,
  badgeText,
  isSource = false,
  vehicle,
  isVehicleOverridden = false,
  defaultVehicle,
  photoProcessor,
  onPhotoChange,
  onVehicleChange,
  onResetVehicle,
  onMoveUp,
  onMoveDown,
  onRemove,
}: StopCardProps) {
  return (
    <article className="stop-card">
      <div className="stop-card-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span className={`stop-badge${isSource ? ' source' : ''}`}>{badgeText}</span>
          <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {stop.label}
          </strong>
        </div>

        {!isSource && (
          <div style={{ display: 'flex', gap: 4 }}>
            {onMoveUp && (
              <button type="button" className="btn btn-sm" onClick={onMoveUp} title="Move up">
                ↑
              </button>
            )}
            {onMoveDown && (
              <button type="button" className="btn btn-sm" onClick={onMoveDown} title="Move down">
                ↓
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={onRemove}
                title="Remove stop"
              >
                ✕
              </button>
            )}
          </div>
        )}
      </div>

      <span className="muted">
        {stop.coordinate.lat.toFixed(4)}, {stop.coordinate.lng.toFixed(4)}
      </span>

      <PhotoPinUploader
        photo={stop.photo}
        processor={photoProcessor}
        onChange={onPhotoChange}
      />

      {vehicle && onVehicleChange && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="field-label" style={{ marginBottom: 4 }}>
              {isSource
                ? 'Default vehicle for entire journey'
                : isVehicleOverridden
                  ? 'Vehicle (custom override)'
                  : `Vehicle (default: ${defaultVehicle ? VEHICLE_CONFIG[defaultVehicle].label : ''})`}
            </span>
            {!isSource && isVehicleOverridden && onResetVehicle && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onResetVehicle}
              >
                Reset to default
              </button>
            )}
          </div>
          <VehicleSelector value={vehicle} onChange={onVehicleChange} />
        </div>
      )}
    </article>
  );
}
