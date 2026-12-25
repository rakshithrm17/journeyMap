import { useEffect, useMemo, useState } from 'react';
import { VEHICLE_CONFIG } from '../../config/vehicleConfig';
import { type Journey, OutputMode } from '../../core';
import { easeInOutCubic, lerp } from '../../utils/mathUtils';

interface RoutePreviewPanelProps {
  readonly journey: Journey;
  readonly revision: number;
}

interface ProjectedPoint {
  readonly x: number;
  readonly y: number;
}

const SVG_W = 640;
const SVG_H = 420;
const PAD = 64;

export function RoutePreviewPanel({ journey, revision }: RoutePreviewPanelProps) {
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);

  const orderedStops = useMemo(() => journey.getOrderedStops(), [journey, revision]);
  const legs = useMemo(() => journey.legs, [journey, revision]);
  const isVideo = journey.outputMode === OutputMode.VIDEO;

  useEffect(() => {
    if (!isVideo || !playing || legs.length === 0) return;

    let rafId = 0;
    let lastTime = performance.now();
    const cycleMs = Math.max(3500, legs.length * 2600);

    const tick = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;
      setProgress((prev) => (prev + dt / cycleMs) % 1);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isVideo, playing, legs.length]);

  const projection = useMemo(() => {
    const allCoords =
      legs.length > 0
        ? legs.flatMap((leg) => leg.geometry)
        : orderedStops.map((stop) => stop.coordinate);

    if (allCoords.length === 0) {
      return null;
    }

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;

    for (const c of allCoords) {
      minLat = Math.min(minLat, c.lat);
      maxLat = Math.max(maxLat, c.lat);
      minLng = Math.min(minLng, c.lng);
      maxLng = Math.max(maxLng, c.lng);
    }

    const latSpan = Math.max(0.05, maxLat - minLat);
    const lngSpan = Math.max(0.05, maxLng - minLng);

    const project = (lat: number, lng: number): ProjectedPoint => {
      if (allCoords.length === 1) {
        return { x: SVG_W / 2, y: SVG_H / 2 };
      }
      const x = PAD + ((lng - minLng) / lngSpan) * (SVG_W - PAD * 2);
      const y = SVG_H - PAD - ((lat - minLat) / latSpan) * (SVG_H - PAD * 2);
      return { x, y };
    };

    return { project };
  }, [legs, orderedStops]);

  const activeVehicleState = useMemo(() => {
    if (!projection || legs.length === 0) return null;

    const scaled = progress * legs.length;
    const legIndex = Math.min(legs.length - 1, Math.floor(scaled));
    const localT = easeInOutCubic(scaled - legIndex);
    const leg = legs[legIndex];
    const pts = leg.geometry;
    if (pts.length < 2) return null;

    const exactIdx = localT * (pts.length - 1);
    const i0 = Math.floor(exactIdx);
    const i1 = Math.min(pts.length - 1, i0 + 1);
    const segT = exactIdx - i0;

    const p0 = projection.project(pts[i0].lat, pts[i0].lng);
    const p1 = projection.project(pts[i1].lat, pts[i1].lng);

    return {
      x: lerp(p0.x, p1.x, segT),
      y: lerp(p0.y, p1.y, segT),
      emoji: VEHICLE_CONFIG[leg.vehicle].emoji,
      label: VEHICLE_CONFIG[leg.vehicle].label,
      color: VEHICLE_CONFIG[leg.vehicle].routeColor,
    };
  }, [projection, legs, progress]);

  return (
    <section className="panel preview-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div>
          <h3 style={{ margin: 0 }}>
            {isVideo ? 'Animated Video Preview' : 'Map Image Preview'}
          </h3>
          <span className="muted">
            Interactive schematic preview — live MapLibre 2D/3D Globe + MP4 export plugs in next.
          </span>
        </div>
        <span className="stop-badge">
          {isVideo ? 'Video Mode' : 'Image Mode'}
        </span>
      </div>

      <div className="preview-stage">
        {!projection ? (
          <div className="empty-stage">
            <div style={{ fontSize: '2.2rem', marginBottom: 8 }}>🗺️</div>
            <strong>Pick your Source location to begin</strong>
            <p className="muted">
              Add destinations with small pinned photos to see your smooth moving vehicle route.
            </p>
          </div>
        ) : (
          <svg className="preview-svg" viewBox={`0 0 ${SVG_W} ${SVG_H}`} role="img" aria-label="Journey route preview">
            <defs>
              <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
                <path
                  d="M 32 0 L 0 0 0 32"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.07"
                  strokeWidth="1"
                />
              </pattern>
            </defs>
            <rect width={SVG_W} height={SVG_H} fill="url(#grid)" />

            {/* Route Legs */}
            {legs.map((leg) => {
              const d = leg.geometry
                .map((c, idx) => {
                  const pt = projection.project(c.lat, c.lng);
                  return `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
                })
                .join(' ');
              const color = VEHICLE_CONFIG[leg.vehicle].routeColor;
              return (
                <path
                  key={leg.id}
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={leg.isReturnLeg ? '9 7' : undefined}
                  opacity="0.9"
                />
              );
            })}

            {/* Unique Stop Markers + Pinned Small Photos */}
            {orderedStops
              .filter((stop, idx, arr) => arr.findIndex((s) => s.id === stop.id) === idx)
              .map((stop, idx) => {
                const pt = projection.project(stop.coordinate.lat, stop.coordinate.lng);
                const isFirst = idx === 0;
                return (
                  <g key={stop.id} transform={`translate(${pt.x}, ${pt.y})`}>
                    <circle
                      r={stop.photo ? 22 : 10}
                      fill={isFirst ? '#16a34a' : '#2563eb'}
                      stroke="#ffffff"
                      strokeWidth="3"
                    />
                    {stop.photo && (
                      <>
                        <clipPath id={`clip-${stop.id}`}>
                          <circle r="19" />
                        </clipPath>
                        <image
                          href={stop.photo.thumbnailDataUrl}
                          x="-19"
                          y="-19"
                          width="38"
                          height="38"
                          preserveAspectRatio="xMidYMid slice"
                          clipPath={`url(#clip-${stop.id})`}
                        />
                      </>
                    )}
                    <text
                      y={stop.photo ? 36 : 26}
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight="700"
                      fill="currentColor"
                    >
                      {stop.label}
                    </text>
                  </g>
                );
              })}

            {/* Smooth Moving Vehicle */}
            {isVideo && activeVehicleState && (
              <g transform={`translate(${activeVehicleState.x}, ${activeVehicleState.y})`}>
                <circle r="18" fill={activeVehicleState.color} opacity="0.22" />
                <circle r="14" fill="#ffffff" stroke={activeVehicleState.color} strokeWidth="2.5" />
                <text textAnchor="middle" dominantBaseline="central" fontSize="15">
                  {activeVehicleState.emoji}
                </text>
              </g>
            )}
          </svg>
        )}
      </div>

      {isVideo && legs.length > 0 && (
        <div className="preview-controls">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <input
            type="range"
            className="scrubber"
            min={0}
            max={1}
            step={0.002}
            value={progress}
            onChange={(e) => {
              setPlaying(false);
              setProgress(Number.parseFloat(e.target.value));
            }}
            aria-label="Animation timeline scrubber"
          />
          <span className="muted" style={{ minWidth: 44, textAlign: 'right' }}>
            {Math.round(progress * 100)}%
          </span>
        </div>
      )}

      <div className="stats-row">
        <span className="stat-chip">
          Stops: <strong>{journey.source ? 1 + journey.destinations.length : 0}</strong>
        </span>
        <span className="stat-chip">
          Legs: <strong>{legs.length}</strong>
        </span>
        <span className="stat-chip">
          Distance: <strong>{Math.round(journey.totalDistanceKm).toLocaleString()} km</strong>
        </span>
        <span className="stat-chip">
          Default Vehicle: <strong>{VEHICLE_CONFIG[journey.defaultVehicle].label}</strong>
        </span>
      </div>
    </section>
  );
}
