import { useEffect, useMemo, useState } from 'react';
import {
  type GeoCoordinate,
  type IGeocoder,
  type IPhotoProcessor,
  type IRouteProvider,
  Journey,
  JourneyValidator,
  type PhotoAsset,
  Stop,
  StopRole,
  VehicleType,
} from '../core';
import { VEHICLE_CONFIG } from '../config/vehicleConfig';
import { PlaceSearchInput } from '../components/builder/PlaceSearchInput';
import { MapLibrePreviewPanel } from '../components/builder/MapLibrePreviewPanel';
import { StopCard } from '../components/builder/StopCard';
import { VehicleSelector } from '../components/common/VehicleSelector';

interface BuilderPageProps {
  readonly journey: Journey;
  readonly revision: number;
  readonly isDarkTheme: boolean;
  readonly geocoder: IGeocoder;
  readonly routeProvider: IRouteProvider;
  readonly photoProcessor: IPhotoProcessor;
  readonly onMutate: () => void;
  readonly onBackHome: () => void;
}

export function BuilderPage({
  journey,
  revision,
  isDarkTheme,
  geocoder,
  routeProvider,
  photoProcessor,
  onMutate,
  onBackHome,
}: BuilderPageProps) {
  const [formError, setFormError] = useState<string | null>(null);
  const [isRouting, setIsRouting] = useState(false);

  const validation = useMemo(
    () => JourneyValidator.canExport(journey),
    [journey, revision],
  );

  // Automatically fetch real road-following routes (OSRM) whenever stops or vehicles change.
  const legSignature = useMemo(
    () =>
      journey.legs
        .map(
          (leg) =>
            `${leg.id}:${leg.vehicle}:${leg.routeSource}`,
        )
        .join('|'),
    [journey, revision],
  );

  useEffect(() => {
    const orderedStops = journey.getOrderedStops();
    const pendingLegs = journey.legs
      .map((leg, idx) => ({
        leg,
        from: orderedStops[idx],
        to: orderedStops[idx + 1],
      }))
      .filter(
        ({ leg, from, to }) =>
          Boolean(from && to) &&
          VEHICLE_CONFIG[leg.vehicle].supportsRoadRouting &&
          leg.routeSource !== 'api',
      );

    if (pendingLegs.length === 0) return;

    let cancelled = false;
    setIsRouting(true);

    Promise.all(
      pendingLegs.map(async ({ leg, from, to }) => {
        const result = await routeProvider.computeRoute(
          from.coordinate,
          to.coordinate,
          leg.vehicle,
        );
        if (!cancelled && result.source === 'api') {
          journey.updateLegRoute(
            leg.id,
            result.geometry,
            result.distanceKm,
            result.source,
          );
          return true;
        }
        return false;
      }),
    )
      .then((updates) => {
        if (!cancelled && updates.some(Boolean)) {
          onMutate();
        }
      })
      .finally(() => {
        if (!cancelled) setIsRouting(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legSignature]);

  const handleSetSource = (label: string, coordinate: GeoCoordinate) => {
    setFormError(null);
    try {
      journey.setSource(
        new Stop({ label, role: StopRole.SOURCE, coordinate }),
        journey.defaultVehicle,
      );
      onMutate();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to set source.');
    }
  };

  const handleAddDestination = (label: string, coordinate: GeoCoordinate) => {
    setFormError(null);
    try {
      journey.addDestination(
        new Stop({ label, role: StopRole.DESTINATION, coordinate }),
      );
      onMutate();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add destination.');
    }
  };

  const handleDefaultVehicleChange = (vehicle: VehicleType) => {
    journey.setDefaultVehicle(vehicle);
    journey.rebuildLegs();
    onMutate();
  };

  const handlePhotoChange = (stopId: string, photo: PhotoAsset | null) => {
    journey.updateStopPhoto(stopId, photo);
    onMutate();
  };

  const handleToggleReturn = (enabled: boolean) => {
    journey.setReturnToSource(enabled);
    onMutate();
  };

  const returnLeg = journey.legs.find((leg) => leg.isReturnLeg) ?? null;

  return (
    <main className="builder-layout">
      <section className="panel-stack" aria-label="Journey editor">
        <div className="panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <button type="button" className="btn btn-sm" onClick={onBackHome}>
              ← Back to Home
            </button>
            <span className="muted">Step 2 of 3</span>
          </div>

          <label className="field-label" htmlFor="journey-title">
            Journey Title
          </label>
          <input
            id="journey-title"
            className="input"
            value={journey.title}
            onChange={(e) => {
              journey.setTitle(e.target.value);
              onMutate();
            }}
            placeholder="e.g. Bengaluru to Sringeri Bike Trip"
          />
        </div>

        {/* 1. Source & Default Vehicle */}
        <div className="panel panel-stack">
          <h3 style={{ margin: 0 }}>1. Source &amp; Vehicle</h3>
          {!journey.source ? (
            <>
              <VehicleSelector
                label="Choose your default vehicle (used for every stop unless changed)"
                value={journey.defaultVehicle}
                onChange={handleDefaultVehicleChange}
              />
              <PlaceSearchInput
                geocoder={geocoder}
                placeholder="Search starting location (e.g. Bengaluru)"
                onSelect={handleSetSource}
              />
            </>
          ) : (
            <StopCard
              stop={journey.source}
              badgeText="Source"
              isSource
              vehicle={journey.defaultVehicle}
              photoProcessor={photoProcessor}
              onPhotoChange={(photo) => handlePhotoChange(journey.source!.id, photo)}
              onVehicleChange={handleDefaultVehicleChange}
            />
          )}
        </div>

        {/* 2. Destinations */}
        {journey.source && (
          <div className="panel panel-stack">
            <h3 style={{ margin: 0 }}>2. Destinations</h3>

            {journey.destinations.map((dest, idx) => {
              const leg = journey.legs[idx];
              return (
                <StopCard
                  key={dest.id}
                  stop={dest}
                  badgeText={`Stop ${idx + 1}`}
                  vehicle={leg?.vehicle ?? journey.defaultVehicle}
                  isVehicleOverridden={leg?.isVehicleOverridden ?? false}
                  defaultVehicle={journey.defaultVehicle}
                  photoProcessor={photoProcessor}
                  onPhotoChange={(photo) => handlePhotoChange(dest.id, photo)}
                  onVehicleChange={
                    leg
                      ? (v) => {
                          journey.setLegVehicle(leg.id, v);
                          journey.rebuildLegs();
                          onMutate();
                        }
                      : undefined
                  }
                  onResetVehicle={
                    leg
                      ? () => {
                          journey.resetLegVehicleToDefault(leg.id);
                          journey.rebuildLegs();
                          onMutate();
                        }
                      : undefined
                  }
                  onMoveUp={
                    idx > 0
                      ? () => {
                          journey.reorderDestinations(idx, idx - 1);
                          onMutate();
                        }
                      : undefined
                  }
                  onMoveDown={
                    idx < journey.destinations.length - 1
                      ? () => {
                          journey.reorderDestinations(idx, idx + 1);
                          onMutate();
                        }
                      : undefined
                  }
                  onRemove={() => {
                    journey.removeDestination(dest.id);
                    onMutate();
                  }}
                />
              );
            })}

            <PlaceSearchInput
              geocoder={geocoder}
              placeholder="Add next destination (e.g. Sringeri, Mysuru, Goa)"
              onSelect={handleAddDestination}
            />
          </div>
        )}

        {/* 3. Optional Return to Source */}
        {journey.source && journey.destinations.length > 0 && (
          <div className="panel panel-stack">
            <div className="toggle-row">
              <div>
                <strong>Return to Source ({journey.source.label})</strong>
                <div className="muted">
                  Adds a closing road/flight leg back using {VEHICLE_CONFIG[journey.defaultVehicle].label} by default.
                </div>
              </div>
              <input
                type="checkbox"
                checked={journey.returnToSource}
                onChange={(e) => handleToggleReturn(e.target.checked)}
                aria-label="Return to source"
                style={{ width: 20, height: 20, cursor: 'pointer' }}
              />
            </div>

            {journey.returnToSource && returnLeg && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="field-label">
                    {returnLeg.isVehicleOverridden
                      ? 'Return vehicle (custom override)'
                      : `Return vehicle (default: ${VEHICLE_CONFIG[journey.defaultVehicle].label})`}
                  </span>
                  {returnLeg.isVehicleOverridden && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        journey.resetLegVehicleToDefault(returnLeg.id);
                        journey.rebuildLegs();
                        onMutate();
                      }}
                    >
                      Reset
                    </button>
                  )}
                </div>
                <VehicleSelector
                  value={returnLeg.vehicle}
                  onChange={(vehicle) => {
                    journey.setLegVehicle(returnLeg.id, vehicle);
                    journey.rebuildLegs();
                    onMutate();
                  }}
                />
              </div>
            )}
          </div>
        )}

        {formError && <div className="alert alert-error">{formError}</div>}

        {validation.warnings.map((w, idx) => (
          <div key={`${w.code}-${idx}`} className="alert alert-warning">
            ⚠️ {w.message}
          </div>
        ))}

        {!validation.valid &&
          validation.errors.map((err, idx) => (
            <div key={`${err.code}-${idx}`} className="alert alert-error">
              {err.message}
            </div>
          ))}
      </section>

      <MapLibrePreviewPanel
        journey={journey}
        revision={revision}
        isDarkTheme={isDarkTheme}
        isRouting={isRouting}
      />
    </main>
  );
}
