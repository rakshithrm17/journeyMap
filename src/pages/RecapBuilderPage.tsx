import { useEffect, useMemo, useState } from 'react';
import { MONTHS, RECAP_COLORS, type MonthName } from '../config/recapPalette';
import { VEHICLE_CONFIG } from '../config/vehicleConfig';
import {
  type GeoCoordinate,
  type IGeocoder,
  type IPhotoProcessor,
  type IRouteProvider,
  type PhotoAsset,
  Stop,
  StopRole,
  VehicleType,
  YearRecap,
} from '../core';
import { PlaceSearchInput } from '../components/builder/PlaceSearchInput';
import { StopCard } from '../components/builder/StopCard';
import { VehicleSelector } from '../components/common/VehicleSelector';
import { RecapPreviewPanel } from '../components/recap/RecapPreviewPanel';

interface RecapBuilderPageProps {
  readonly recap: YearRecap;
  readonly revision: number;
  readonly isDarkTheme: boolean;
  readonly geocoder: IGeocoder;
  readonly routeProvider: IRouteProvider;
  readonly photoProcessor: IPhotoProcessor;
  readonly onMutate: () => void;
  readonly onBackHome: () => void;
}

export function RecapBuilderPage({
  recap,
  revision,
  isDarkTheme,
  geocoder,
  routeProvider,
  photoProcessor,
  onMutate,
  onBackHome,
}: RecapBuilderPageProps) {
  const [selectedTripId, setSelectedTripId] = useState<string>(() => {
    if (recap.trips.length === 0) {
      const created = recap.addTrip({ title: 'Trip 1' });
      onMutate();
      return created.id;
    }
    return recap.trips[0].id;
  });
  const [isRouting, setIsRouting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeTrip = useMemo(
    () => recap.trips.find((t) => t.id === selectedTripId) ?? recap.trips[0] ?? null,
    [recap, selectedTripId, revision],
  );

  // Automatically fetch real OSRM road routes for every trip leg
  const legSignature = useMemo(
    () =>
      recap.trips
        .flatMap((t) =>
          t.journey.legs.map((l) => `${t.id}:${l.id}:${l.vehicle}:${l.routeSource}`),
        )
        .join('|'),
    [recap, revision],
  );

  useEffect(() => {
    const pending: Array<{
      tripId: string;
      legId: string;
      from: GeoCoordinate;
      to: GeoCoordinate;
      vehicle: VehicleType;
    }> = [];

    for (const trip of recap.trips) {
      const stops = trip.journey.getOrderedStops();
      trip.journey.legs.forEach((leg, idx) => {
        const from = stops[idx];
        const to = stops[idx + 1];
        if (
          from &&
          to &&
          VEHICLE_CONFIG[leg.vehicle].supportsRoadRouting &&
          leg.routeSource !== 'api'
        ) {
          pending.push({
            tripId: trip.id,
            legId: leg.id,
            from: from.coordinate,
            to: to.coordinate,
            vehicle: leg.vehicle,
          });
        }
      });
    }

    if (pending.length === 0) return;
    let cancelled = false;
    setIsRouting(true);

    Promise.all(
      pending.map(async (item) => {
        const res = await routeProvider.computeRoute(item.from, item.to, item.vehicle);
        if (!cancelled && res.source === 'api') {
          const trip = recap.trips.find((t) => t.id === item.tripId);
          trip?.journey.updateLegRoute(item.legId, res.geometry, res.distanceKm, res.source);
          return true;
        }
        return false;
      }),
    )
      .then((updates) => {
        if (!cancelled && updates.some(Boolean)) onMutate();
      })
      .finally(() => {
        if (!cancelled) setIsRouting(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legSignature]);

  const handleAddTrip = () => {
    const next = recap.addTrip({ title: `Trip ${recap.trips.length + 1}` });
    setSelectedTripId(next.id);
    onMutate();
  };

  const handleRemoveTrip = (tripId: string) => {
    recap.removeTrip(tripId);
    if (selectedTripId === tripId) {
      setSelectedTripId(recap.trips[0]?.id ?? '');
    }
    onMutate();
  };

  const activeJourney = activeTrip?.journey ?? null;

  return (
    <main className="builder-layout">
      <section className="panel-stack" aria-label="Year recap editor">
        <div className="panel panel-stack">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" className="btn btn-sm" onClick={onBackHome}>
              ← Back to Home
            </button>
            <span className="stop-badge">Recap Reel</span>
          </div>

          <div>
            <label className="field-label" htmlFor="recap-title">
              Recap Title
            </label>
            <input
              id="recap-title"
              className="input"
              value={recap.title}
              placeholder="e.g. 2026 Travel Recap"
              onChange={(e) => {
                recap.setTitle(e.target.value);
                onMutate();
              }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span className="field-label" style={{ margin: 0 }}>
                Your Trips ({recap.trips.length})
              </span>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleAddTrip}>
                + Add Trip
              </button>
            </div>

            <div className="recap-trip-list">
              {recap.trips.map((trip, idx) => (
                <button
                  key={trip.id}
                  type="button"
                  className={`recap-trip-chip${activeTrip?.id === trip.id ? ' active' : ''}`}
                  onClick={() => setSelectedTripId(trip.id)}
                >
                  <span className="recap-color-dot" style={{ background: trip.color }} />
                  <span>
                    {idx + 1}. {trip.month ? `${trip.month.slice(0, 3)} • ` : ''}
                    {trip.journey.displayTitle}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {activeTrip && activeJourney && (
          <>
            <div className="panel panel-stack">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0 }}>Edit Trip</h3>
                {recap.trips.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleRemoveTrip(activeTrip.id)}
                  >
                    Delete Trip
                  </button>
                )}
              </div>

              <div className="recap-meta-grid">
                <div>
                  <label className="field-label" htmlFor="trip-name">
                    Trip Name
                  </label>
                  <input
                    id="trip-name"
                    className="input"
                    value={activeJourney.title}
                    placeholder="e.g. Goa Bike Trip"
                    onChange={(e) => {
                      activeJourney.setTitle(e.target.value);
                      onMutate();
                    }}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="trip-month">
                    Month (optional)
                  </label>
                  <select
                    id="trip-month"
                    className="input"
                    value={activeTrip.month}
                    onChange={(e) => {
                      activeTrip.month = e.target.value as MonthName | '';
                      onMutate();
                    }}
                  >
                    <option value="">No month</option>
                    {MONTHS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="field-label">Trip Route Color</span>
                <div className="color-swatch-row">
                  {RECAP_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`color-swatch${activeTrip.color === hex ? ' active' : ''}`}
                      style={{ background: hex }}
                      aria-label={`Select color ${hex}`}
                      onClick={() => {
                        activeTrip.color = hex;
                        onMutate();
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="panel panel-stack">
              <h3 style={{ margin: 0 }}>Source &amp; Destinations</h3>
              {!activeJourney.source ? (
                <>
                  <VehicleSelector
                    label="Default vehicle for this trip"
                    value={activeJourney.defaultVehicle}
                    onChange={(v) => {
                      activeJourney.setDefaultVehicle(v);
                      onMutate();
                    }}
                  />
                  <PlaceSearchInput
                    geocoder={geocoder}
                    placeholder="Search source city (e.g. Bengaluru)"
                    onSelect={(label, coord) => {
                      setError(null);
                      try {
                        activeJourney.setSource(
                          new Stop({ label, role: StopRole.SOURCE, coordinate: coord }),
                          activeJourney.defaultVehicle,
                        );
                        onMutate();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Unable to set source.');
                      }
                    }}
                  />
                </>
              ) : (
                <>
                  <StopCard
                    stop={activeJourney.source}
                    badgeText="Source"
                    isSource
                    vehicle={activeJourney.defaultVehicle}
                    photoProcessor={photoProcessor}
                    onPhotoChange={(photo: PhotoAsset | null) => {
                      activeJourney.updateStopPhoto(activeJourney.source!.id, photo);
                      onMutate();
                    }}
                    onVehicleChange={(v) => {
                      activeJourney.setDefaultVehicle(v);
                      activeJourney.rebuildLegs();
                      onMutate();
                    }}
                  />

                  {activeJourney.destinations.map((dest, idx) => {
                    const leg = activeJourney.legs[idx];
                    return (
                      <StopCard
                        key={dest.id}
                        stop={dest}
                        badgeText={`Stop ${idx + 1}`}
                        vehicle={leg?.vehicle ?? activeJourney.defaultVehicle}
                        isVehicleOverridden={leg?.isVehicleOverridden ?? false}
                        defaultVehicle={activeJourney.defaultVehicle}
                        photoProcessor={photoProcessor}
                        onPhotoChange={(photo) => {
                          activeJourney.updateStopPhoto(dest.id, photo);
                          onMutate();
                        }}
                        onVehicleChange={
                          leg
                            ? (v) => {
                                activeJourney.setLegVehicle(leg.id, v);
                                activeJourney.rebuildLegs();
                                onMutate();
                              }
                            : undefined
                        }
                        onResetVehicle={
                          leg
                            ? () => {
                                activeJourney.resetLegVehicleToDefault(leg.id);
                                activeJourney.rebuildLegs();
                                onMutate();
                              }
                            : undefined
                        }
                        onRemove={() => {
                          activeJourney.removeDestination(dest.id);
                          onMutate();
                        }}
                      />
                    );
                  })}

                  <PlaceSearchInput
                    geocoder={geocoder}
                    placeholder="Add destination (e.g. Goa, Coorg, Kochi)"
                    onSelect={(label, coord) => {
                      setError(null);
                      try {
                        activeJourney.addDestination(
                          new Stop({ label, role: StopRole.DESTINATION, coordinate: coord }),
                        );
                        onMutate();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Unable to add stop.');
                      }
                    }}
                  />

                  {activeJourney.destinations.length > 0 && (
                    <div className="toggle-row">
                      <div>
                        <strong>Return to {activeJourney.source.label}</strong>
                        <div className="muted">Defaults to {VEHICLE_CONFIG[activeJourney.defaultVehicle].label}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={activeJourney.returnToSource}
                        onChange={(e) => {
                          activeJourney.setReturnToSource(e.target.checked);
                          onMutate();
                        }}
                        style={{ width: 20, height: 20, cursor: 'pointer' }}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {error && <div className="alert alert-error">{error}</div>}
      </section>

      <RecapPreviewPanel
        recap={recap}
        revision={revision}
        isDarkTheme={isDarkTheme}
        isRouting={isRouting}
      />
    </main>
  );
}
