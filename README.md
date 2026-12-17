# Season Journey

A portrait mobile web game. Pick a date, roll a small chrome rover through a season forest, collect glowing shapes, and arrive at your Date Tree.

**Status:** Phase 0 (setup). The repository currently renders a blank WebGL scene.

## Requirements

- Node.js 20.19+ (tested on 26.14.0) and npm
- Python 3 (for the Poly Haven fetch script in Phase 2+)
- Blender 5.2 LTS (tested on 5.3.0) for asset scripts
- A browser with WebGL 2 for the game; Playwright Chromium for the visual QA scripts

## Commands

```bash
npm install          # install dependencies
npm run dev          # start Vite at http://127.0.0.1:5173
npm run build        # type-check and build into dist/
npm run preview      # serve the built app at http://127.0.0.1:4173
npm run qa:p0        # P0 gate: headed Chromium screenshot + GPU report (preview must run)
```

For the P0 gate, run `npm run preview` in one terminal, then `npm run qa:p0` in another. The gate writes `docs/proof/p0.png` and `docs/proof/p0-report.json`.

Poly Haven fetching and Blender asset scripts arrive with the asset phase.

## Structure

```
src/core/        renderer bootstrap and shared engine code
src/world/       forest, path, water, sky and scatter systems
src/entities/    rover, collectibles and destination props
src/ui/          HUD, sheets and date controls
src/seasons/     typed season configs and the date-to-season mapping
src/fx/          particles, wind, post-processing and water shaders
tools/           fetch, Blender, optimisation and QA scripts
public/assets/   optimised per-season GLBs, textures and HDRIs
assets_raw/      raw downloads (gitignored)
docs/            phase reports and gate screenshots
refs/            concept art
```

## Pins

`postprocessing@6.39.6` declares `three >= 0.168.0 < 0.188.0`, so the newest supported Three.js is pinned at `0.187.0`. Vite is pinned at `8.4.4` and TypeScript at `7.0.2`.

See [docs/P0_REPORT.md](docs/P0_REPORT.md) for the machine report and gate results.
