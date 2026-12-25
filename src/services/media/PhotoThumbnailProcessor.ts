import { APP_CONFIG } from '../../config/appConfig';
import {
  type IPhotoProcessor,
  JourneyValidator,
  PhotoAsset,
  PhotoValidationError,
} from '../../core';

export class PhotoThumbnailProcessor implements IPhotoProcessor {
  public async processToThumbnail(
    file: File,
    maxSizePx = APP_CONFIG.photoThumbnailMaxPx,
  ): Promise<PhotoAsset> {
    const validation = JourneyValidator.validatePhotoFile(file);
    if (!validation.valid) {
      throw new PhotoValidationError(validation.errors[0].message);
    }

    const imageBitmap = await this.loadImage(file);
    const { width, height } = this.fitDimensions(
      imageBitmap.width,
      imageBitmap.height,
      maxSizePx,
    );

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new PhotoValidationError('Browser canvas context is unavailable.');
    }

    ctx.drawImage(imageBitmap, 0, 0, width, height);
    const outputMime = 'image/webp';
    let dataUrl = canvas.toDataURL(outputMime, 0.82);
    let finalMime = outputMime;

    if (!dataUrl.startsWith('data:image/webp')) {
      finalMime = 'image/jpeg';
      dataUrl = canvas.toDataURL(finalMime, 0.82);
    }

    return new PhotoAsset({
      thumbnailDataUrl: dataUrl,
      mimeType: finalMime,
      sizeBytes: Math.round((dataUrl.length * 3) / 4),
      width,
      height,
      originalName: file.name,
    });
  }

  private fitDimensions(
    srcWidth: number,
    srcHeight: number,
    maxSizePx: number,
  ): { width: number; height: number } {
    if (srcWidth <= 0 || srcHeight <= 0) {
      throw new PhotoValidationError('Image file has invalid dimensions.');
    }
    const scale = Math.min(1, maxSizePx / Math.max(srcWidth, srcHeight));
    return {
      width: Math.max(1, Math.round(srcWidth * scale)),
      height: Math.max(1, Math.round(srcHeight * scale)),
    };
  }

  private loadImage(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new PhotoValidationError('Could not read the selected image file.'));
      };
      img.src = objectUrl;
    });
  }
}
