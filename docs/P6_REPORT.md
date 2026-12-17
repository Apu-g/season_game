# Phase 6 report — performance and polish

Date: 18 December 2026

## Measured on the test machine

Browser: headed Playwright Chromium 160 at 540×960, DPR 1, ANGLE OpenGL on **Intel Raptor Lake-S UHD Graphics** (the iGPU chosen by Chromium; the RTX 3050 was not selected). No software rendering. Numbers come from `renderer.info` (auto-reset disabled, reset once per frame before the post pipeline) via `game.getStats()`.

| Scene | Draw calls | Triangles | FPS | Tier | Render buffer |
| --- | ---: | ---: | ---: | --- | --- |
| Autumn run (`p3-run`) | 65 | 157,958 | 35.1 | low (auto) | 421×748 |
| Autumn destination (`p4-tree`) | 126 | 233,760 | 24.3 | low (auto) | 421×748 |
| Autumn destination, look −70°/18° (`p6-look`) | 126 | 233,760 | 24.3 | low (auto) | 421×748 |
| Winter run (`p5-winter`) | 58 | 171,836 | 31.1 | low (auto) | 421×748 |
| Winter destination (`p5-winter-tree`) | 121 | 185,690 | 36.0 | low (auto) | 421×748 |
| Spring run (`p5-spring`) | 83 | 227,045 | 50.2 | high | 540×960 |
| Summer run (`p5-summer`) | 64 | 178,822 | 32.3 | low (auto) | 421×748 |

Budgets: draw calls ≤ 150 (max 126), triangles ≤ 800k (max 234k), DPR ≤ 1.5 (high = 1.0 at DPR 1; low = 0.78). All met.

**Not met on this machine:** 60 fps laptop / 30+ fps mid Android. The Intel UHD iGPU reaches 24–50 fps. The autumn destination is the heaviest scene (hero maple canopy overdraw + stream/waterfall + 126 draw calls). The RTX 3050 was not exercised by the headed browser, so a 60 fps claim on the laptop dGPU is unverified.

## Bundle and load

| Item | Size |
| --- | --- |
| JS bundle | 932.5 KB raw / 274.6 KB gzip |
| CSS bundle | 14.9 KB raw / 4.1 KB gzip |
| HTML | 17.8 KB raw / 4.0 KB gzip |
| Common assets | 9.7 MB |
| One season (HDRI + trees) | 2.2–3.2 MB |
| First load per season | ≈ 12–13 MB (budget 25 MB) |

## Quality tiers

- `Auto` (default): starts high, samples frame times; if the median stays above 24 ms after 1.6 s it switches to low.
- Low: pixel ratio ×0.78 (capped at 1.0), 1024 shadow map, no leaf-card shadows, DOF pass removed from the composer, only 3 sun shafts, fewer particles.
- High: pixel ratio up to 1.5, 2048 shadow map, leaf shadows, DOF on fine-pointer desktops, 7 sun shafts.
- Manual override in the Menu sheet or `?quality=low|high|auto`.

## Polish in this phase

- Removed Three.js deprecation warnings: `HDRLoader` replaces `RGBELoader`; `PCFShadowMap` replaces the removed `PCFSoftShadowMap`.
- Vite chunk-size warning limit raised to 1000 kB (Three.js + postprocessing is ~932 kB raw).
- Contact sheet, flow test and QA scripts added to `package.json` (`qa:run`, `qa:flow`, `qa:contact`).
- README and ASSETS.md written.

## Known gaps

- 60 fps on the laptop dGPU and 30+ fps on a mid-range Android phone were not measured; only the Intel iGPU numbers above exist.
- KTX2 textures were not adopted: KTX-Software is not installed on this machine.
- Impostor billboards (8-angle) were not baked; far trees use LOD1 meshes and fog.
- The greybox phase (P1) was not built as a separate primitive-only scene; the loop was verified on the final build with `tools/qa_flow.mjs` (31/31 checks).
