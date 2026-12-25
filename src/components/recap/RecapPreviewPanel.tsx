import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  MAP_STYLE_PRESETS,
  getMapStylePreset,
  type MapStylePresetId,
} from '../../config/mapStyles';
import { AspectRatio, type YearRecap } from '../../core';
import {
  CameraSmoother,
  RecapAnimationController,
  RecapCanvasCompositor,
  RecapVideoExporter,
} from '../../services';
import { triggerBlobDownload } from '../../utils/fileUtils';
import { lerp } from '../../utils/mathUtils';

interface RecapPreviewPanelProps {
  readonly recap: YearRecap;
  readonly revision: number;
  readonly isDarkTheme: boolean;
  readonly isRouting: boolean;
}

export function RecapPreviewPanel({
  recap,
  revision,
  isDarkTheme,
  isRouting,
}: RecapPreviewPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const compositorRef = useRef(new RecapCanvasCompositor());
  const exporterRef = useRef(new RecapVideoExporter());
  const abortRef = useRef<AbortController | null>(null);
  const photosRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const progressRef = useRef(0);
  const playingRef = useRef(true);
  const smootherRef = useRef(new CameraSmoother(3.0));
  const outroStartRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);

  const [styleId, setStyleId] = useState<MapStylePresetId>(isDarkTheme ? 'dark' : 'liberty');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(AspectRatio.PORTRAIT_9_16);
  const [globeMode, setGlobeMode] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [uiProgress, setUiProgress] = useState(0);
  const [mapReady, setMapReady] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const controller = useMemo(() => new RecapAnimationController(recap), [recap, revision]);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  // Preload photos whenever trips change
  useEffect(() => {
    compositorRef.current.preloadPhotos(recap).then((loaded) => {
      photosRef.current = loaded;
    });
  }, [recap, revision]);

  const computeOverview = (map: MapLibreMap) => {
    const allPts = recap.playableTrips.flatMap((t) =>
      t.journey.legs.flatMap((l) => l.geometry),
    );
    if (allPts.length === 0) return null;
    const bounds = new maplibregl.LngLatBounds();
    allPts.forEach((p) => bounds.extend(p.toLngLatTuple()));
    const cam = map.cameraForBounds(bounds, {
      padding: { top: 105, bottom: 110, left: 60, right: 60 },
      maxZoom: 11,
    });
    if (!cam?.center) return null;
    const c = maplibregl.LngLat.convert(cam.center);
    return { lat: c.lat, lng: c.lng, zoom: cam.zoom ?? 6 };
  };

  useEffect(() => {
    if (!hostRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: hostRef.current,
      style: getMapStylePreset(styleId).style,
      center: [76.9, 13.5],
      zoom: 5,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.on('load', () => setMapReady(true));
    mapRef.current = map;

    return () => {
      abortRef.current?.abort();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.setStyle(getMapStylePreset(styleId).style);
  }, [styleId, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.setProjection({ type: globeMode ? 'globe' : 'mercator' });
  }, [globeMode, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => map.resize(), 80);
    return () => clearTimeout(t);
  }, [aspectRatio]);

  // Smooth live preview loop (draws crisp routes + Polaroids on transparent overlay canvas)
  useEffect(() => {
    const map = mapRef.current;
    const overlay = overlayRef.current;
    if (!map || !overlay || !mapReady) return;

    let rafId = 0;
    let lastTime = performance.now();
    let lastUi = 0;
    const cycleMs = controller.getTotalDurationSeconds() * 1000;

    const tick = (now: number) => {
      const dtMs = Math.min(80, now - lastTime);
      const dtSec = dtMs / 1000;
      lastTime = now;

      const glCanvas = map.getCanvas();
      if (overlay.width !== glCanvas.width || overlay.height !== glCanvas.height) {
        overlay.width = glCanvas.width;
        overlay.height = glCanvas.height;
      }

      const ctx = overlay.getContext('2d');
      const dpr = overlay.width / Math.max(1, glCanvas.clientWidth || overlay.width);

      if (controller.tripCount > 0 && playingRef.current && !isExporting) {
        let next = progressRef.current + dtMs / cycleMs;
        if (next >= 1) {
          next = 0;
          outroStartRef.current = null;
          smootherRef.current.reset(recap.playableTrips[0]?.journey.legs[0]?.geometry[0] ?? null);
        }
        progressRef.current = next;
      }

      const frame = controller.sampleAt(progressRef.current);
      if (frame && playingRef.current && !isExporting) {
        if (frame.phase === 'trip') {
          outroStartRef.current = null;
          const center = smootherRef.current.update(frame.tripFrame.coordinate, dtSec);
          map.jumpTo({
            center: [center.lng, center.lat],
            zoom: lerp(map.getZoom(), frame.tripFrame.targetZoom, Math.min(1, dtSec * 2.2)),
          });
        } else {
          const overview = computeOverview(map);
          if (overview) {
            if (!outroStartRef.current) {
              const c = map.getCenter();
              outroStartRef.current = { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
            }
            const blended = CameraSmoother.blendCoordinates(
              outroStartRef.current,
              overview,
              frame.outroZoom01,
            );
            map.jumpTo({
              center: [blended.lng, blended.lat],
              zoom: lerp(outroStartRef.current.zoom, overview.zoom, frame.outroZoom01),
            });
          }
        }
      }

      if (ctx) {
        ctx.clearRect(0, 0, overlay.width, overlay.height);
        if (controller.tripCount > 0) {
          compositorRef.current.renderFrame({
            ctx,
            width: overlay.width,
            height: overlay.height,
            dpr,
            map,
            recap,
            frame,
            photoMap: photosRef.current,
            isPoster: false,
            skipBaseMapDraw: true,
          });
        }
      }

      if (now - lastUi > 90) {
        lastUi = now;
        setUiProgress(progressRef.current);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, controller, recap, isExporting]);

  const handleExportPng = async () => {
    const map = mapRef.current;
    if (!map || controller.tripCount === 0) return;
    const overview = computeOverview(map);
    if (overview) {
      map.jumpTo({ center: [overview.lng, overview.lat], zoom: overview.zoom });
    }
    setExportStatus('Rendering Recap PNG...');
    await new Promise((r) => setTimeout(r, 250));
    try {
      const blob = await compositorRef.current.exportPng({ map, recap });
      const slug = recap.displayTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'recap';
      triggerBlobDownload(blob, `${slug}.png`);
      setExportStatus('Recap image downloaded!');
      setTimeout(() => setExportStatus(null), 2500);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Recap PNG failed.');
    }
  };

  const handleExportVideo = async () => {
    const map = mapRef.current;
    if (!map || controller.tripCount === 0 || isExporting) return;
    const wasPlaying = playingRef.current;
    setPlaying(false);
    setIsExporting(true);
    setExportProgress(0);
    setExportStatus('Preparing Recap MP4...');

    const abort = new AbortController();
    abortRef.current = abort;
    try {
      const res = await exporterRef.current.export({
        map,
        recap,
        overviewCamera: computeOverview(map),
        fps: 30,
        signal: abort.signal,
        onProgress: (p, label) => {
          setExportProgress(p);
          setExportStatus(label);
        },
      });
      const slug = recap.displayTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'recap';
      triggerBlobDownload(res.blob, `${slug}.${res.extension}`);
      setExportStatus(
        res.encoderUsed === 'webcodecs-mp4'
          ? 'Recap MP4 downloaded (no watermark)!'
          : 'Recap WebM downloaded!',
      );
      setTimeout(() => {
        setExportStatus(null);
        setExportProgress(null);
      }, 3500);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Recap export failed.');
      setExportProgress(null);
    } finally {
      abortRef.current = null;
      setIsExporting(false);
      if (wasPlaying) setPlaying(true);
    }
  };

  const aspectClass =
    aspectRatio === AspectRatio.PORTRAIT_9_16
      ? 'frame-portrait'
      : aspectRatio === AspectRatio.SQUARE_1_1
        ? 'frame-square'
        : 'frame-landscape';

  return (
    <section className="panel preview-panel">
      <div className="preview-top-bar">
        <div>
          <h3 style={{ margin: 0 }}>Year Recap Reel Studio</h3>
          <span className="muted">
            {isRouting
              ? 'Fetching real road paths...'
              : controller.tripCount > 0
                ? `${controller.tripCount} playable trips • Distinct colors + full-map finale`
                : 'Add Source & at least 1 Destination to a trip to preview'}
          </span>
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className="btn btn-sm"
            disabled={controller.tripCount === 0 || isExporting}
            onClick={handleExportPng}
          >
            Download PNG
          </button>
          {isExporting ? (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => abortRef.current?.abort()}
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={controller.tripCount === 0}
              onClick={handleExportVideo}
            >
              Download Video (MP4)
            </button>
          )}
        </div>
      </div>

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
          {(
            [
              [AspectRatio.PORTRAIT_9_16, '9:16'],
              [AspectRatio.SQUARE_1_1, '1:1'],
              [AspectRatio.LANDSCAPE_16_9, '16:9'],
            ] as const
          ).map(([ratio, label]) => (
            <button
              key={ratio}
              type="button"
              className={`chip-btn${aspectRatio === ratio ? ' active' : ''}`}
              onClick={() => setAspectRatio(ratio)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="map-stage-outer">
        <div className={`map-frame ${aspectClass}`}>
          <div ref={hostRef} className="map-canvas-host" />
          <canvas ref={overlayRef} className="recap-overlay-canvas" />
          {!mapReady && <div className="map-loading-overlay">Loading real map...</div>}
        </div>
      </div>

      {controller.tripCount > 0 && (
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
              progressRef.current = 0;
              outroStartRef.current = null;
              smootherRef.current.reset(recap.playableTrips[0]?.journey.legs[0]?.geometry[0] ?? null);
              setUiProgress(0);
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
            value={uiProgress}
            onChange={(e) => {
              setPlaying(false);
              progressRef.current = Number.parseFloat(e.target.value);
              setUiProgress(progressRef.current);
            }}
            aria-label="Recap timeline scrubber"
          />
          <span className="muted" style={{ minWidth: 42, textAlign: 'right' }}>
            {Math.round(uiProgress * 100)}%
          </span>
        </div>
      )}

      {exportStatus && (
        <div className="export-status-box" style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: exportProgress !== null ? 6 : 0 }}>
            <strong>{exportStatus}</strong>
            {exportProgress !== null && <span>{Math.round(exportProgress * 100)}%</span>}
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
          Trips: <strong>{recap.trips.length}</strong>
        </span>
        <span className="stat-chip">
          Total Places: <strong>{recap.totalStops}</strong>
        </span>
        <span className="stat-chip">
          Total Distance: <strong>{Math.round(recap.totalDistanceKm).toLocaleString()} km</strong>
        </span>
      </div>
    </section>
  );
}
