import { StopRole } from '../enums';
import { ValidationError } from '../errors/AppError';
import { generateId } from '../../utils/fileUtils';
import { GeoCoordinate, type GeoCoordinateJSON } from './GeoCoordinate';
import { PhotoAsset, type PhotoAssetJSON } from './PhotoAsset';

export interface StopJSON {
  readonly id: string;
  readonly label: string;
  readonly role: StopRole;
  readonly coordinate: GeoCoordinateJSON;
  readonly photo: PhotoAssetJSON | null;
}

export class Stop {
  public readonly id: string;
  public readonly label: string;
  public readonly role: StopRole;
  public readonly coordinate: GeoCoordinate;
  public readonly photo: PhotoAsset | null;

  public constructor(props: {
    id?: string;
    label: string;
    role: StopRole;
    coordinate: GeoCoordinate;
    photo?: PhotoAsset | null;
  }) {
    const trimmedLabel = props.label.trim();
    if (!trimmedLabel) {
      throw new ValidationError(
        `${props.role === StopRole.SOURCE ? 'Source' : 'Destination'} name cannot be blank.`,
        'BLANK_STOP_LABEL',
      );
    }

    this.id = props.id ?? generateId(props.role === StopRole.SOURCE ? 'src' : 'dst');
    this.label = trimmedLabel;
    this.role = props.role;
    this.coordinate = props.coordinate;
    this.photo = props.photo ?? null;
  }

  public static fromJSON(json: StopJSON): Stop {
    return new Stop({
      id: json.id,
      label: json.label,
      role: json.role,
      coordinate: GeoCoordinate.fromJSON(json.coordinate),
      photo: json.photo ? PhotoAsset.fromJSON(json.photo) : null,
    });
  }

  public withPhoto(photo: PhotoAsset | null): Stop {
    return new Stop({
      id: this.id,
      label: this.label,
      role: this.role,
      coordinate: this.coordinate,
      photo,
    });
  }

  public withLabel(label: string): Stop {
    return new Stop({
      id: this.id,
      label,
      role: this.role,
      coordinate: this.coordinate,
      photo: this.photo,
    });
  }

  public withCoordinate(coordinate: GeoCoordinate): Stop {
    return new Stop({
      id: this.id,
      label: this.label,
      role: this.role,
      coordinate,
      photo: this.photo,
    });
  }

  public toJSON(): StopJSON {
    return {
      id: this.id,
      label: this.label,
      role: this.role,
      coordinate: this.coordinate.toJSON(),
      photo: this.photo ? this.photo.toJSON() : null,
    };
  }
}
