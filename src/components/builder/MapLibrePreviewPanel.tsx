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
import {
  CameraSmoother,
  MapCanvasCompositor,
  RouteAnimationController,
} from '../../services';
import { triggerBlobDownload } from '../../utils/fileUtils';
import { lerp } from '../../utils/mathUtils';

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

  // Direct refs for silky 60 fps updates without React re-render jitter
  const progressRef = useRef(0);
  const playingRef = useRef(true);
  const followRef = useRef(true);
  const smootherRef = useRef(new CameraSmoother(2.4));
  const outroStartRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  const overviewCameraRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  const travelZoomRef = useRef(9.2);

  const [styleId, setStyleId] = useState<MapStylePresetId>(
    isDarkTheme ? 'dark' : 'liberty',
  );
  const [globeMode, setGlobeMode] = useState(false);
  const [terrain3d, setTerrain3d] = useState(false);
  const [followCamera, setFollowCamera] = useState(true);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(journey.aspectRatio);
  const [uiProgress, setUiProgress] = useState(0);
  const [phaseLabel, setPhaseLabel] = useState<'travel' | 'outro' | 'hold'>('travel');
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

  // Keep refs synchronized with latest toggle state
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    followRef.current = followCamera;
  }, [followCamera]);

  const computeOverviewCamera = (map: MapLibreMap) => {
    const allPoints =
      journey.legs.length > 0
        ? journey.legs.flatMap((l) => l.geometry)
        : uniqueStops.map((s) => s.coordinate);

    if (allPoints.length === 0) return null;
    if (allPoints.length === 1) {
      return {
        lat: allPoints[0].lat,
        lng: allPoints[0].lng,
        zoom: 10,
      };
    }

    const bounds = new maplibregl.LngLatBounds();
    allPoints.forEach((pt) => bounds.extend(pt.toLngLatTuple()));
    const cam = map.cameraForBounds(bounds, { padding: 86, maxZoom: 11.5 });
    if (!cam || !cam.center) return null;

    const c = maplibregl.LngLat.convert(cam.center);
    return {
      lat: c.lat,
      lng: c.lng,
      zoom: cam.zoom ?? 7,
    };
  };

  const syncOverlayLayers = (map: MapLibreMap) => {
    if (!map.getStyle()) return;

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
          'line-opacity': 0.38,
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
          'line-width': 8.5,
          'line-opacity': 0.94,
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
          'line-width': 5,
          'line-opacity': 0.98,
        },
      });
    }

    map.setProjection({ type: globeMode ? 'globe' : 'mercator' });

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
      map.setPitch(46);
    } else {
      map.setTerrain(null);
      map.setPitch(0);
    }
  };

  const applyFrameToMap = (
    map: MapLibreMap,
    p01: number,
    dtSeconds: number,
    updateCamera: boolean,
  ) => {
    const frame = controller.sampleAt(p01);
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

    if (!updateCamera || !followRef.current) return;

    const overview = overviewCameraRef.current ?? computeOverviewCamera(map);
    if (!overview) return;

    if (frame.phase === 'travel') {
      outroStartRef.current = null;
      const smoothCenter = smootherRef.current.update(frame.coordinate, dtSeconds);
      // Smoothly zoom slightly closer than full overview for a cinematic drone feel
      const targetTravelZoom = Math.min(10.2, Math.max(overview.zoom + 0.9, travelZoomRef.current));
      map.jumpTo({
        center: [smoothCenter.lng, smoothCenter.lat],
        zoom: lerp(map.getZoom(), targetTravelZoom, Math.min(1, dtSeconds * 2.5)),
      });
    } else {
      // Smooth cinematic outro zoom-out revealing the ENTIRE completed trip!
      if (!outroStartRef.current) {
        const cur = map.getCenter();
        outroStartRef.current = {
          lat: cur.lat,
          lng: cur.lng,
          zoom: map.getZoom(),
        };
      }
      const start = outroStartRef.current;
      const blended = CameraSmoother.blendCoordinates(
        start,
        overview,
        frame.outroZoom01,
      );
      const zoom = lerp(start.zoom, overview.zoom, frame.outroZoom01);
      map.jumpTo({
        center: [blended.lng, blended.lat],
        zoom,
      });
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
      zoom: 6,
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

  // Style switcher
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

  // Globe / 3D Hills toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncOverlayLayers(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globeMode, terrain3d]);

  // Resize map when aspect ratio changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = setTimeout(() => {
      map.resize();
      overviewCameraRef.current = computeOverviewCamera(map);
    }, 80);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspectRatio]);

  const updateRouteGeometry = () => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const bgSource = map.getSource(ROUTE_BG_SOURCE) as GeoJSONSource | undefined;
    bgSource?.setData({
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

    // Render crisp square Polaroid photo markers
    stopMarkersRef.current.forEach((marker) => marker.remove());
    stopMarkersRef.current = uniqueStops.map((stop, idx) => {
      const el = document.createElement('div');
      el.className = `map-stop-marker${idx === 0 ? ' is-source' : ''}`;

      if (stop.photo) {
        const card = document.createElement('div');
        card.className = 'map-polaroid-card';
        const img = document.createElement('img');
        img.src = stop.photo.thumbnailDataUrl;
        img.alt = stop.label;
        const caption = document.createElement('div');
        caption.className = 'map-polaroid-caption';
        caption.textContent = stop.label;
        card.appendChild(img);
        card.appendChild(caption);
        el.appendChild(card);
      } else {
        const dot = document.createElement('div');
        dot.className = 'map-dot-pin';
        const label = document.createElement('div');
        label.className = 'map-stop-label';
        label.textContent = stop.label;
        el.appendChild(dot);
        el.appendChild(label);
      }

      return new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat(stop.coordinate.toLngLatTuple())
        .addTo(map);
    });
  };

  // Refresh geometry, overview camera, and travel zoom when stops/routes change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    updateRouteGeometry();

    const overview = computeOverviewCamera(map);
    overviewCameraRef.current = overview;

    if (overview) {
      travelZoomRef.current = Math.min(10.5, overview.zoom + 0.9);
      const startPt = journey.legs[0]?.geometry[0];
      if (startPt && isVideo) {
        smootherRef.current.reset(startPt);
      } else {
        smootherRef.current.reset(null);
      }
      outroStartRef.current = null;

      if (!isVideo || !playingRef.current) {
        map.flyTo({
          center: [overview.lng, overview.lat],
          zoom: overview.zoom,
          duration: 700,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, revision, isVideo]);

  // Direct 60 fps requestAnimationFrame loop (NO React setState per frame -> zero stutter/shake!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !isVideo || controller.legCount === 0) return;

    let rafId = 0;
    let lastTime = performance.now();
    let lastUiSync = 0;
    // Comfortable cinematic pace including smooth outro zoom-out & hold
    const cycleMs = Math.max(9500, controller.legCount * 8000);

    const tick = (now: number) => {
      const dtMs = Math.min(100, now - lastTime);
      const dtSec = dtMs / 1000;
      lastTime = now;

      if (playingRef.current) {
        let next = progressRef.current + dtMs / cycleMs;
        if (next >= 1) {
          next = 0;
          outroStartRef.current = null;
          smootherRef.current.reset(journey.legs[0]?.geometry[0] ?? null);
        }
        progressRef.current = next;
      }

      applyFrameToMap(map, progressRef.current, dtSec, playingRef.current);

      // Throttle UI slider / phase badge updates to ~15 fps so React never interrupts WebGL!
      if (now - lastUiSync > 65) {
        lastUiSync = now;
        const sampled = controller.sampleAt(progressRef.current);
        setUiProgress(progressRef.current);
        if (sampled) setPhaseLabel(sampled.phase);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, isVideo, controller, journey]);

  const handleFitOverview = () => {
    const map = mapRef.current;
    if (!map) return;
    setFollowCamera(false);
    const overview = computeOverviewCamera(map);
    if (!overview) return;
    map.flyTo({ center: [overview.lng, overview.lat], zoom: overview.zoom, duration: 750 });
  };

  const handleRestart = () => {
    progressRef.current = 0;
    setUiProgress(0);
    setPhaseLabel('travel');
    outroStartRef.current = null;
    smootherRef.current.reset(journey.legs[0]?.geometry[0] ?? null);
    setPlaying(true);
    setFollowCamera(true);
  };

  const handleScrub = (nextVal: number) => {
    setPlaying(false);
    progressRef.current = nextVal;
    setUiProgress(nextVal);
    outroStartRef.current = null;
    const map = mapRef.current;
    if (map) {
      const sampled = controller.sampleAt(nextVal);
      if (sampled) {
        setPhaseLabel(sampled.phase);
        smootherRef.current.reset(sampled.coordinate);
      }
      applyFrameToMap(map, nextVal, 0.016, false);
    }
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
      <div className="preview-top-bar">
        <div>
          <h3 style={{ margin: 0 }}>
            {isVideo ? 'Real Map Video Studio' : 'Real Map Image Studio'}
          </h3>
          <span className="muted">
            {isRouting
              ? 'Fetching real road route...'
              : hasRoadRoute
                ? phaseLabel === 'outro' || phaseLabel === 'hold'
                  ? 'Full trip unzoomed overview'
                  : 'Real road path • Smooth damped camera'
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
          <button type="button" className="chip-btn" onClick={handleFitOverview}>
            Fit Route
          </button>
          {isVideo && (
            <button
              type="button"
              className={`chip-btn${followCamera ? ' active' : ''}`}
              onClick={() => setFollowCamera((f) => !f)}
            >
              {followCamera ? 'Smooth Cam' : 'Free Cam'}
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
          <button type="button" className="btn btn-sm" onClick={handleRestart}>
            Restart
          </button>
          <input
            type="range"
            className="scrubber"
            min={0}
            max={1}
            step={0.001}
            value={uiProgress}
            onChange={(e) => handleScrub(Number.parseFloat(e.target.value))}
            aria-label="Animation timeline scrubber"
          />
          <span className="muted" style={{ minWidth: 44, textAlign: 'right' }}>
            {Math.round(uiProgress * 100)}%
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
