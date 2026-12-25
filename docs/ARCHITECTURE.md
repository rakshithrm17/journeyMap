# journeyMap — Architecture & Engineering Documentation

## Change Record Table

> Every code or design change is logged in this table **before the index**, so reviewers can track history at a glance.

| Date | Version / Step | Branch | Summary of Change | Files Affected | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-25 | Step 0 | `main` | Initial repository created with README. | `README.md` | Merged |
| 2026-12-25 | Step 1 | `feature/initial-setup` | Added `.gitignore` covering Node/Vite/TS, Python (`venv`, `.venv`), media exports (`.mp4`, `.webm`, `.mov`), and personal Google Location History files. | `.gitignore` | Ready to merge |
| 2026-12-25 | Step 2 | `feature/core-oop-foundation` | Scaffolded Vite/React/TS/Vitest setup, strict OOP core models (`GeoCoordinate`, `PhotoAsset`, `Stop`, `RouteLeg`, `Journey`), `JourneyValidator`, typed errors, interfaces, config, reusable geo/math/file/debounce/logger utilities, 20 unit tests covering edge cases, and living documentation. | `package.json`, `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `src/config/*`, `src/core/*`, `src/utils/*`, `src/App.tsx`, `src/main.tsx`, `tests/*`, `docs/ARCHITECTURE.md`, `README.md` | Ready to review |
| 2026-12-25 | Step 3 | `feature/services-and-ui-shell` | Added OOP service layer (`PhotonGeocoderService`, `GeodesicRouteService`, `OsrmRouteService` with fallback & caching, `LocalStorageRepository`, `PhotoThumbnailProcessor`, `ThemeService`), Light/Dark Studio CSS design system with toggle, thin Home Page (3-step guide + Image/Video cards), thin Journey Builder UI (Source + default vehicle, Destinations with small pinned photos & vehicle overrides, Return to Source toggle, animated schematic preview), and 7 new service unit tests (27 total). | `src/services/*`, `src/styles/theme.css`, `src/components/*`, `src/pages/*`, `src/App.tsx`, `src/main.tsx`, `tests/services.test.ts`, `docs/ARCHITECTURE.md` | Ready to review |
| 2026-12-25 | Step 4 | `feature/maplibre-real-map-and-roads` | Integrated **MapLibre GL JS v5** real map studio (OpenFreeMap Street Map / Clean Light / Cinematic Dark + EOX Satellite + 2D/3D Globe + AWS Terrarium 3D Hills), wired live **OSRM `overview=full` real road-following routes** (winding highways & turns for Car/Bike with geodesic fallback), added arc-length-parameterized `RouteAnimationController` for silky constant-speed vehicle tracking, polaroid pinned photo map markers, aspect ratio framing (`16:9`/`1:1`/`9:16`), and working `PNG` export via `MapCanvasCompositor` (+2 tests, 29 total). | `package.json`, `src/config/mapStyles.ts`, `src/utils/geoUtils.ts`, `src/core/models/RouteLeg.ts`, `src/core/models/Journey.ts`, `src/services/routing/OsrmRouteService.ts`, `src/services/map/RouteAnimationController.ts`, `src/services/export/MapCanvasCompositor.ts`, `src/components/builder/MapLibrePreviewPanel.tsx`, `src/pages/BuilderPage.tsx`, `src/App.tsx`, `src/styles/theme.css`, `tests/animation.test.ts`, `docs/ARCHITECTURE.md` | Ready to review |
| 2026-12-25 | Step 5 | `feature/smooth-camera-and-polaroid-pins` | Eliminated camera shaking using frame-rate-independent exponential damping (`CameraSmoother`) + direct 60 fps `requestAnimationFrame` loop (zero React re-render jitter), added automatic **cinematic outro zoom-out & hold** showing the full completed trip after finishing (`0-78%` travel, `78-92%` smooth zoom-out, `92-100%` hold), and upgraded pinned photos to larger **square Polaroid frames** (`80×80` rounded square + pointer + caption) on both live map and PNG export (+1 test, 30 total). | `src/services/map/CameraSmoother.ts`, `src/services/map/RouteAnimationController.ts`, `src/services/export/MapCanvasCompositor.ts`, `src/components/builder/MapLibrePreviewPanel.tsx`, `src/styles/theme.css`, `tests/animation.test.ts`, `docs/ARCHITECTURE.md` | Ready to review |
| 2026-12-25 | Step 6 | `feature/gpu-route-60fps-and-leg-camera` | Eliminated playback lag by switching from per-frame `setData()` GeoJSON re-uploads to **static per-leg GPU `line-gradient` animation** (`lineMetrics: true`), added **Ramer-Douglas-Peucker polyline simplification** (`simplifyPolyline` capping huge 5,000+ vertex OSRM routes to ~360 crisp bend-preserving vertices), added **per-leg dynamic zoom** (`computeLegZoom`) + **destination dwell pop-in** so the camera moves smoothly along each destination instead of cramming all stops into one zoomed-out frame (+2 tests, 32 total). | `src/utils/geoUtils.ts`, `src/services/routing/OsrmRouteService.ts`, `src/services/map/RouteAnimationController.ts`, `src/components/builder/MapLibrePreviewPanel.tsx`, `src/styles/theme.css`, `tests/animation.test.ts`, `docs/ARCHITECTURE.md` | Ready to review |
| 2026-12-25 | Step 7 | `feature/video-export-mp4` | Added one-click **Download Video (MP4)** powered by **WebCodecs + Mediabunny** deterministic frame-by-frame encoding (zero watermarks, even H.264 dimensions, progress bar & cancel button, live distance counter + moving vehicle + Polaroid photo pop-ins), with automatic `MediaRecorder` `.webm` fallback (+2 tests, 34 total). | `package.json`, `src/services/export/MapCanvasCompositor.ts`, `src/services/export/MapVideoExporter.ts`, `src/services/index.ts`, `src/components/builder/MapLibrePreviewPanel.tsx`, `src/styles/theme.css`, `tests/export.test.ts`, `docs/ARCHITECTURE.md` | Ready to review |
| 2026-12-25 | Step 8 | `feature/crisp-export-and-smart-labels` | Fixed missing route lines & lag in exported MP4 videos by drawing **crisp white-cased vector routes directly on the 2D compositor canvas** (eliminating flaky WebGL `line-gradient` timing), added **smart non-overlapping Polaroid card collision avoidance** (`layoutFloatingCards` with subtle leader lines so Goa/Gokarna never overlap or cover the title), upgraded PNG export into a clean **editorial travel poster** (centered title pill + bottom route strip), increased safe bounds padding, and logged **Whole-Year Journey Recap Reel** as the next roadmap feature (+1 test, 35 total). | `src/utils/labelLayout.ts`, `src/utils/index.ts`, `src/services/export/MapCanvasCompositor.ts`, `src/services/export/MapVideoExporter.ts`, `src/components/builder/MapLibrePreviewPanel.tsx`, `tests/labelLayout.test.ts`, `docs/ARCHITECTURE.md` | Ready to review |
| 2026-12-25 | Step 9 | `feature/year-recap-and-release` | Fixed Journey Title backspace bug (`setTitle` keeps empty string while typing, `displayTitle` falls back safely), built **Year Recap Reel** (`Trip 1, Trip 2, ...` with optional Months, auto-assigned distinct colors, sequential playback with earlier trips kept at 65% opacity, grand-finale full-map unzoom + color legend, PNG & MP4 export), and added **GitHub Pages `release` deploy workflow** (+2 tests, 37 total). | `src/config/recapPalette.ts`, `src/core/models/Journey.ts`, `src/core/models/YearRecap.ts`, `src/services/map/RecapAnimationController.ts`, `src/services/export/RecapCanvasCompositor.ts`, `src/services/export/RecapVideoExporter.ts`, `src/components/recap/RecapPreviewPanel.tsx`, `src/pages/RecapBuilderPage.tsx`, `src/pages/HomePage.tsx`, `src/App.tsx`, `src/styles/theme.css`, `.github/workflows/deploy.yml`, `tests/recap.test.ts`, `tests/core.test.ts`, `README.md`, `docs/ARCHITECTURE.md` | Ready to review |
| 2026-12-25 | Step 10 | `feature/year-recap-and-release` | Added **Train** (`VehicleType.TRAIN`, `🚆`, `#ea580c`) across enums, config, validation, 5-column vehicle selector, and Home copy; updated GitHub Pages deploy workflow trigger to exact **`Release`** branch name. | `.github/workflows/deploy.yml`, `src/core/enums.ts`, `src/core/errors/AppError.ts`, `src/config/vehicleConfig.ts`, `src/core/validators/JourneyValidator.ts`, `src/styles/theme.css`, `src/pages/HomePage.tsx`, `README.md`, `docs/ARCHITECTURE.md` | Ready to review |

---

## Index

1. [Project Vision & User Flow](#1-project-vision--user-flow)
2. [Zero-Backend Architecture](#2-zero-backend-architecture)
3. [Branching & Release Workflow](#3-branching--release-workflow)
4. [Folder Structure (Clean OOP + SE)](#4-folder-structure-clean-oop--se)
5. [Core OOP Domain Model](#5-core-oop-domain-model)
6. [Edge-Case Rules & Test Coverage](#6-edge-case-rules--test-coverage)
7. [External Free Services (No API Keys)](#7-external-free-services-no-api-keys)
8. [Commands](#8-commands)

---

## 1. Project Vision & User Flow

**journeyMap** is a 100% free, browser-based travel map studio hosted on GitHub Pages with no backend, no login, no API keys, and no watermarks.

1. **Home Page:** Simple 3-step guide for first-time users + two big options:
   - **Image** — high-res static visual journey map (`PNG`/`JPG`)
   - **Video** — smooth animated journey video (`MP4` via WebCodecs + Mediabunny, with `MediaRecorder` fallback)
2. **Source Stop:** Pick starting location + **default vehicle** (`Car`, `Bike`, `Airplane`, `Boat`).
3. **Destinations (1..N):** Add any number of destinations with optional **small pinned photos**. Each leg defaults to the first-selected vehicle and can be overridden individually.
4. **Return to Source (Optional):** Single toggle at the end appends a closing leg back to `Source` (defaults to first-selected vehicle, still changeable).
5. **Preview & Export:** Smooth moving vehicle animation, crisp pinned photos, zero watermarks.

---

## 2. Zero-Backend Architecture

```mermaid
flowchart TD
    GHP["GitHub Pages (Free Static Hosting)"] --> App["User Browser (100% Client-Side SPA)"]
    App --> Core["src/core (OOP Models, Validators, Interfaces)"]
    App --> Utils["src/utils (Geo, Math, Debounce, File, Logger)"]
    App --> Config["src/config (Constants, Vehicle Meta, Tile URLs)"]
    App --> Services["Future: src/services (Geocoder, Router, MapLibre, Exporter)"]
    Services --> FreeAPIs["Free CORS APIs (OpenFreeMap, EOX, AWS DEM, Photon, OSRM)"]
```

---

## 3. Branching & Release Workflow

| Branch | Purpose |
| :--- | :--- |
| `main` | Stable reviewed branch — all feature branches merge here after user approval. |
| `feature/<step-name>` | Isolated branch per development step for review before merge. |
| `release` | Updated from `main` when publishing to GitHub Pages. |

---

## 4. Folder Structure (Clean OOP + SE)

```text
journeyMap/
├── docs/
│   └── ARCHITECTURE.md          # Living doc (record table before index)
├── src/
│   ├── config/                  # Centralized constants & presets
│   │   ├── appConfig.ts
│   │   ├── vehicleConfig.ts
│   │   └── index.ts
│   ├── core/                    # Pure OOP domain layer (zero React imports)
│   │   ├── enums.ts             # VehicleType, OutputMode, StopRole, AspectRatio
│   │   ├── errors/AppError.ts   # Typed domain error hierarchy
│   │   ├── interfaces/index.ts  # Contracts (IGeocoder, IRouteProvider, IExporter, ...)
│   │   ├── models/              # GeoCoordinate, PhotoAsset, Stop, RouteLeg, Journey
│   │   ├── validators/          # JourneyValidator
│   │   └── index.ts
│   ├── utils/                   # Stateless reusable helpers
│   │   ├── mathUtils.ts         # clamp, lerp, deg/rad, easing, longitude normalization
│   │   ├── geoUtils.ts          # Haversine, bearing, antimeridian-safe slerp arc
│   │   ├── debounce.ts          # API rate-limit helper
│   │   ├── fileUtils.ts         # ID generation, byte formatter, blob download
│   │   ├── logger.ts            # Structured scoped Logger class
│   │   └── index.ts
│   ├── services/                # Concrete OOP implementations of core interfaces
│   │   ├── geocoding/           # PhotonGeocoderService (cached, debounced)
│   │   ├── routing/             # OsrmRouteService + GeodesicRouteService fallback
│   │   ├── media/               # PhotoThumbnailProcessor (auto-compress <= 256px)
│   │   ├── storage/             # Generic LocalStorageRepository<T>
│   │   ├── theme/               # ThemeService (Light Studio / Dark Cinematic)
│   │   └── index.ts
│   ├── styles/theme.css         # CSS variable design system (light + dark themes)
│   ├── components/              # Thin reusable UI components
│   │   ├── common/              # ThemeToggle, StepGuideBar, VehicleSelector
│   │   └── builder/             # PlaceSearchInput, PhotoPinUploader, StopCard, RoutePreviewPanel
│   ├── pages/                   # Thin layout pages
│   │   ├── HomePage.tsx         # 3-step guide + Image / Video cards
│   │   └── BuilderPage.tsx      # Source, Destinations, Photos, Return toggle, Preview
│   ├── App.tsx                  # Navigation, Theme & auto-save draft orchestration
│   ├── main.tsx
│   └── vite-env.d.ts
└── tests/
    ├── core.test.ts             # 15 domain & edge-case tests
    ├── geoUtils.test.ts         # 5 math & geodesic tests
    └── services.test.ts         # 7 service, cache, fallback & theme tests
```

> **Rule:** Keep React pages and components thin. Put business logic, validation, math, APIs, map control, and export pipelines inside typed classes and pure utilities.

---

## 5. Core OOP Domain Model

```mermaid
classDiagram
    class Journey {
        +outputMode: OutputMode
        +defaultVehicle: VehicleType
        +returnToSource: boolean
        +source: Stop | null
        +destinations: Stop[]
        +legs: RouteLeg[]
        +setSource(stop, defaultVehicle?)
        +setDefaultVehicle(vehicle)
        +addDestination(stop, vehicleOverride?)
        +removeDestination(stopId)
        +reorderDestinations(from, to)
        +setLegVehicle(legId, vehicle)
        +resetLegVehicleToDefault(legId)
        +setReturnToSource(enabled, returnVehicleOverride?)
        +rebuildLegs()
    }
    class Stop {
        +id: string
        +label: string
        +role: StopRole
        +coordinate: GeoCoordinate
        +photo: PhotoAsset | null
    }
    class RouteLeg {
        +fromStopId: string
        +toStopId: string
        +vehicle: VehicleType
        +isVehicleOverridden: boolean
        +isReturnLeg: boolean
        +distanceKm: number
        +geometry: GeoCoordinate[]
    }
    Journey *-- "0..1" Stop : source
    Journey *-- "*" Stop : destinations
    Journey *-- "*" RouteLeg : legs
```

- **Default Vehicle Policy:** Changing `defaultVehicle` updates every leg where `isVehicleOverridden === false`. Legs manually customized by the user keep their chosen vehicle.
- **Idempotent Return Leg:** `Journey.rebuildLegs()` regenerates legs deterministically from `[source, ...destinations, ...(returnToSource ? [source] : [])]` so toggling `returnToSource` ON/OFF never creates duplicate legs.

---

## 6. Edge-Case Rules & Test Coverage

All rules below are verified automatically by `npm test`:

1. Blank or whitespace-only source/destination names are rejected.
2. Non-finite or out-of-range coordinates (`lat` outside `-90..90`, `lng` outside `-180..180`) are rejected.
3. Unknown/unsupported vehicles are rejected (`car`, `bike`, `airplane`, `boat` only).
4. Adding a destination before setting `source` is blocked.
5. Consecutive duplicate stops (`< 10 m` apart) are blocked.
6. Enabling `returnToSource` with 0 destinations is safely ignored.
7. Toggling `returnToSource` ON → OFF → ON is idempotent (exactly 1 return leg).
8. Deleting the last destination auto-disables `returnToSource` (no dangling leg).
9. Updating `defaultVehicle` affects only non-overridden legs; overridden legs persist until reset.
10. Reordering or deleting middle destinations cleanly rebuilds leg links.
11. Selecting `car`/`bike` for `> 2,000 km` triggers a friendly non-blocking warning.
12. Trans-Pacific routes (e.g., Tokyo → San Francisco) interpolate the shortest arc across ±180°.
13. Full `toJSON()` / `fromJSON()` serialization preserves photos, overrides, and return legs.
14. Photos validate MIME type (`jpeg`, `png`, `webp`), non-empty size, `<= 10 MB` upload cap, and valid data URLs.
15. Video export requires `>= 1` destination; Image export allows a single Source pin.

---

## 7. External Free Services (No API Keys)

| Purpose | Service | Why |
| :--- | :--- | :--- |
| Vector Map Styles | OpenFreeMap (`tiles.openfreemap.org`) | Free, CORS-safe, no API key |
| Satellite Imagery | EOX Sentinel-2 Cloudless (`tiles.maps.eox.at`) | Free, CORS-safe for canvas export |
| 3D Terrain DEM | AWS S3 Mapzen Terrarium (`elevation-tiles-prod`) | Free Open Data, CORS-safe (`encoding: 'terrarium'`) |
| Geocoding Search | Photon (`photon.komoot.io`) | Free, CORS-safe, typo-tolerant autocomplete |
| Road Routing | OSRM (`router.project-osrm.org`) | Free with geodesic arc fallback |

---

## 8. Commands

```bash
npm install        # Install dependencies
npm run dev        # Start local dev server
npm run typecheck  # Strict TypeScript check
npm test           # Run Vitest unit & edge-case tests
npm run build      # Typecheck + production build
```

---

## 9. Planned Next Feature — Whole-Year Journey Recap Reel

- **Input:** Google Maps Timeline / Location History JSON import (parsed 100% locally in browser — zero upload)
- **Timeline:** Month-by-month animated montage (`Jan → Dec`) with smooth camera pans between trips
- **Stats Overlay:** Ticking year distance, cities visited, countries/states badge, and Polaroid photo highlights
- **Export:** Vertical `9:16` MP4 Reel ready for Instagram / YouTube Shorts (zero watermarks)
