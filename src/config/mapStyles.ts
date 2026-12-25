import type { StyleSpecification } from 'maplibre-gl';
import { EXTERNAL_ENDPOINTS } from './appConfig';

export type MapStylePresetId = 'liberty' | 'bright' | 'dark' | 'satellite';

export interface MapStylePreset {
  readonly id: MapStylePresetId;
  readonly label: string;
  readonly description: string;
  readonly style: string | StyleSpecification;
  readonly isDark: boolean;
}

export const SATELLITE_STYLE_SPEC: StyleSpecification = {
  version: 8,
  sources: {
    'eox-sentinel': {
      type: 'raster',
      tiles: [EXTERNAL_ENDPOINTS.satelliteEoxSentinel2],
      tileSize: 256,
      maxzoom: 14,
      attribution: '© Sentinel-2 cloudless by EOX',
    },
  },
  layers: [
    {
      id: 'satellite-base',
      type: 'raster',
      source: 'eox-sentinel',
    },
  ],
};

export const MAP_STYLE_PRESETS: readonly MapStylePreset[] = [
  {
    id: 'liberty',
    label: 'Street Map',
    description: 'Detailed roads, towns, rivers & parks',
    style: EXTERNAL_ENDPOINTS.openFreeMapStyles.liberty,
    isDark: false,
  },
  {
    id: 'bright',
    label: 'Clean Light',
    description: 'Minimal editorial travel map look',
    style: EXTERNAL_ENDPOINTS.openFreeMapStyles.bright,
    isDark: false,
  },
  {
    id: 'dark',
    label: 'Cinematic Dark',
    description: 'Sleek dark map with glowing routes',
    style: EXTERNAL_ENDPOINTS.openFreeMapStyles.dark,
    isDark: true,
  },
  {
    id: 'satellite',
    label: 'Satellite',
    description: 'Real Earth imagery (Sentinel-2)',
    style: SATELLITE_STYLE_SPEC,
    isDark: true,
  },
];

export function getMapStylePreset(id: MapStylePresetId): MapStylePreset {
  return MAP_STYLE_PRESETS.find((preset) => preset.id === id) ?? MAP_STYLE_PRESETS[0];
}
