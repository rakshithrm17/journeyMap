import { pickRecapColor, type MonthName } from '../../config/recapPalette';
import { generateId } from '../../utils/fileUtils';
import { OutputMode, VehicleType } from '../enums';
import { Journey, type JourneyJSON } from './Journey';

export interface RecapTripJSON {
  readonly id: string;
  readonly month: MonthName | '';
  readonly color: string;
  readonly journey: JourneyJSON;
}

export interface YearRecapJSON {
  readonly id: string;
  readonly title: string;
  readonly trips: readonly RecapTripJSON[];
}

export class RecapTrip {
  public readonly id: string;
  public month: MonthName | '';
  public color: string;
  public readonly journey: Journey;

  public constructor(props: {
    id?: string;
    month?: MonthName | '';
    color: string;
    journey: Journey;
  }) {
    this.id = props.id ?? generateId('trip');
    this.month = props.month ?? '';
    this.color = props.color;
    this.journey = props.journey;
  }

  public get displayLabel(): string {
    const title = this.journey.displayTitle;
    return this.month ? `${this.month} • ${title}` : title;
  }

  public toJSON(): RecapTripJSON {
    return {
      id: this.id,
      month: this.month,
      color: this.color,
      journey: this.journey.toJSON(),
    };
  }

  public static fromJSON(json: RecapTripJSON): RecapTrip {
    return new RecapTrip({
      id: json.id,
      month: json.month,
      color: json.color,
      journey: Journey.fromJSON(json.journey),
    });
  }
}

export class YearRecap {
  public readonly id: string;
  private _title: string;
  private _trips: RecapTrip[];

  public constructor(props: { id?: string; title?: string; trips?: RecapTrip[] } = {}) {
    this.id = props.id ?? generateId('recap');
    this._title = props.title ?? '2026 Travel Recap';
    this._trips = props.trips ? [...props.trips] : [];
  }

  public get title(): string {
    return this._title;
  }

  public get displayTitle(): string {
    return this._title.trim() || 'Travel Recap';
  }

  public get trips(): readonly RecapTrip[] {
    return [...this._trips];
  }

  public get playableTrips(): RecapTrip[] {
    return this._trips.filter((t) => t.journey.legs.length > 0);
  }

  public get totalDistanceKm(): number {
    return this._trips.reduce((sum, t) => sum + t.journey.totalDistanceKm, 0);
  }

  public get totalStops(): number {
    return this._trips.reduce(
      (sum, t) => sum + (t.journey.source ? 1 + t.journey.destinations.length : 0),
      0,
    );
  }

  public setTitle(title: string): void {
    this._title = title;
  }

  public addTrip(props: { title?: string; month?: MonthName | ''; defaultVehicle?: VehicleType } = {}): RecapTrip {
    const idx = this._trips.length;
    const journey = new Journey({
      title: props.title ?? `Trip ${idx + 1}`,
      outputMode: OutputMode.VIDEO,
      defaultVehicle: props.defaultVehicle ?? VehicleType.CAR,
    });
    const trip = new RecapTrip({
      month: props.month ?? '',
      color: pickRecapColor(idx),
      journey,
    });
    this._trips.push(trip);
    return trip;
  }

  public removeTrip(tripId: string): void {
    this._trips = this._trips.filter((t) => t.id !== tripId);
  }

  public reorderTrips(fromIndex: number, toIndex: number): void {
    if (
      fromIndex < 0 ||
      fromIndex >= this._trips.length ||
      toIndex < 0 ||
      toIndex >= this._trips.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const next = [...this._trips];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    this._trips = next;
  }

  public toJSON(): YearRecapJSON {
    return {
      id: this.id,
      title: this._title,
      trips: this._trips.map((t) => t.toJSON()),
    };
  }

  public static fromJSON(json: YearRecapJSON): YearRecap {
    return new YearRecap({
      id: json.id,
      title: json.title,
      trips: json.trips.map((t) => RecapTrip.fromJSON(t)),
    });
  }
}
