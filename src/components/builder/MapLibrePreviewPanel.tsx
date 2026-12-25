import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  MAP_STYLE_PRESETS,
  getMapStylePreset,
  type MapStylePresetId,
} from '../../config/mapStyles';
import { EXTERNAL_ENDPOINTS } from '../../config/appConfig';
import { AspectRatio, type Journey, OutputMode } from '../../core';
import { VEHICLE_CONFIG } from '../../config/vehicleConfig';
import { MapCanvasCompositor, RouteAnimationController } from '../../services';
import { triggerBlobDownload } from '../../utils/fileUtils';

interface MapLibrePreviewPanelProps {
  readonly journey: Journey;
  readonly revision: number;
  readonly isDarkTheme: boolean;
  readonly isRouting: boolean;
}

const ROUTE_BG_SOURCE = 'journey-route-bg';
const ROUTE_ACTIVE_SOURCE = 'journey-route-active';
const TERRAIN_SOURCE = 'terrarium-dem';

export function MapLibrePreviewPanel({
  journey,
  revision,
  isDarkTheme,
  isRouting,
}: MapLibrePreviewPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const stopMarkersRef = useRef<maplibregl.Marker[]>([]);
  const vehicleMarkerRef = useRef<maplibregl.Marker | null>(null);
  const vehicleEmojiRef = useRef<HTMLSpanElement | null>(null);
  const vehicleRingRef = useRef<HTMLDivElement | null>(null);
  const compositorRef = useRef(new MapCanvasCompositor());

  const [styleId, setStyleId] = useState<MapStylePresetId>(
    isDarkTheme ? 'dark' : 'liberty',
  );
  const [globeMode, setGlobeMode] = useState(false);
  const [terrain3d, setTerrain3d] = useState(false);
  const [followCamera, setFollowCamera] = useState(true);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(journey.aspectRatio);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [mapReady, setMapReady] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const isVideo = journey.outputMode === OutputMode.VIDEO;

  const controller = useMemo(
    () => new RouteAnimationController(journey),
    [journey, revision],
  );
  const orderedStops = useMemo(
    () => journey.getOrderedStops(),
    [journey, revision],
  );
  const uniqueStops = useMemo(
    () =>
      orderedStops.filter(
        (stop, idx, arr) => arr.findIndex((s) => s.id === stop.id) === idx,
      ),
    [orderedStops],
  );

  // Sync map style helper (re-adds route layers + projection + terrain after style load)
  const syncOverlayLayers = (map: MapLibreMap) => {
    const style = map.getStyle();
    if (!style) return;

    if (!map.getSource(ROUTE_BG_SOURCE)) {
      map.addSource(ROUTE_BG_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!map.getSource(ROUTE_ACTIVE_SOURCE)) {
      map.addSource(ROUTE_ACTIVE_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    if (!map.getLayer('journey-route-bg-line')) {
      map.addLayer({
        id: 'journey-route-bg-line',
        type: 'line',
        source: ROUTE_BG_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#64748b',
          'line-width': 3.5,
          'line-opacity': 0.45,
          'line-dasharray': [2, 2],
        },
      });
    }

    if (!map.getLayer('journey-route-active-casing')) {
      map.addLayer({
        id: 'journey-route-active-casing',
        type: 'line',
        source: ROUTE_ACTIVE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': 8,
          'line-opacity': 0.92,
        },
      });
    }

    if (!map.getLayer('journey-route-active-line')) {
      map.addLayer({
        id: 'journey-route-active-line',
        type: 'line',
        source: ROUTE_ACTIVE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 4.8,
          'line-opacity': 0.98,
        },
      });
    }

    if (globeMode) {
      map.setProjection({ type: 'globe' });
    } else {
      map.setProjection({ type: 'mercator' });
    }

    if (terrain3d) {
      if (!map.getSource(TERRAIN_SOURCE)) {
        map.addSource(TERRAIN_SOURCE, {
          type: 'raster-dem',
          tiles: [EXTERNAL_ENDPOINTS.terrainDemTerrarium],
          tileSize: 256,
          maxzoom: 15,
          encoding: 'terrarium',
        });
      }
      map.setTerrain({ source: TERRAIN_SOURCE, exaggeration: 1.5 });
      map.setPitch(48);
    } else {
      map.setTerrain(null);
    }
  };

  // Initialize MapLibre instance once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const preset = getMapStylePreset(styleId);
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: preset.style,
      center: [76.9, 13.0],
      zoom: 5.5,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

    map.on('load', () => {
      syncOverlayLayers(map);
      setMapReady(true);
    });

    mapRef.current = map;

    return () => {
      stopMarkersRef.current.forEach((m) => m.remove());
      stopMarkersRef.current = [];
      vehicleMarkerRef.current?.remove();
      vehicleMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Respond to style changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const preset = getMapStylePreset(styleId);
    map.setStyle(preset.style);
    map.once('style.load', () => {
      syncOverlayLayers(map);
      updateRouteGeometry();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleId]);

  // Respond to globe / 3D terrain toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncOverlayLayers(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globeMode, terrain3d]);

  // Resize map whenever aspect ratio changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = setTimeout(() => map.resize(), 60);
    return () => clearTimeout(timer);
  }, [aspectRatio]);

  // Build full background route GeoJSON & fit camera bounds
  const updateRouteGeometry = () => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const bgSource = map.getSource(ROUTE_BG_SOURCE) as GeoJSONSource | undefined;
    if (bgSource) {
      bgSource.setData({
        type: 'FeatureCollection',
        features: journey.legs.map((leg) => ({
          type: 'Feature',
          properties: { color: VEHICLE_CONFIG[leg.vehicle].routeColor },
          geometry: {
            type: 'LineString',
            coordinates: leg.geometry.map((pt) => pt.toLngLatTuple()),
          },
        })),
      });
    }

    // In Image mode, immediately draw full colored route.
    if (!isVideo) {
      const activeSource = map.getSource(ROUTE_ACTIVE_SOURCE) as GeoJSONSource | undefined;
      activeSource?.setData({
        type: 'FeatureCollection',
        features: journey.legs.map((leg) => ({
          type: 'Feature',
          properties: { color: VEHICLE_CONFIG[leg.vehicle].routeColor },
          geometry: {
            type: 'LineString',
            coordinates: leg.geometry.map((pt) => pt.toLngLatTuple()),
          },
        })),
      });
    }

    // Render pinned photo markers for each unique stop
    stopMarkersRef.current.forEach((marker) => marker.remove());
    stopMarkersRef.current = uniqueStops.map((stop, idx) => {
      const el = document.createElement('div');
      el.className = `map-stop-marker${idx === 0 ? ' is-source' : ''}`;

      if (stop.photo) {
        const imgWrap = document.createElement('div');
        imgWrap.className = 'map-photo-pin';
        const img = document.createElement('img');
        img.src = stop.photo.thumbnailDataUrl;
        img.alt = stop.label;
        imgWrap.appendChild(img);
        el.appendChild(imgWrap);
      } else {
        const dot = document.createElement('div');
        dot.className = 'map-dot-pin';
        el.appendChild(dot);
      }

      const label = document.createElement('div');
      label.className = 'map-stop-label';
      label.textContent = stop.label;
      el.appendChild(label);

      return new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat(stop.coordinate.toLngLatTuple())
        .addTo(map);
    });
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    updateRouteGeometry();

    // Fit overview bounds when stops change
    const allPoints =
      journey.legs.length > 0
        ? journey.legs.flatMap((l) => l.geometry)
        : uniqueStops.map((s) => s.coordinate);

    if (allPoints.length === 1) {
      map.flyTo({ center: allPoints[0].toLngLatTuple(), zoom: 10, duration: 800 });
    } else if (allPoints.length > 1) {
      const bounds = new maplibregl.LngLatBounds();
      allPoints.forEach((pt) => bounds.extend(pt.toLngLatTuple()));
      map.fitBounds(bounds, { padding: 72, maxZoom: 12, duration: 750 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, revision, isVideo]);

  // Smooth animation loop (uniform arc-length motion along exact winding roads)
  useEffect(() => {
    if (!isVideo || !playing || controller.legCount === 0) return;

    let rafId = 0;
    let lastTime = performance.now();
    const cycleMs = Math.max(6000, controller.legCount * 5500);

    const tick = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;
      setProgress((prev) => (prev + dt / cycleMs) % 1);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isVideo, playing, controller.legCount]);

  // Apply animation frame state to MapLibre line + vehicle marker + optional camera follow
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !isVideo) return;

    const frame = controller.sampleAt(progress);
    const activeSource = map.getSource(ROUTE_ACTIVE_SOURCE) as GeoJSONSource | undefined;

    if (!frame) {
      vehicleMarkerRef.current?.remove();
      vehicleMarkerRef.current = null;
      activeSource?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const features = [
      ...frame.completedLegIndices.map((idx) => {
        const leg = journey.legs[idx];
        return {
          type: 'Feature' as const,
          properties: { color: VEHICLE_CONFIG[leg.vehicle].routeColor },
          geometry: {
            type: 'LineString' as const,
            coordinates: leg.geometry.map((pt) => pt.toLngLatTuple()),
          },
        };
      }),
      {
        type: 'Feature' as const,
        properties: { color: frame.activeColor },
        geometry: {
          type: 'LineString' as const,
          coordinates: frame.activeTrail.map((pt) => [pt.lng, pt.lat]),
        },
      },
    ];

    activeSource?.setData({ type: 'FeatureCollection', features });

    if (!vehicleMarkerRef.current) {
      const wrapper = document.createElement('div');
      wrapper.className = 'map-vehicle-marker';
      const ring = document.createElement('div');
      ring.className = 'map-vehicle-ring';
      const emoji = document.createElement('span');
      emoji.className = 'map-vehicle-emoji';
      wrapper.appendChild(ring);
      wrapper.appendChild(emoji);
      vehicleRingRef.current = ring;
      vehicleEmojiRef.current = emoji;

      vehicleMarkerRef.current = new maplibregl.Marker({ element: wrapper, anchor: 'center' })
        .setLngLat([frame.coordinate.lng, frame.coordinate.lat])
        .addTo(map);
    } else {
      vehicleMarkerRef.current.setLngLat([frame.coordinate.lng, frame.coordinate.lat]);
    }

    if (vehicleEmojiRef.current) {
      vehicleEmojiRef.current.textContent = frame.activeVehicleEmoji;
    }
    if (vehicleRingRef.current) {
      vehicleRingRef.current.style.borderColor = frame.activeColor;
    }

    if (followCamera && playing) {
      map.jumpTo({
        center: [frame.coordinate.lng, frame.coordinate.lat],
      });
    }
  }, [mapReady, isVideo, controller, progress, journey, followCamera, playing]);

  const handleFitOverview = () => {
    const map = mapRef.current;
    if (!map) return;
    setFollowCamera(false);
    const allPoints =
      journey.legs.length > 0
        ? journey.legs.flatMap((l) => l.geometry)
        : uniqueStops.map((s) => s.coordinate);
    if (allPoints.length === 0) return;
    if (allPoints.length === 1) {
      map.flyTo({ center: allPoints[0].toLngLatTuple(), zoom: 10 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    allPoints.forEach((pt) => bounds.extend(pt.toLngLatTuple()));
    map.fitBounds(bounds, { padding: 72, maxZoom: 12, duration: 700 });
  };

  const handleExportPng = async () => {
    const map = mapRef.current;
    if (!map) return;
    setExportStatus('Rendering high-res PNG...');
    try {
      const blob = await compositorRef.current.exportPng({ journey, map });
      const safeName = journey.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'journey';
      triggerBlobDownload(blob, `${safeName}.png`);
      setExportStatus('Image downloaded!');
      setTimeout(() => setExportStatus(null), 2500);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Image export failed.');
    }
  };

  const aspectClass =
    aspectRatio === AspectRatio.PORTRAIT_9_16
      ? 'frame-portrait'
      : aspectRatio === AspectRatio.SQUARE_1_1
        ? 'frame-square'
        : 'frame-landscape';

  const hasRoadRoute = journey.legs.some((leg) => leg.routeSource === 'api');

  return (
    <section className="panel preview-panel">
      {/* Header & Status */}
      <div className="preview-top-bar">
        <div>
          <h3 style={{ margin: 0 }}>
            {isVideo ? 'Real Map Video Studio' : 'Real Map Image Studio'}
          </h3>
          <span className="muted">
            {isRouting
              ? 'Fetching real road route...'
              : hasRoadRoute
                ? 'Real road path active (following highways & turns)'
                : journey.legs.length > 0
                  ? 'Smooth great-circle route active'
                  : 'Select Source & Destinations to plot your trip'}
          </span>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={uniqueStops.length === 0}
          onClick={handleExportPng}
        >
          Download PNG
        </button>
      </div>

      {/* Map Style & View Toolbar */}
      <div className="map-toolbar">
        <div className="toolbar-group">
          {MAP_STYLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`chip-btn${styleId === preset.id ? ' active' : ''}`}
              onClick={() => setStyleId(preset.id)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className={`chip-btn${globeMode ? ' active' : ''}`}
            onClick={() => setGlobeMode((g) => !g)}
          >
            {globeMode ? '3D Globe' : '2D Map'}
          </button>
          <button
            type="button"
            className={`chip-btn${terrain3d ? ' active' : ''}`}
            onClick={() => setTerrain3d((t) => !t)}
          >
            3D Hills
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={handleFitOverview}
          >
            Fit Route
          </button>
          {isVideo && (
            <button
              type="button"
              className={`chip-btn${followCamera ? ' active' : ''}`}
              onClick={() => setFollowCamera((f) => !f)}
            >
              {followCamera ? 'Following' : 'Free Cam'}
            </button>
          )}
        </div>
      </div>

      {/* Aspect Ratio Selector */}
      <div className="toolbar-group" style={{ marginBottom: 10 }}>
        <span className="muted" style={{ marginRight: 4 }}>Frame:</span>
        {(
          [
            [AspectRatio.LANDSCAPE_16_9, '16:9 Wide'],
            [AspectRatio.SQUARE_1_1, '1:1 Square'],
            [AspectRatio.PORTRAIT_9_16, '9:16 Reel'],
          ] as const
        ).map(([ratio, label]) => (
          <button
            key={ratio}
            type="button"
            className={`chip-btn${aspectRatio === ratio ? ' active' : ''}`}
            onClick={() => {
              setAspectRatio(ratio);
              journey.setAspectRatio(ratio);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Live MapLibre Viewport */}
      <div className="map-stage-outer">
        <div className={`map-frame ${aspectClass}`}>
          <div ref={containerRef} className="map-canvas-host" />
          {!mapReady && (
            <div className="map-loading-overlay">Loading real map tiles...</div>
          )}
        </div>
      </div>

      {/* Video Controls */}
      {isVideo && controller.legCount > 0 && (
        <div className="preview-controls">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setProgress(0);
              setPlaying(true);
            }}
          >
            Restart
          </button>
          <input
            type="range"
            className="scrubber"
            min={0}
            max={1}
            step={0.001}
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

      {exportStatus && (
        <div className="alert alert-warning" style={{ marginTop: 10 }}>
          {exportStatus}
        </div>
      )}

      <div className="stats-row">
        <span className="stat-chip">
          Stops: <strong>{uniqueStops.length}</strong>
        </span>
        <span className="stat-chip">
          Legs: <strong>{journey.legs.length}</strong>
        </span>
        <span className="stat-chip">
          Road Distance: <strong>{Math.round(journey.totalDistanceKm).toLocaleString()} km</strong>
        </span>
        <span className="stat-chip">
          Vehicle: <strong>{VEHICLE_CONFIG[journey.defaultVehicle].label}</strong>
        </span>
      </div>
    </section>
  );
}
