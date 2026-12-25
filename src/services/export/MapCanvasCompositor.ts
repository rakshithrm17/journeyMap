import type { Map as MapLibreMap } from 'maplibre-gl';
import { VEHICLE_CONFIG } from '../../config/vehicleConfig';
import { ExportError, type Journey } from '../../core';

export interface MapOverlaySnapshotOptions {
  readonly journey: Journey;
  readonly map: MapLibreMap;
  readonly title?: string;
}

/**
 * Composites the live MapLibre WebGL canvas, Polaroid square photo frames,
 * title banner, and distance pill onto an offscreen 2D canvas for crisp PNG download.
 */
export class MapCanvasCompositor {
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

    // 1. Base WebGL map frame
    try {
      ctx.drawImage(glCanvas, 0, 0, width, height);
    } catch {
      throw new ExportError(
        'Map tiles could not be captured due to browser security restrictions.',
      );
    }

    // 2. Square Polaroid photo frames & pin markers projected onto screen coordinates
    const stops = journey
      .getOrderedStops()
      .filter((stop, idx, arr) => arr.findIndex((s) => s.id === stop.id) === idx);

    for (let i = 0; i < stops.length; i += 1) {
      const stop = stops[i];
      const pt = map.project(stop.coordinate.toLngLatTuple());
      const x = pt.x * dpr;
      const y = pt.y * dpr;
      const isSource = i === 0;
      const accent = isSource ? '#16a34a' : '#2563eb';

      ctx.save();
      if (stop.photo) {
        const imgSize = 80 * dpr;
        const pad = 6 * dpr;
        const labelH = 22 * dpr;
        const cardW = imgSize + pad * 2;
        const cardH = imgSize + pad * 2 + labelH;
        const pointerH = 9 * dpr;
        const cardX = x - cardW / 2;
        const cardY = y - cardH - pointerH;

        // Soft drop shadow
        ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
        ctx.shadowBlur = 14 * dpr;
        ctx.shadowOffsetY = 5 * dpr;

        // White Polaroid frame
        ctx.fillStyle = '#ffffff';
        this.roundRect(ctx, cardX, cardY, cardW, cardH, 10 * dpr);
        ctx.fill();

        // Bottom pointer triangle
        ctx.beginPath();
        ctx.moveTo(x - 7 * dpr, cardY + cardH - 1 * dpr);
        ctx.lineTo(x + 7 * dpr, cardY + cardH - 1 * dpr);
        ctx.lineTo(x, cardY + cardH + pointerH);
        ctx.closePath();
        ctx.fill();

        // Reset shadow before drawing photo & border
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = 2.5 * dpr;
        ctx.strokeStyle = accent;
        this.roundRect(ctx, cardX, cardY, cardW, cardH, 10 * dpr);
        ctx.stroke();

        // Photo clipped to rounded square
        const img = await this.loadDataUrl(stop.photo.thumbnailDataUrl);
        if (img) {
          ctx.save();
          this.roundRect(ctx, cardX + pad, cardY + pad, imgSize, imgSize, 6 * dpr);
          ctx.clip();
          this.drawCoverImage(ctx, img, cardX + pad, cardY + pad, imgSize, imgSize);
          ctx.restore();
        }

        // Caption inside Polaroid bottom
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 ${Math.round(11 * dpr)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          stop.label,
          x,
          cardY + pad + imgSize + labelH / 2 + 1 * dpr,
          imgSize,
        );
      } else {
        const radius = 9 * dpr;
        ctx.beginPath();
        ctx.arc(x, y, radius + 3 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();

        ctx.font = `700 ${Math.round(12 * dpr)}px Inter, sans-serif`;
        const textWidth = ctx.measureText(stop.label).width;
        const pillW = textWidth + 14 * dpr;
        const pillH = 22 * dpr;
        const pillY = y + radius + 8 * dpr;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        this.roundRect(ctx, x - pillW / 2, pillY, pillW, pillH, 11 * dpr);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(stop.label, x, pillY + pillH / 2);
      }
      ctx.restore();
    }

    // 3. Title & distance badge (top-left)
    const title = options.title ?? journey.title;
    const subtitle = `${Math.round(journey.totalDistanceKm).toLocaleString()} km • ${VEHICLE_CONFIG[journey.defaultVehicle].label}`;
    ctx.save();
    ctx.font = `700 ${Math.round(18 * dpr)}px Inter, sans-serif`;
    const titleW = ctx.measureText(title).width;
    ctx.font = `500 ${Math.round(12 * dpr)}px Inter, sans-serif`;
    const subW = ctx.measureText(subtitle).width;
    const boxW = Math.max(titleW, subW) + 28 * dpr;
    const boxH = 54 * dpr;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    this.roundRect(ctx, 18 * dpr, 18 * dpr, boxW, boxH, 12 * dpr);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(18 * dpr)}px Inter, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(title, 32 * dpr, 26 * dpr);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `500 ${Math.round(12 * dpr)}px Inter, sans-serif`;
    ctx.fillText(subtitle, 32 * dpr, 50 * dpr);
    ctx.restore();

    return canvas;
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
