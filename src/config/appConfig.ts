export const APP_CONFIG = {
  appName: 'journeyMap',
  version: '0.1.0',
  minStopDistanceMeters: 10,
  longDistanceRoadWarningKm: 2000,
  maxPhotoUploadBytes: 10 * 1024 * 1024, // 10 MB raw upload limit
  photoThumbnailMaxPx: 256,
  allowedPhotoMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
  searchDebounceMs: 350,
  defaultFps: 30,
  defaultDurationSeconds: 15,
  geodesicSamplePoints: 64,
} as const;

export const EXTERNAL_ENDPOINTS = {
  openFreeMapStyles: {
    liberty: 'https://tiles.openfreemap.org/styles/liberty',
    positron: 'https://tiles.openfreemap.org/styles/positron',
    bright: 'https://tiles.openfreemap.org/styles/bright',
    dark: 'https://tiles.openfreemap.org/styles/dark',
  },
  satelliteEoxSentinel2:
    'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg',
  terrainDemTerrarium:
    'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  photonGeocoder: 'https://photon.komoot.io/api/',
  osrmRouting: 'https://router.project-osrm.org/route/v1/',
} as const;
