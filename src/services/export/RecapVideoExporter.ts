import type { Map as MapLibreMap } from 'maplibre-gl';
import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
} from 'mediabunny';
import { ExportError, type YearRecap } from '../../core';
import { lerp } from '../../utils/mathUtils';
import { CameraSmoother } from '../map/CameraSmoother';
import { RecapAnimationController } from '../map/RecapAnimationController';
import { ensureEvenDimension, type VideoExportResult } from './MapVideoExporter';
import { RecapCanvasCompositor } from './RecapCanvasCompositor';

export interface RecapVideoExportOptions {
  readonly map: MapLibreMap;
  readonly recap: YearRecap;
  readonly overviewCamera: { lat: number; lng: number; zoom: number } | null;
  readonly fps?: number;
  readonly onProgress?: (progress01: number, label: string) => void;
  readonly signal?: AbortSignal;
}

export class RecapVideoExporter {
  private readonly compositor = new RecapCanvasCompositor();

  public async export(options: RecapVideoExportOptions): Promise<VideoExportResult> {
    const controller = new RecapAnimationController(options.recap);
    if (controller.tripCount === 0) {
      throw new ExportError('Add at least 1 trip with a destination to export a Recap Reel.');
    }

    if (typeof globalThis.VideoEncoder === 'function') {
      try {
        return await this.exportMp4(options, controller);
      } catch (err) {
        if (options.signal?.aborted) throw err;
        return await this.exportWebmFallback(options, controller);
      }
    }
    return await this.exportWebmFallback(options, controller);
  }

  private async exportMp4(
    options: RecapVideoExportOptions,
    controller: RecapAnimationController,
  ): Promise<VideoExportResult> {
    const { map, recap, overviewCamera, fps = 30, onProgress, signal } = options;
    const totalFrames = Math.max(2, Math.round(controller.getTotalDurationSeconds() * fps));
    const frameDur = 1 / fps;

    const glCanvas = map.getCanvas();
    const width = ensureEvenDimension(glCanvas.width);
    const height = ensureEvenDimension(glCanvas.height);
    const dpr = width / Math.max(1, glCanvas.clientWidth || width);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ExportError('Could not create recap video canvas.');

    const photoMap = await this.compositor.preloadPhotos(recap);
    const smoother = new CameraSmoother(3.0);
    const startPt = recap.playableTrips[0].journey.legs[0].geometry[0];
    smoother.reset(startPt);
    let outroStart: { lat: number; lng: number; zoom: number } | null = null;

    const output = new Output({
      format: new Mp4OutputFormat(),
      target: new BufferTarget(),
    });
    const source = new CanvasSource(canvas, { codec: 'avc', quality: QUALITY_HIGH });
    output.addVideoTrack(source);
    await output.start();

    for (let i = 0; i < totalFrames; i += 1) {
      if (signal?.aborted) throw new ExportError('Recap export cancelled.');
      const p = i / (totalFrames - 1);
      const frame = controller.sampleAt(p);

      if (frame) {
        if (frame.phase === 'trip') {
          outroStart = null;
          const center = smoother.update(frame.tripFrame.coordinate, frameDur);
          const zoom =
            i === 0
              ? frame.tripFrame.targetZoom
              : lerp(map.getZoom(), frame.tripFrame.targetZoom, Math.min(1, frameDur * 2.2));
          map.jumpTo({ center: [center.lng, center.lat], zoom });
        } else if (overviewCamera) {
          if (!outroStart) {
            const c = map.getCenter();
            outroStart = { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
          }
          const blended = CameraSmoother.blendCoordinates(outroStart, overviewCamera, frame.outroZoom01);
          map.jumpTo({
            center: [blended.lng, blended.lat],
            zoom: lerp(outroStart.zoom, overviewCamera.zoom, frame.outroZoom01),
          });
        }
      }

      await this.waitSettled(map, i === 0 ? 1200 : frame?.phase === 'outro' ? 200 : 65);
      ctx.clearRect(0, 0, width, height);
      this.compositor.renderFrame({ ctx, width, height, dpr, map, recap, frame, photoMap });
      await source.add(i * frameDur, frameDur);
      onProgress?.((i + 1) / totalFrames, `Encoding Recap MP4 frame ${i + 1} / ${totalFrames}`);
    }

    await output.finalize();
    const target = output.target as BufferTarget;
    if (!target.buffer) throw new ExportError('Recap MP4 buffer was empty.');
    return {
      blob: new Blob([target.buffer], { type: 'video/mp4' }),
      extension: 'mp4',
      encoderUsed: 'webcodecs-mp4',
    };
  }

  private async exportWebmFallback(
    options: RecapVideoExportOptions,
    controller: RecapAnimationController,
  ): Promise<VideoExportResult> {
    if (typeof MediaRecorder === 'undefined') {
      throw new ExportError('Browser does not support video export.');
    }
    const { map, recap, overviewCamera, fps = 30, onProgress, signal } = options;
    const durationMs = controller.getTotalDurationSeconds() * 1000;

    const glCanvas = map.getCanvas();
    const width = ensureEvenDimension(glCanvas.width);
    const height = ensureEvenDimension(glCanvas.height);
    const dpr = width / Math.max(1, glCanvas.clientWidth || width);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ExportError('Could not create fallback canvas.');

    const photoMap = await this.compositor.preloadPhotos(recap);
    const smoother = new CameraSmoother(3.0);
    smoother.reset(recap.playableTrips[0].journey.legs[0].geometry[0]);
    let outroStart: { lat: number; lng: number; zoom: number } | null = null;

    const recorder = new MediaRecorder(canvas.captureStream(fps));
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    const done = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
      recorder.onerror = () => reject(new ExportError('WebM fallback failed.'));
    });

    recorder.start();
    const start = performance.now();
    let last = start;

    await new Promise<void>((resolve, reject) => {
      const tick = (now: number) => {
        if (signal?.aborted) {
          recorder.stop();
          reject(new ExportError('Recap export cancelled.'));
          return;
        }
        const dtSec = Math.min(0.1, (now - last) / 1000);
        last = now;
        const p = Math.min(1, (now - start) / durationMs);
        const frame = controller.sampleAt(p);

        if (frame) {
          if (frame.phase === 'trip') {
            outroStart = null;
            const center = smoother.update(frame.tripFrame.coordinate, dtSec);
            map.jumpTo({
              center: [center.lng, center.lat],
              zoom: lerp(map.getZoom(), frame.tripFrame.targetZoom, Math.min(1, dtSec * 2.2)),
            });
          } else if (overviewCamera) {
            if (!outroStart) {
              const c = map.getCenter();
              outroStart = { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
            }
            const blended = CameraSmoother.blendCoordinates(outroStart, overviewCamera, frame.outroZoom01);
            map.jumpTo({
              center: [blended.lng, blended.lat],
              zoom: lerp(outroStart.zoom, overviewCamera.zoom, frame.outroZoom01),
            });
          }
        }

        ctx.clearRect(0, 0, width, height);
        this.compositor.renderFrame({ ctx, width, height, dpr, map, recap, frame, photoMap });
        onProgress?.(p, `Recording Recap WebM ${Math.round(p * 100)}%`);
        if (p >= 1) {
          recorder.stop();
          resolve();
        } else {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    });

    return {
      blob: await done,
      extension: 'webm',
      encoderUsed: 'mediarecorder-fallback',
    };
  }

  private waitSettled(map: MapLibreMap, maxMs: number): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(tid);
        resolve();
      };
      const tid = setTimeout(finish, maxMs);
      map.once(maxMs >= 200 ? 'idle' : 'render', finish);
      map.triggerRepaint();
    });
  }
}
