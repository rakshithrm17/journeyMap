import type { Map as MapLibreMap } from 'maplibre-gl';
import { VEHICLE_CONFIG } from '../../config/vehicleConfig';
import { ExportError, type Journey, type Stop } from '../../core';
import { layoutFloatingCards, type CardLayoutRequest } from '../../utils/labelLayout';
import type { AnimationFrameState } from '../map/RouteAnimationController';

export interface MapOverlaySnapshotOptions {
  readonly journey: Journey;
  readonly map: MapLibreMap;
  readonly title?: string;
}

export interface VideoFrameCompositeOptions {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly map: MapLibreMap;
  readonly journey: Journey;
  readonly frame: AnimationFrameState | null;
  readonly photoMap: ReadonlyMap<string, HTMLImageElement>;
  readonly title?: string;
  readonly isPoster?: boolean;
}

/**
 * Composites the live MapLibre WebGL base canvas WITH:
 *  - Crisp vector-stroked routes (never depends on flaky WebGL line-gradient timing!)
 *  - Collision-free square Polaroid photo frames + subtle leader lines
 *  - Glowing moving vehicle badge
 *  - Editorial top title pill & bottom route poster strip
 */
export class MapCanvasCompositor {
  public async preloadStopImages(
    journey: Journey,
  ): Promise<Map<string, HTMLImageElement>> {
    const map = new Map<string, HTMLImageElement>();
    const stops = this.getUniqueStops(journey);

    await Promise.all(
      stops.map(async (stop) => {
        if (!stop.photo) return;
        const img = await this.loadDataUrl(stop.photo.thumbnailDataUrl);
        if (img) map.set(stop.id, img);
      }),
    );
    return map;
  }

  public async renderSnapshot(options: MapOverlaySnapshotOptions): Promise<HTMLCanvasElement> {
    const { map, journey } = options;
    const glCanvas = map.getCanvas();
    const width = glCanvas.width;
    const height = glCanvas.height;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new ExportError('Could not initialize 2D compositor canvas.');
    }

    const dpr = width / Math.max(1, glCanvas.clientWidth || width);
    const photoMap = await this.preloadStopImages(journey);

    this.renderFrame({
      ctx,
      width,
      height,
      dpr,
      map,
      journey,
      frame: null,
      photoMap,
      title: options.title,
      isPoster: true,
    });

    return canvas;
  }

  public renderFrame(options: VideoFrameCompositeOptions): void {
    const {
      ctx,
      width,
      height,
      dpr,
      map,
      journey,
      frame,
      photoMap,
      isPoster = false,
    } = options;
    const glCanvas = map.getCanvas();

    // 1. Base WebGL map tiles
    try {
      ctx.drawImage(glCanvas, 0, 0, width, height);
    } catch {
      throw new ExportError(
        'Map tiles could not be captured due to browser security restrictions.',
      );
    }

    // 2. Crisp guaranteed route lines directly on 2D canvas (never missing, 0.4ms!)
    this.drawRoutes(ctx, map, dpr, journey, frame);

    // 3. Exact GPS city anchor dots
    const stops = this.getUniqueStops(journey);
    const stopPoints = stops.map((stop, idx) => {
      const pt = map.project(stop.coordinate.toLngLatTuple());
      const x = pt.x * dpr;
      const y = pt.y * dpr;
      const isSource = idx === 0;
      const accent = isSource ? '#16a34a' : '#2563eb';

      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 7.5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 5.2 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.restore();

      return { stop, x, y, isSource, accent };
    });

    // 4. Smart non-overlapping Polaroid cards & label pills
    const safeTop = Math.round(84 * dpr);
    const safeBottom = Math.round((isPoster ? 78 : 28) * dpr);
    const safeX = Math.round(14 * dpr);

    const imgSize = 68 * dpr;
    const pad = 5 * dpr;
    const labelH = 20 * dpr;
    const cardW = imgSize + pad * 2;
    const cardH = imgSize + pad * 2 + labelH;

    const layoutRequests: CardLayoutRequest[] = stopPoints.map(({ stop, x, y }) => {
      const hasPhoto = photoMap.has(stop.id);
      if (hasPhoto) {
        return {
          id: stop.id,
          anchorX: x,
          anchorY: y,
          width: cardW,
          height: cardH,
          offsetDistance: 12 * dpr,
        };
      }
      ctx.font = `700 ${Math.round(11.5 * dpr)}px Inter, sans-serif`;
      const pillW = ctx.measureText(stop.label).width + 16 * dpr;
      return {
        id: stop.id,
        anchorX: x,
        anchorY: y,
        width: pillW,
        height: 22 * dpr,
        offsetDistance: 11 * dpr,
      };
    });

    const layouts = layoutFloatingCards(
      layoutRequests,
      { width, height, safeTop, safeBottom, safeX },
      10 * dpr,
    );

    for (let i = 0; i < stopPoints.length; i += 1) {
      const { stop, accent } = stopPoints[i];
      const box = layouts[i];
      const photoImg = photoMap.get(stop.id) ?? null;
      const isHighlighted = frame?.highlightedStopId === stop.id;

      // Skip off-screen elements during zoomed video travel
      if (
        box.anchorX < -160 * dpr ||
        box.anchorX > width + 160 * dpr ||
        box.anchorY < -160 * dpr ||
        box.anchorY > height + 160 * dpr
      ) {
        continue;
      }

      // Draw crisp thin leader line connecting shifted card to its exact city dot
      const cardCenterX = box.x + box.w / 2;
      const cardCenterY = box.y + box.h / 2;
      const dist = Math.hypot(cardCenterX - box.anchorX, cardCenterY - box.anchorY);
      if (photoImg && dist > box.h * 0.6) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(box.anchorX, box.anchorY);
        ctx.lineTo(cardCenterX, cardCenterY);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2 * dpr;
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      if (isHighlighted) {
        ctx.translate(cardCenterX, cardCenterY);
        ctx.scale(1.09, 1.09);
        ctx.translate(-cardCenterX, -cardCenterY);
      }

      if (photoImg) {
        ctx.shadowColor = 'rgba(15, 23, 42, 0.32)';
        ctx.shadowBlur = 14 * dpr;
        ctx.shadowOffsetY = 5 * dpr;

        ctx.fillStyle = '#ffffff';
        this.roundRect(ctx, box.x, box.y, box.w, box.h, 10 * dpr);
        ctx.fill();

        ctx.shadowColor = 'transparent';
        ctx.lineWidth = 2.5 * dpr;
        ctx.strokeStyle = accent;
        this.roundRect(ctx, box.x, box.y, box.w, box.h, 10 * dpr);
        ctx.stroke();

        ctx.save();
        this.roundRect(ctx, box.x + pad, box.y + pad, imgSize, imgSize, 6 * dpr);
        ctx.clip();
        this.drawCoverImage(ctx, photoImg, box.x + pad, box.y + pad, imgSize, imgSize);
        ctx.restore();

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 ${Math.round(11 * dpr)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          stop.label,
          box.x + box.w / 2,
          box.y + pad + imgSize + labelH / 2 + 0.5 * dpr,
          imgSize,
        );
      } else {
        ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
        ctx.shadowBlur = 8 * dpr;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        this.roundRect(ctx, box.x, box.y, box.w, box.h, 11 * dpr);
        ctx.fill();

        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(11.5 * dpr)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(stop.label, box.x + box.w / 2, box.y + box.h / 2 + 0.5 * dpr);
      }
      ctx.restore();
    }

    // 5. Moving vehicle badge (video mode)
    if (frame) {
      const vp = map.project([frame.coordinate.lng, frame.coordinate.lat]);
      const vx = vp.x * dpr;
      const vy = vp.y * dpr;
      const vRadius = 21 * dpr;

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.36)';
      ctx.shadowBlur = 14 * dpr;
      ctx.shadowOffsetY = 4 * dpr;

      ctx.beginPath();
      ctx.arc(vx, vy, vRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = frame.activeColor;
      ctx.stroke();

      ctx.font = `${Math.round(20 * dpr)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(frame.activeVehicleEmoji, vx, vy + 1 * dpr);
      ctx.restore();
    }

    // 6. Sleek Editorial Top Title Pill (centered so corners stay clean!)
    const title = options.title ?? journey.displayTitle;
    const distanceDisplay = frame
      ? `${Math.round(frame.traveledKm).toLocaleString()} / ${Math.round(journey.totalDistanceKm).toLocaleString()} km`
      : `${Math.round(journey.totalDistanceKm).toLocaleString()} km`;
    const activeVehicleLabel = frame
      ? VEHICLE_CONFIG[frame.activeVehicle].label
      : VEHICLE_CONFIG[journey.defaultVehicle].label;
    const subtitle = `${distanceDisplay}  •  ${activeVehicleLabel}`;

    ctx.save();
    ctx.font = `700 ${Math.round(16 * dpr)}px Inter, sans-serif`;
    const titleW = ctx.measureText(title).width;
    ctx.font = `600 ${Math.round(11.5 * dpr)}px Inter, sans-serif`;
    const subW = ctx.measureText(subtitle).width;
    const pillW = Math.min(width - 32 * dpr, Math.max(titleW, subW) + 34 * dpr);
    const pillH = 50 * dpr;
    const pillX = (width - pillW) / 2;
    const pillY = 16 * dpr;

    ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
    ctx.shadowBlur = 16 * dpr;
    ctx.shadowOffsetY = 4 * dpr;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    this.roundRect(ctx, pillX, pillY, pillW, pillH, 25 * dpr);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(16 * dpr)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(title, width / 2, pillY + 9 * dpr, pillW - 24 * dpr);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `600 ${Math.round(11.5 * dpr)}px Inter, sans-serif`;
    ctx.fillText(subtitle, width / 2, pillY + 30 * dpr, pillW - 24 * dpr);
    ctx.restore();

    // 7. Bottom Route Summary Strip (Instagram-ready poster look on PNG!)
    if (isPoster && stops.length >= 1) {
      const routeText = journey
        .getOrderedStops()
        .map((s) => s.label)
        .join('  →  ');
      const barH = 44 * dpr;
      const barW = width - 28 * dpr;
      const barX = 14 * dpr;
      const barY = height - barH - 14 * dpr;

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
      ctx.shadowBlur = 14 * dpr;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      this.roundRect(ctx, barX, barY, barW, barH, 12 * dpr);
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${Math.round(12 * dpr)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(routeText, width / 2, barY + barH / 2, barW - 24 * dpr);
      ctx.restore();
    }
  }

  private drawRoutes(
    ctx: CanvasRenderingContext2D,
    map: MapLibreMap,
    dpr: number,
    journey: Journey,
    frame: AnimationFrameState | null,
  ): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle dashed preview of full upcoming route
    for (const leg of journey.legs) {
      if (leg.geometry.length < 2) continue;
      ctx.beginPath();
      leg.geometry.forEach((coord, idx) => {
        const pt = map.project(coord.toLngLatTuple());
        if (idx === 0) ctx.moveTo(pt.x * dpr, pt.y * dpr);
        else ctx.lineTo(pt.x * dpr, pt.y * dpr);
      });
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 3.2 * dpr;
      ctx.setLineDash([6 * dpr, 6 * dpr]);
      ctx.stroke();
    }

    ctx.setLineDash([]);

    // Active crisp traveled path (white outer casing + bold vibrant route color)
    for (let i = 0; i < journey.legs.length; i += 1) {
      const leg = journey.legs[i];
      if (leg.geometry.length < 2) continue;

      let progress = 1;
      if (frame) {
        if (i < frame.activeLegIndex) progress = 1;
        else if (i === frame.activeLegIndex) progress = frame.localLegProgress01;
        else progress = 0;
      }

      if (progress <= 0.002) continue;

      const color = VEHICLE_CONFIG[leg.vehicle].routeColor;
      const pts = leg.geometry;
      const exactIdx = progress * (pts.length - 1);
      const fullCount = Math.floor(exactIdx);
      const frac = exactIdx - fullCount;

      ctx.beginPath();
      for (let j = 0; j <= fullCount; j += 1) {
        const pt = map.project(pts[j].toLngLatTuple());
        if (j === 0) ctx.moveTo(pt.x * dpr, pt.y * dpr);
        else ctx.lineTo(pt.x * dpr, pt.y * dpr);
      }

      if (frac > 0 && fullCount < pts.length - 1) {
        const a = pts[fullCount];
        const b = pts[fullCount + 1];
        const interp = map.project([
          a.lng + (b.lng - a.lng) * frac,
          a.lat + (b.lat - a.lat) * frac,
        ]);
        ctx.lineTo(interp.x * dpr, interp.y * dpr);
      }

      // White casing
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8.5 * dpr;
      ctx.stroke();

      // Vibrant route line
      ctx.strokeStyle = color;
      ctx.lineWidth = 5 * dpr;
      ctx.stroke();
    }

    ctx.restore();
  }

  public async exportPng(options: MapOverlaySnapshotOptions): Promise<Blob> {
    const canvas = await this.renderSnapshot(options);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new ExportError('Failed to encode PNG image.'));
      }, 'image/png');
    });
  }

  private getUniqueStops(journey: Journey): Stop[] {
    return journey
      .getOrderedStops()
      .filter((stop, idx, arr) => arr.findIndex((s) => s.id === stop.id) === idx);
  }

  private drawCoverImage(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const imgRatio = img.width / Math.max(1, img.height);
    const boxRatio = w / Math.max(1, h);
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;

    if (imgRatio > boxRatio) {
      sw = img.height * boxRatio;
      sx = (img.width - sw) / 2;
    } else {
      sh = img.width / boxRatio;
      sy = (img.height - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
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

  private loadDataUrl(dataUrl: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }
}
