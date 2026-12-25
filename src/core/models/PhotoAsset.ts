import { PhotoValidationError } from '../errors/AppError';
import { APP_CONFIG } from '../../config/appConfig';
import { generateId } from '../../utils/fileUtils';

export interface PhotoAssetJSON {
  readonly id: string;
  readonly thumbnailDataUrl: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
  readonly originalName: string;
}

export class PhotoAsset {
  public readonly id: string;
  public readonly thumbnailDataUrl: string;
  public readonly mimeType: string;
  public readonly sizeBytes: number;
  public readonly width: number;
  public readonly height: number;
  public readonly originalName: string;

  public constructor(props: {
    id?: string;
    thumbnailDataUrl: string;
    mimeType: string;
    sizeBytes: number;
    width: number;
    height: number;
    originalName: string;
  }) {
    if (!props.thumbnailDataUrl.startsWith('data:image/')) {
      throw new PhotoValidationError('Thumbnail must be a valid image data URL.');
    }
    if (
      !APP_CONFIG.allowedPhotoMimeTypes.includes(
        props.mimeType as (typeof APP_CONFIG.allowedPhotoMimeTypes)[number],
      )
    ) {
      throw new PhotoValidationError(
        `Unsupported image format "${props.mimeType}". Allowed: JPEG, PNG, WebP.`,
      );
    }
    if (props.width <= 0 || props.height <= 0) {
      throw new PhotoValidationError('Photo dimensions must be positive numbers.');
    }

    this.id = props.id ?? generateId('photo');
    this.thumbnailDataUrl = props.thumbnailDataUrl;
    this.mimeType = props.mimeType;
    this.sizeBytes = props.sizeBytes;
    this.width = props.width;
    this.height = props.height;
    this.originalName = props.originalName;
  }

  public static fromJSON(json: PhotoAssetJSON): PhotoAsset {
    return new PhotoAsset(json);
  }

  public toJSON(): PhotoAssetJSON {
    return {
      id: this.id,
      thumbnailDataUrl: this.thumbnailDataUrl,
      mimeType: this.mimeType,
      sizeBytes: this.sizeBytes,
      width: this.width,
      height: this.height,
      originalName: this.originalName,
    };
  }
}
