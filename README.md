# journeyMap

Turn your trips into **shareable animated map videos, editorial travel posters, and multi-trip Year Recap Reels** — **100% free, directly in your browser, no watermarks, no API keys**.

## Features

- **Map Image Poster:** Crisp MapLibre v5 street/satellite maps, real road paths, non-overlapping square Polaroid photos, centered title pill, and route summary strip.
- **Animated Trip Video (MP4):** Car, bike, airplane, or boat moving smoothly along real OSRM roads with damped leg-by-leg camera, Polaroid arrival pop-ins, optional Return to Source, and smooth full-map outro zoom-out.
- **Year Recap Reel:** Add Trip 1, Trip 2, Trip 3... with optional Months and distinct colors. Animates each trip one by one, then unzooms to show your complete multi-trip map with color legend.
- **Light & Dark Studio Themes** with automatic local draft saving.

## Documentation

- [Architecture, Change Record Table & Edge-Case Matrix](docs/ARCHITECTURE.md)

## Local Development

```bash
npm install
npm run dev        # Start dev server
npm run typecheck  # Strict TypeScript check
npm test           # Run Vitest unit & edge-case tests
npm run build      # Build static bundle (dist/)
```

## Deploy Free to GitHub Pages

1. Merge your changes into `main`.
2. In GitHub repo **Settings → Pages → Build and deployment → Source**, choose **GitHub Actions**.
3. Create/push the **`release`** branch from `main`:
   ```bash
   git checkout -B release main
   git push -u origin release
   ```
4. `.github/workflows/deploy.yml` automatically runs `typecheck`, `test`, `build`, and publishes your site live for free!
