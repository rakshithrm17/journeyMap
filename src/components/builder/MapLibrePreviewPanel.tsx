import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl';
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
  MapVideoExporter,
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

const TERRAIN_SOURCE = 'terrarium-dem';
const LEG_PREFIX = 'journey-leg-';

function legSourceId(idx: number): string {
  return `${LEG_PREFIX}src-${idx}`;
}
function legBgLayerId(idx: number): string {
  return `${LEG_PREFIX}bg-${idx}`;
}
function legCasingLayerId(idx: number): string {
  return `${LEG_PREFIX}casing-${idx}`;
}
function legActiveLayerId(idx: number): string {
  return `${LEG_PREFIX}active-${idx}`;
}

/**
 * Pure GPU line-gradient expression (zero CPU GeoJSON re-uploads per frame -> silky 60 fps!).
 */
function buildProgressGradient(color: string, progress01: number): unknown[] | string {
  if (progress01 <= 0.002) {
    return ['interpolate', ['linear'], ['line-progress'], 0, 'rgba(0,0,0,0)', 1, 'rgba(0,0,0,0)'];
  }
  if (progress01 >= 0.998) {
    return ['interpolate', ['linear'], ['line-progress'], 0, color, 1, color];
  }
  const edge = Math.min(0.999, progress01 + 0.001);
  return [
    'interpolate',
    ['linear'],
    ['line-progress'],
    0,
    color,
    progress01,
    color,
    edge,
    'rgba(0,0,0,0)',
    1,
    'rgba(0,0,0,0)',
  ];
}

export function MapLibrePreviewPanel({
  journey,
  revision,
  isDarkTheme,
  isRouting,
}: MapLibrePreviewPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const stopMarkersRef = useRef<Array<{ id: string; marker: maplibregl.Marker; el: HTMLDivElement }>>([]);
  const vehicleMarkerRef = useRef<maplibregl.Marker | null>(null);
  const vehicleEmojiRef = useRef<HTMLSpanElement | null>(null);
  const vehicleRingRef = useRef<HTMLDivElement | null>(null);
  const compositorRef = useRef(new MapCanvasCompositor());
  const videoExporterRef = useRef(new MapVideoExporter());
  const exportAbortRef = useRef<AbortController | null>(null);
  const mountedLegCountRef = useRef(0);
  const lastLegProgressRef = useRef<number[]>([]);
  const lastHighlightedStopRef = useRef<string | null>(null);

  // Direct refs for silky 60 fps GPU rendering without React re-render overhead
  const progressRef = useRef(0);
  const playingRef = useRef(true);
  const followRef = useRef(true);
  const smootherRef = useRef(new CameraSmoother(3.2));
  const outroStartRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  const overviewCameraRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);

  const [styleId, setStyleId] = useState<MapStylePresetId>(
    isDarkTheme ? 'dark' : 'liberty',
  );
  const [globeMode, setGlobeMode] = useState(false);
  const [terrain3d, setTerrain3d] = useState(false);
  const [followCamera, setFollowCamera] = useState(true);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(journey.aspectRatio);
  const [uiProgress, setUiProgress] = useState(0);
  const [phaseLabel, setPhaseLabel] = useState<'travel' | 'dwell' | 'outro' | 'hold'>('travel');
  const [playing, setPlaying] = useState(true);
  const [mapReady, setMapReady] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [isExportingVideo, setIsExportingVideo] = useState(false);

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
      return { lat: allPoints[0].lat, lng: allPoints[0].lng, zoom: 10.5 };
    }

    const bounds = new maplibregl.LngLatBounds();
    allPoints.forEach((pt) => bounds.extend(pt.toLngLatTuple()));
    const cam = map.cameraForBounds(bounds, {
      padding: { top: 120, bottom: 96, left: 86, right: 86 },
      maxZoom: 11.2,
    });
    if (!cam || !cam.center) return null;

    const c = maplibregl.LngLat.convert(cam.center);
    return { lat: c.lat, lng: c.lng, zoom: cam.zoom ?? 7 };
  };

  const clearLegLayers = (map: MapLibreMap) => {
    for (let i = 0; i < mountedLegCountRef.current; i += 1) {
      if (map.getLayer(legActiveLayerId(i))) map.removeLayer(legActiveLayerId(i));
      if (map.getLayer(legCasingLayerId(i))) map.removeLayer(legCasingLayerId(i));
      if (map.getLayer(legBgLayerId(i))) map.removeLayer(legBgLayerId(i));
      if (map.getSource(legSourceId(i))) map.removeSource(legSourceId(i));
    }
    mountedLegCountRef.current = 0;
    lastLegProgressRef.current = [];
  };

  const syncProjectionAndTerrain = (map: MapLibreMap) => {
    if (!map.getStyle()) return;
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
      map.setTerrain({ source: TERRAIN_SOURCE, exaggeration: 1.4 });
      map.setPitch(44);
    } else {
      map.setTerrain(null);
      map.setPitch(0);
    }
  };

  /**
   * Uploads each leg ONCE to MapLibre with `lineMetrics: true`.
   * During playback, zero GeoJSON is re-sent — only GPU line-gradient uniforms update!
   */
  const mountStaticLegLayers = (map: MapLibreMap) => {
    if (!map.getStyle()) return;
    clearLegLayers(map);

    journey.legs.forEach((leg, idx) => {
      const color = VEHICLE_CONFIG[leg.vehicle].routeColor;
      const initialProgress = isVideo ? 0 : 1;

      map.addSource(legSourceId(idx), {
        type: 'geojson',
        lineMetrics: true,
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: leg.geometry.map((pt) => pt.toLngLatTuple()),
          },
        },
      });

      map.addLayer({
        id: legBgLayerId(idx),
        type: 'line',
        source: legSourceId(idx),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#64748b',
          'line-width': 3.5,
          'line-opacity': 0.3,
          'line-dasharray': [2, 2],
        },
      });

      map.addLayer({
        id: legCasingLayerId(idx),
        type: 'line',
        source: legSourceId(idx),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-width': 8.5,
          'line-gradient': buildProgressGradient('#ffffff', initialProgress) as never,
        },
      });

      map.addLayer({
        id: legActiveLayerId(idx),
        type: 'line',
        source: legSourceId(idx),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-width': 5,
          'line-gradient': buildProgressGradient(color, initialProgress) as never,
        },
      });
    });

    mountedLegCountRef.current = journey.legs.length;
    lastLegProgressRef.current = journey.legs.map(() => (isVideo ? 0 : 1));

    // Render crisp square Polaroid photo markers
    stopMarkersRef.current.forEach((item) => item.marker.remove());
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

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat(stop.coordinate.toLngLatTuple())
        .addTo(map);
      return { id: stop.id, marker, el };
    });
  };

  const applyFrameToMap = (
    map: MapLibreMap,
    p01: number,
    dtSeconds: number,
    updateCamera: boolean,
  ) => {
    const frame = controller.sampleAt(p01);
    if (!frame) {
      vehicleMarkerRef.current?.remove();
      vehicleMarkerRef.current = null;
      return;
    }

    // Update GPU-only line-gradient ONLY for legs whose progress actually changed
    for (let i = 0; i < mountedLegCountRef.current; i += 1) {
      let desired = 0;
      if (i < frame.activeLegIndex) desired = 1;
      else if (i === frame.activeLegIndex) desired = frame.localLegProgress01;

      if (Math.abs((lastLegProgressRef.current[i] ?? -1) - desired) > 0.0008) {
        lastLegProgressRef.current[i] = desired;
        const color = VEHICLE_CONFIG[journey.legs[i].vehicle].routeColor;
        if (map.getLayer(legCasingLayerId(i))) {
          map.setPaintProperty(
            legCasingLayerId(i),
            'line-gradient',
            buildProgressGradient('#ffffff', desired),
          );
        }
        if (map.getLayer(legActiveLayerId(i))) {
          map.setPaintProperty(
            legActiveLayerId(i),
            'line-gradient',
            buildProgressGradient(color, desired),
          );
        }
      }
    }

    // Highlight active destination Polaroid card during arrival dwell
    if (lastHighlightedStopRef.current !== frame.highlightedStopId) {
      lastHighlightedStopRef.current = frame.highlightedStopId;
      for (const item of stopMarkersRef.current) {
        item.el.classList.toggle('is-active', item.id === frame.highlightedStopId);
      }
    }

    // Move vehicle marker along exact road coordinate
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

    if (frame.phase === 'travel' || frame.phase === 'dwell') {
      outroStartRef.current = null;
      const smoothCenter = smootherRef.current.update(frame.coordinate, dtSeconds);
      const nextZoom = lerp(
        map.getZoom(),
        frame.targetZoom,
        Math.min(1, dtSeconds * 2.2),
      );
      map.jumpTo({
        center: [smoothCenter.lng, smoothCenter.lat],
        zoom: nextZoom,
      });
    } else if (overview) {
      // Smooth outro zoom-out revealing the full completed journey!
      if (!outroStartRef.current) {
        const cur = map.getCenter();
        outroStartRef.current = { lat: cur.lat, lng: cur.lng, zoom: map.getZoom() };
      }
      const start = outroStartRef.current;
      const blended = CameraSmoother.blendCoordinates(start, overview, frame.outroZoom01);
      map.jumpTo({
        center: [blended.lng, blended.lat],
        zoom: lerp(start.zoom, overview.zoom, frame.outroZoom01),
      });
    }
  };

  // Initialize MapLibre once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const preset = getMapStylePreset(styleId);
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: preset.style,
      center: [76.9, 13.0],
      zoom: 6.5,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

    map.on('load', () => {
      syncProjectionAndTerrain(map);
      setMapReady(true);
    });

    mapRef.current = map;

    // Also keep video export cleanly aborted on unmount
    return () => {
      exportAbortRef.current?.abort();
      stopMarkersRef.current.forEach((item) => item.marker.remove());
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
      mountedLegCountRef.current = 0; // Style reset drops old sources/layers
      syncProjectionAndTerrain(map);
      mountStaticLegLayers(map);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleId]);

  // Globe / 3D Hills toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncProjectionAndTerrain(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globeMode, terrain3d]);

  // Resize map on aspect ratio change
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

  // Upload static leg sources whenever stops or routes update
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    mountStaticLegLayers(map);

    const overview = computeOverviewCamera(map);
    overviewCameraRef.current = overview;
    outroStartRef.current = null;

    if (isVideo && journey.legs.length > 0) {
      const startPt = journey.legs[0].geometry[0];
      smootherRef.current.reset(startPt);
      if (followRef.current) {
        map.jumpTo({
          center: [startPt.lng, startPt.lat],
          zoom: controller.getLegZoom(0),
        });
      }
    } else if (overview) {
      smootherRef.current.reset(null);
      map.flyTo({ center: [overview.lng, overview.lat], zoom: overview.zoom, duration: 700 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, revision, isVideo]);

  // Ultra-smooth 60 fps animation loop using GPU line-gradient updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !isVideo || controller.legCount === 0) return;

    let rafId = 0;
    let lastTime = performance.now();
    let lastUiSync = 0;
    // Balanced cinematic speed: ~5.5 s per leg + smooth outro zoom-out
    const cycleMs = Math.max(8500, controller.legCount * 6500);

    const tick = (now: number) => {
      const dtMs = Math.min(80, now - lastTime);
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

      if (now - lastUiSync > 80) {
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
    const startPt = journey.legs[0]?.geometry[0] ?? null;
    smootherRef.current.reset(startPt);
    const map = mapRef.current;
    if (map && startPt) {
      map.jumpTo({
        center: [startPt.lng, startPt.lat],
        zoom: controller.getLegZoom(0),
      });
    }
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
        map.jumpTo({
          center: [sampled.coordinate.lng, sampled.coordinate.lat],
          zoom: sampled.targetZoom,
        });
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

  const handleExportVideo = async () => {
    const map = mapRef.current;
    if (!map || controller.legCount === 0 || isExportingVideo) return;

    const wasPlaying = playingRef.current;
    setPlaying(false);
    setIsExportingVideo(true);
    setExportProgress(0);
    setExportStatus('Preparing MP4 video export...');

    const abortController = new AbortController();
    exportAbortRef.current = abortController;
    const overview = computeOverviewCamera(map);

    const setWebglRouteVisible = (visible: boolean) => {
      const visibility = visible ? 'visible' : 'none';
      for (let i = 0; i < mountedLegCountRef.current; i += 1) {
        if (map.getLayer(legBgLayerId(i))) map.setLayoutProperty(legBgLayerId(i), 'visibility', visibility);
        if (map.getLayer(legCasingLayerId(i))) map.setLayoutProperty(legCasingLayerId(i), 'visibility', visibility);
        if (map.getLayer(legActiveLayerId(i))) map.setLayoutProperty(legActiveLayerId(i), 'visibility', visibility);
      }
    };

    try {
      setWebglRouteVisible(false);
      const result = await videoExporterRef.current.export({
        map,
        journey,
        fps: 30,
        overviewCamera: overview,
        signal: abortController.signal,
        applyRouteProgress: (_frameIndex, _p01) => {
          // Route lines are drawn crisply & deterministically by MapCanvasCompositor
          // directly on the 2D export canvas, so no flaky WebGL gradient sync is needed!
        },
        onProgress: (p, label) => {
          setExportProgress(p);
          setExportStatus(label);
        },
      });

      const safeName = journey.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'journey';
      triggerBlobDownload(result.blob, `${safeName}.${result.extension}`);
      setExportStatus(
        result.encoderUsed === 'webcodecs-mp4'
          ? 'Video downloaded (HD MP4, no watermark)!'
          : 'Video downloaded (WebM fallback)!',
      );
      setTimeout(() => {
        setExportStatus(null);
        setExportProgress(null);
      }, 3500);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Video export failed.');
      setExportProgress(null);
    } finally {
      setWebglRouteVisible(true);
      exportAbortRef.current = null;
      setIsExportingVideo(false);
      if (wasPlaying) setPlaying(true);
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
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
                  : phaseLabel === 'dwell'
                    ? 'Arrived at destination'
                    : 'GPU 60fps road path • Zoomed per leg'
                : journey.legs.length > 0
                  ? 'Smooth great-circle route active'
                  : 'Select Source & Destinations to plot your trip'}
          </span>
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className="btn btn-sm"
            disabled={uniqueStops.length === 0 || isExportingVideo}
            onClick={handleExportPng}
          >
            Download PNG
          </button>
          {isVideo && (
            isExportingVideo ? (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleCancelExport}
              >
                Cancel Export
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={controller.legCount === 0}
                onClick={handleExportVideo}
              >
                Download Video (MP4)
              </button>
            )
          )}
        </div>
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
              {followCamera ? 'Leg Follow' : 'Free Cam'}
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
        <div className="export-status-box" style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: exportProgress !== null ? 6 : 0 }}>
            <strong>{exportStatus}</strong>
            {exportProgress !== null && (
              <span>{Math.round(exportProgress * 100)}%</span>
            )}
          </div>
          {exportProgress !== null && (
            <div className="export-progress-track">
              <div
                className="export-progress-fill"
                style={{ width: `${Math.round(exportProgress * 100)}%` }}
              />
            </div>
          )}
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
