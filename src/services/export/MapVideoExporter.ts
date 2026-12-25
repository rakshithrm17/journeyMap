import type { Map as MapLibreMap } from 'maplibre-gl';
import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
} from 'mediabunny';
import { ExportError, type Journey } from '../../core';
import { lerp } from '../../utils/mathUtils';
import { CameraSmoother } from '../map/CameraSmoother';
import { RouteAnimationController } from '../map/RouteAnimationController';
import { MapCanvasCompositor } from './MapCanvasCompositor';

export interface VideoExportOptions {
  readonly map: MapLibreMap;
  readonly journey: Journey;
  readonly fps?: number;
  readonly durationSeconds?: number;
  readonly overviewCamera: { lat: number; lng: number; zoom: number } | null;
  readonly applyRouteProgress: (frameIndex: number, progress01: number) => void;
  readonly onProgress?: (progress01: number, label: string) => void;
  readonly signal?: AbortSignal;
}

export interface VideoExportResult {
  readonly blob: Blob;
  readonly extension: 'mp4' | 'webm';
  readonly encoderUsed: 'webcodecs-mp4' | 'mediarecorder-fallback';
}

/** Ensures even pixel dimensions required by H.264 encoders. */
export function ensureEvenDimension(value: number): number {
  const rounded = Math.max(2, Math.floor(value));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

/** Computes a balanced cinematic export duration based on number of journey legs. */
export function computeExportDurationSeconds(legCount: number): number {
  return Math.max(8, Math.min(45, legCount * 5.5 + 2.5));
}

/**
 * Deterministic frame-by-frame video exporter.
 * Primary: WebCodecs + Mediabunny (smooth constant-FPS H.264 .mp4, zero watermarks).
 * Fallback: MediaRecorder (.webm/.mp4) when WebCodecs VideoEncoder is unavailable.
 */
export class MapVideoExporter {
  private readonly compositor = new MapCanvasCompositor();

  public async export(options: VideoExportOptions): Promise<VideoExportResult> {
    if (options.journey.legs.length === 0) {
      throw new ExportError('Add at least 1 destination before exporting a video.');
    }

    const canUseWebCodecs = typeof globalThis.VideoEncoder === 'function';
    if (canUseWebCodecs) {
      try {
        return await this.exportWithMediabunny(options);
      } catch (err) {
        if (options.signal?.aborted) throw err;
        // Fall back smoothly to MediaRecorder if H.264 hardware encoder is missing
        return await this.exportWithMediaRecorder(options);
      }
    }

    return await this.exportWithMediaRecorder(options);
  }

  private async exportWithMediabunny(
    options: VideoExportOptions,
  ): Promise<VideoExportResult> {
    const {
      map,
      journey,
      fps = 30,
      overviewCamera,
      applyRouteProgress,
      onProgress,
      signal,
    } = options;

    const controller = new RouteAnimationController(journey);
    const durationSec =
      options.durationSeconds ?? computeExportDurationSeconds(controller.legCount);
    const totalFrames = Math.max(2, Math.round(durationSec * fps));
    const frameDurationSec = 1 / fps;

    const glCanvas = map.getCanvas();
    const width = ensureEvenDimension(glCanvas.width);
    const height = ensureEvenDimension(glCanvas.height);
    const dpr = width / Math.max(1, glCanvas.clientWidth || width);

    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = width;
    compositeCanvas.height = height;
    const ctx = compositeCanvas.getContext('2d');
    if (!ctx) {
      throw new ExportError('Could not initialize video compositor canvas.');
    }

    const photoMap = await this.compositor.preloadStopImages(journey);
    const smoother = new CameraSmoother(3.2);
    smoother.reset(journey.legs[0].geometry[0]);
    let outroStart: { lat: number; lng: number; zoom: number } | null = null;

    const output = new Output({
      format: new Mp4OutputFormat(),
      target: new BufferTarget(),
    });

    const videoSource = new CanvasSource(compositeCanvas, {
      codec: 'avc',
      quality: QUALITY_HIGH,
    });
    output.addVideoTrack(videoSource);
    await output.start();

    for (let i = 0; i < totalFrames; i += 1) {
      if (signal?.aborted) {
        throw new ExportError('Video export cancelled.');
      }

      const progress01 = i / (totalFrames - 1);
      const frame = controller.sampleAt(progress01);

      applyRouteProgress(i, progress01);

      if (frame) {
        if (frame.phase === 'travel' || frame.phase === 'dwell') {
          outroStart = null;
          const smoothCenter = smoother.update(frame.coordinate, frameDurationSec);
          const nextZoom =
            i === 0
              ? frame.targetZoom
              : lerp(map.getZoom(), frame.targetZoom, Math.min(1, frameDurationSec * 2.2));
          map.jumpTo({
            center: [smoothCenter.lng, smoothCenter.lat],
            zoom: nextZoom,
          });
        } else if (overviewCamera) {
          if (!outroStart) {
            const cur = map.getCenter();
            outroStart = { lat: cur.lat, lng: cur.lng, zoom: map.getZoom() };
          }
          const blended = CameraSmoother.blendCoordinates(
            outroStart,
            overviewCamera,
            frame.outroZoom01,
          );
          map.jumpTo({
            center: [blended.lng, blended.lat],
            zoom: lerp(outroStart.zoom, overviewCamera.zoom, frame.outroZoom01),
          });
        }
      }

      // Settle map tiles thoroughly on the first frame & during zoom-out outro
      await this.waitForMapSettled(map, i === 0 ? 1200 : frame?.phase === 'outro' ? 220 : 75);

      ctx.clearRect(0, 0, width, height);
      this.compositor.renderFrame({
        ctx,
        width,
        height,
        dpr,
        map,
        journey,
        frame,
        photoMap,
      });

      await videoSource.add(i * frameDurationSec, frameDurationSec);

      onProgress?.(
        (i + 1) / totalFrames,
        `Encoding MP4 frame ${i + 1} / ${totalFrames}`,
      );
    }

    await output.finalize();
    const target = output.target as BufferTarget;
    if (!target.buffer) {
      throw new ExportError('MP4 encoder produced an empty buffer.');
    }

    return {
      blob: new Blob([target.buffer], { type: 'video/mp4' }),
      extension: 'mp4',
      encoderUsed: 'webcodecs-mp4',
    };
  }

  private async exportWithMediaRecorder(
    options: VideoExportOptions,
  ): Promise<VideoExportResult> {
    if (typeof MediaRecorder === 'undefined') {
      throw new ExportError(
        'Your browser does not support in-browser video export. Try Chrome, Edge, or Safari.',
      );
    }

    const {
      map,
      journey,
      fps = 30,
      overviewCamera,
      applyRouteProgress,
      onProgress,
      signal,
    } = options;

    const controller = new RouteAnimationController(journey);
    const durationSec =
      options.durationSeconds ?? computeExportDurationSeconds(controller.legCount);
    const durationMs = durationSec * 1000;

    const glCanvas = map.getCanvas();
    const width = ensureEvenDimension(glCanvas.width);
    const height = ensureEvenDimension(glCanvas.height);
    const dpr = width / Math.max(1, glCanvas.clientWidth || width);

    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = width;
    compositeCanvas.height = height;
    const ctx = compositeCanvas.getContext('2d');
    if (!ctx) {
      throw new ExportError('Could not initialize video fallback canvas.');
    }

    const photoMap = await this.compositor.preloadStopImages(journey);
    const smoother = new CameraSmoother(3.2);
    smoother.reset(journey.legs[0].geometry[0]);
    let outroStart: { lat: number; lng: number; zoom: number } | null = null;

    const mimeCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const supportedMime =
      mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

    const stream = compositeCanvas.captureStream(fps);
    const recorder = new MediaRecorder(
      stream,
      supportedMime ? { mimeType: supportedMime } : undefined,
    );

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const done = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
      recorder.onerror = () => reject(new ExportError('MediaRecorder failed during export.'));
    });

    recorder.start();
    const startTime = performance.now();
    let lastTime = startTime;
    let frameIdx = 0;

    await new Promise<void>((resolve, reject) => {
      const tick = (now: number) => {
        if (signal?.aborted) {
          recorder.stop();
          reject(new ExportError('Video export cancelled.'));
          return;
        }
        const elapsed = now - startTime;
        const dtSec = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        const progress01 = Math.min(1, elapsed / durationMs);
        const frame = controller.sampleAt(progress01);
        applyRouteProgress(frameIdx++, progress01);

        if (frame) {
          if (frame.phase === 'travel' || frame.phase === 'dwell') {
            outroStart = null;
            const smoothCenter = smoother.update(frame.coordinate, dtSec);
            map.jumpTo({
              center: [smoothCenter.lng, smoothCenter.lat],
              zoom: lerp(map.getZoom(), frame.targetZoom, Math.min(1, dtSec * 2.2)),
            });
          } else if (overviewCamera) {
            if (!outroStart) {
              const cur = map.getCenter();
              outroStart = { lat: cur.lat, lng: cur.lng, zoom: map.getZoom() };
            }
            const blended = CameraSmoother.blendCoordinates(
              outroStart,
              overviewCamera,
              frame.outroZoom01,
            );
            map.jumpTo({
              center: [blended.lng, blended.lat],
              zoom: lerp(outroStart.zoom, overviewCamera.zoom, frame.outroZoom01),
            });
          }
        }

        ctx.clearRect(0, 0, width, height);
        this.compositor.renderFrame({ ctx, width, height, dpr, map, journey, frame, photoMap });
        onProgress?.(progress01, `Recording WebM ${Math.round(progress01 * 100)}%`);

        if (progress01 >= 1) {
          recorder.stop();
          resolve();
        } else {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    });

    const blob = await done;
    return {
      blob,
      extension: 'webm',
      encoderUsed: 'mediarecorder-fallback',
    };
  }

  private waitForMapSettled(map: MapLibreMap, maxWaitMs: number): Promise<void> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        resolve();
      };
      const timeoutId = setTimeout(finish, maxWaitMs);
      if (maxWaitMs >= 200) {
        map.once('idle', finish);
      } else {
        map.once('render', finish);
      }
      map.triggerRepaint();
    });
  }
}
