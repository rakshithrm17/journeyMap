import { EXTERNAL_ENDPOINTS } from '../../config/appConfig';
import {
  GeoCoordinate,
  type GeocodingResult,
  type IGeocoder,
} from '../../core';
import { Logger } from '../../utils/logger';

interface PhotonFeature {
  readonly geometry?: {
    readonly coordinates?: readonly [number, number];
  };
  readonly properties?: {
    readonly name?: string;
    readonly city?: string;
    readonly state?: string;
    readonly country?: string;
  };
}

interface PhotonResponse {
  readonly features?: readonly PhotonFeature[];
}

export class PhotonGeocoderService implements IGeocoder {
  private readonly logger = new Logger('PhotonGeocoder');
  private readonly cache = new Map<string, GeocodingResult[]>();
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;

  public constructor(
    options: { fetchImpl?: typeof fetch; baseUrl?: string } = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.baseUrl = options.baseUrl ?? EXTERNAL_ENDPOINTS.photonGeocoder;
  }

  public async search(query: string, limit = 5): Promise<GeocodingResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];

    const cacheKey = `${trimmed.toLowerCase()}::${limit}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const url = `${this.baseUrl}?q=${encodeURIComponent(trimmed)}&limit=${limit}`;

    try {
      const response = await this.fetchImpl(url);
      if (!response.ok) {
        this.logger.warn(`Photon returned HTTP ${response.status}`);
        return [];
      }

      const payload = (await response.json()) as PhotonResponse;
      const results = (payload.features ?? [])
        .map((feature): GeocodingResult | null => {
          const coords = feature.geometry?.coordinates;
          if (!coords || coords.length < 2) return null;
          const [lng, lat] = coords;
          if (!GeoCoordinate.isValidValues(lat, lng)) return null;

          const props = feature.properties ?? {};
          const label = props.name ?? props.city ?? props.country;
          if (!label) return null;

          const subtitleParts = [props.city, props.state, props.country].filter(
            (part): part is string => Boolean(part && part !== label),
          );

          return {
            label,
            subtitle: subtitleParts.length > 0 ? subtitleParts.join(', ') : undefined,
            coordinate: new GeoCoordinate(lat, lng),
          };
        })
        .filter((item): item is GeocodingResult => item !== null);

      this.cache.set(cacheKey, results);
      return results;
    } catch (error) {
      this.logger.warn('Place search request failed', error);
      return [];
    }
  }

  public clearCache(): void {
    this.cache.clear();
  }
}
