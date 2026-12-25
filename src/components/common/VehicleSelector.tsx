import { ALL_VEHICLES, VEHICLE_CONFIG } from '../../config/vehicleConfig';
import type { VehicleType } from '../../core';

interface VehicleSelectorProps {
  readonly value: VehicleType;
  readonly onChange: (vehicle: VehicleType) => void;
  readonly label?: string;
}

export function VehicleSelector({ value, onChange, label }: VehicleSelectorProps) {
  return (
    <div>
      {label && <span className="field-label">{label}</span>}
      <div className="vehicle-grid" role="group" aria-label={label ?? 'Select vehicle'}>
        {ALL_VEHICLES.map((type) => {
          const meta = VEHICLE_CONFIG[type];
          const active = value === type;
          return (
            <button
              key={type}
              type="button"
              className={`vehicle-pill${active ? ' active' : ''}`}
              onClick={() => onChange(type)}
              aria-pressed={active}
            >
              <span aria-hidden="true" style={{ fontSize: '1.15rem' }}>
                {meta.emoji}
              </span>
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
