import type { Map as MapLibreMap } from 'maplibre-gl';
import { ExportError, type RecapTrip, type YearRecap } from '../../core';
import { layoutFloatingCards, type CardLayoutRequest } from '../../utils/labelLayout';
import type { RecapFrameState } from '../map/RecapAnimationController';

export interface RecapRenderOptions {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly map: MapLibreMap;
  readonly recap: YearRecap;
  readonly frame: RecapFrameState | null;
  readonly photoMap: ReadonlyMap<string, HTMLImageElement>;
  readonly isPoster?: boolean;
  readonly skipBaseMapDraw?: boolean;
}

/**
 * Draws multi-trip Year Recap frames with distinct colors per trip,
 * non-overlapping Polaroid photos, Month + Trip title pill, and grand-finale color legend.
 */
export class RecapCanvasCompositor {
  public async preloadPhotos(recap: YearRecap): Promise<Map<string, HTMLImageElement>> {
    const map = new Map<string, HTMLImageElement>();
    const jobs: Promise<void>[] = [];

    for (const trip of recap.playableTrips) {
      for (const stop of trip.journey.getOrderedStops()) {
        if (!stop.photo || map.has(stop.id)) continue;
        jobs.push(
          this.loadImage(stop.photo.thumbnailDataUrl).then((img) => {
            if (img) map.set(stop.id, img);
          }),
        );
      }
    }
    await Promise.all(jobs);
    return map;
  }

  public renderFrame(options: RecapRenderOptions): void {
    const {
      ctx,
      width,
      height,
      dpr,
      map,
      recap,
      frame,
      photoMap,
      isPoster = false,
      skipBaseMapDraw = false,
    } = options;
    const glCanvas = map.getCanvas();

    if (!skipBaseMapDraw) {
      try {
        ctx.drawImage(glCanvas, 0, 0, width, height);
      } catch {
        throw new ExportError('Map tiles could not be captured for recap frame.');
      }
    }

    const trips = recap.playableTrips;
    const showAllFull = isPoster || !frame || frame.phase === 'outro' || frame.phase === 'hold';

    // 1. Draw each trip route in its own distinct color
    for (let tIdx = 0; tIdx < trips.length; tIdx += 1) {
      const trip = trips[tIdx];
      let alpha = 1;
      let legIndexLimit = trip.journey.legs.length;
      let lastLegProgress = 1;

      if (!showAllFull && frame) {
        if (tIdx < frame.activeTripIndex) {
          alpha = 0.65; // Earlier trips remain visible on the map!
        } else if (tIdx === frame.activeTripIndex) {
          alpha = 1;
          legIndexLimit = frame.tripFrame.activeLegIndex + 1;
          lastLegProgress = frame.tripFrame.localLegProgress01;
        } else {
          continue; // Future trips haven't started yet
        }
      }

      this.drawTripRoute(ctx, map, dpr, trip, alpha, legIndexLimit, lastLegProgress);
    }

    // 2. Collect visible stop pins (only started trips during animation, all on finale/poster)
    const pinItems: Array<{
      id: string;
      label: string;
      color: string;
      x: number;
      y: number;
      photo: HTMLImageElement | null;
      highlighted: boolean;
    }> = [];
    const seenIds = new Set<string>();

    for (let tIdx = 0; tIdx < trips.length; tIdx += 1) {
      if (!showAllFull && frame && tIdx > frame.activeTripIndex) continue;
      const trip = trips[tIdx];
      for (const stop of trip.journey.getOrderedStops()) {
        if (seenIds.has(stop.id)) continue;
        seenIds.add(stop.id);
        const pt = map.project(stop.coordinate.toLngLatTuple());
        pinItems.push({
          id: stop.id,
          label: stop.label,
          color: trip.color,
          x: pt.x * dpr,
          y: pt.y * dpr,
          photo: photoMap.get(stop.id) ?? null,
          highlighted: frame?.tripFrame.highlightedStopId === stop.id,
        });
      }
    }

    // Anchor dots
    for (const pin of pinItems) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 7 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 4.8 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = pin.color;
      ctx.fill();
      ctx.restore();
    }

    // Smart non-overlapping Polaroid cards / label pills
    const imgSize = 58 * dpr;
    const pad = 4.5 * dpr;
    const labelH = 18 * dpr;
    const cardW = imgSize + pad * 2;
    const cardH = imgSize + pad * 2 + labelH;
    const legendReserved = showAllFull ? Math.min(130, 32 + trips.length * 22) * dpr : 24 * dpr;

    const reqs: CardLayoutRequest[] = pinItems.map((pin) => {
      if (pin.photo) {
        return {
          id: pin.id,
          anchorX: pin.x,
          anchorY: pin.y,
          width: cardW,
          height: cardH,
          offsetDistance: 10 * dpr,
        };
      }
      ctx.font = `700 ${Math.round(11 * dpr)}px Inter, sans-serif`;
      return {
        id: pin.id,
        anchorX: pin.x,
        anchorY: pin.y,
        width: ctx.measureText(pin.label).width + 14 * dpr,
        height: 20 * dpr,
        offsetDistance: 9 * dpr,
      };
    });

    const placed = layoutFloatingCards(
      reqs,
      {
        width,
        height,
        safeTop: 84 * dpr,
        safeBottom: legendReserved,
        safeX: 12 * dpr,
      },
      8 * dpr,
    );

    for (let i = 0; i < pinItems.length; i += 1) {
      const pin = pinItems[i];
      const box = placed[i];
      if (
        box.anchorX < -120 * dpr ||
        box.anchorX > width + 120 * dpr ||
        box.anchorY < -120 * dpr ||
        box.anchorY > height + 120 * dpr
      ) {
        continue;
      }

      ctx.save();
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      if (pin.highlighted) {
        ctx.translate(cx, cy);
        ctx.scale(1.09, 1.09);
        ctx.translate(-cx, -cy);
      }

      if (pin.photo) {
        if (Math.hypot(cx - box.anchorX, cy - box.anchorY) > box.h * 0.65) {
          ctx.beginPath();
          ctx.moveTo(box.anchorX, box.anchorY);
          ctx.lineTo(cx, cy);
          ctx.strokeStyle = pin.color;
          ctx.lineWidth = 1.8 * dpr;
          ctx.setLineDash([4 * dpr, 3 * dpr]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.shadowColor = 'rgba(15, 23, 42, 0.32)';
        ctx.shadowBlur = 12 * dpr;
        ctx.fillStyle = '#ffffff';
        this.roundRect(ctx, box.x, box.y, box.w, box.h, 8 * dpr);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = 2.2 * dpr;
        ctx.strokeStyle = pin.color;
        ctx.stroke();

        ctx.save();
        this.roundRect(ctx, box.x + pad, box.y + pad, imgSize, imgSize, 5 * dpr);
        ctx.clip();
        ctx.drawImage(pin.photo, box.x + pad, box.y + pad, imgSize, imgSize);
        ctx.restore();

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 ${Math.round(10 * dpr)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pin.label, cx, box.y + pad + imgSize + labelH / 2, imgSize);
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        this.roundRect(ctx, box.x, box.y, box.w, box.h, 10 * dpr);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(11 * dpr)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pin.label, cx, cy + 0.5 * dpr);
      }
      ctx.restore();
    }

    // 3. Moving vehicle badge during active trip
    if (frame && frame.phase === 'trip') {
      const vp = map.project([frame.tripFrame.coordinate.lng, frame.tripFrame.coordinate.lat]);
      const vx = vp.x * dpr;
      const vy = vp.y * dpr;
      const r = 20 * dpr;

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
      ctx.shadowBlur = 12 * dpr;
      ctx.beginPath();
      ctx.arc(vx, vy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = frame.activeTrip.color;
      ctx.stroke();

      ctx.font = `${Math.round(19 * dpr)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(frame.tripFrame.activeVehicleEmoji, vx, vy + 1 * dpr);
      ctx.restore();
    }

    // 4. Top centered Month + Trip title pill
    const headerTitle =
      frame && frame.phase === 'trip'
        ? frame.activeTrip.displayLabel
        : recap.displayTitle;
    const headerSub =
      frame && frame.phase === 'trip'
        ? `Trip ${frame.activeTripIndex + 1} of ${trips.length}  •  ${Math.round(frame.cumulativeKm).toLocaleString()} km total`
        : `${trips.length} Trips  •  ${Math.round(recap.totalDistanceKm).toLocaleString()} km  •  ${recap.totalStops} Places`;

    ctx.save();
    ctx.font = `700 ${Math.round(15 * dpr)}px Inter, sans-serif`;
    const w1 = ctx.measureText(headerTitle).width;
    ctx.font = `600 ${Math.round(11 * dpr)}px Inter, sans-serif`;
    const w2 = ctx.measureText(headerSub).width;
    const pillW = Math.min(width - 28 * dpr, Math.max(w1, w2) + 34 * dpr);
    const pillH = 48 * dpr;
    const pillX = (width - pillW) / 2;
    const pillY = 14 * dpr;

    ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
    ctx.shadowBlur = 14 * dpr;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    this.roundRect(ctx, pillX, pillY, pillW, pillH, 24 * dpr);
    ctx.fill();

    if (frame && frame.phase === 'trip') {
      ctx.fillStyle = frame.activeTrip.color;
      ctx.beginPath();
      ctx.arc(pillX + 16 * dpr, pillY + pillH / 2, 5 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(15 * dpr)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(headerTitle, width / 2, pillY + 8 * dpr, pillW - 34 * dpr);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `600 ${Math.round(11 * dpr)}px Inter, sans-serif`;
    ctx.fillText(headerSub, width / 2, pillY + 28 * dpr, pillW - 34 * dpr);
    ctx.restore();

    // 5. Grand-finale color legend bar (shows all trips + colors)
    if (showAllFull && trips.length > 0) {
      const chipFont = Math.round(11 * dpr);
      ctx.save();
      ctx.font = `700 ${chipFont}px Inter, sans-serif`;
      const rowH = 22 * dpr;
      const boxW = width - 28 * dpr;
      const itemsPerLine = Math.max(1, Math.min(3, Math.floor(boxW / (140 * dpr))));
      const rows = Math.ceil(trips.length / itemsPerLine);
      const boxH = rows * rowH + 16 * dpr;
      const boxX = 14 * dpr;
      const boxY = height - boxH - 14 * dpr;

      ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
      ctx.shadowBlur = 12 * dpr;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      this.roundRect(ctx, boxX, boxY, boxW, boxH, 12 * dpr);
      ctx.fill();
      ctx.shadowColor = 'transparent';

      const colW = boxW / itemsPerLine;
      trips.forEach((trip, idx) => {
        const col = idx % itemsPerLine;
        const row = Math.floor(idx / itemsPerLine);
        const ix = boxX + 12 * dpr + col * colW;
        const iy = boxY + 8 * dpr + row * rowH + rowH / 2;

        ctx.fillStyle = trip.color;
        ctx.beginPath();
        ctx.arc(ix + 5 * dpr, iy, 5 * dpr, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(trip.displayLabel, ix + 15 * dpr, iy, colW - 26 * dpr);
      });
      ctx.restore();
    }
  }

  public async exportPng(options: {
    map: MapLibreMap;
    recap: YearRecap;
  }): Promise<Blob> {
    const glCanvas = options.map.getCanvas();
    const width = glCanvas.width;
    const height = glCanvas.height;
    const dpr = width / Math.max(1, glCanvas.clientWidth || width);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ExportError('Could not initialize PNG canvas.');

    const photoMap = await this.preloadPhotos(options.recap);
    this.renderFrame({
      ctx,
      width,
      height,
      dpr,
      map: options.map,
      recap: options.recap,
      frame: null,
      photoMap,
      isPoster: true,
    });

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new ExportError('Failed to encode recap PNG.'));
      }, 'image/png');
    });
  }

  private drawTripRoute(
    ctx: CanvasRenderingContext2D,
    map: MapLibreMap,
    dpr: number,
    trip: RecapTrip,
    alpha: number,
    legLimit: number,
    lastLegProgress: number,
  ): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const count = Math.min(legLimit, trip.journey.legs.length);
    for (let i = 0; i < count; i += 1) {
      const leg = trip.journey.legs[i];
      if (leg.geometry.length < 2) continue;
      const progress = i === count - 1 ? lastLegProgress : 1;
      if (progress <= 0.002) continue;

      const pts = leg.geometry;
      const exactIdx = progress * (pts.length - 1);
      const full = Math.floor(exactIdx);
      const frac = exactIdx - full;

      ctx.beginPath();
      for (let j = 0; j <= full; j += 1) {
        const pt = map.project(pts[j].toLngLatTuple());
        if (j === 0) ctx.moveTo(pt.x * dpr, pt.y * dpr);
        else ctx.lineTo(pt.x * dpr, pt.y * dpr);
      }
      if (frac > 0 && full < pts.length - 1) {
        const a = pts[full];
        const b = pts[full + 1];
        const ip = map.project([a.lng + (b.lng - a.lng) * frac, a.lat + (b.lat - a.lat) * frac]);
        ctx.lineTo(ip.x * dpr, ip.y * dpr);
      }

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8 * dpr;
      ctx.stroke();

      ctx.strokeStyle = trip.color;
      ctx.lineWidth = 4.6 * dpr;
      ctx.stroke();
    }
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private loadImage(dataUrl: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }
}
