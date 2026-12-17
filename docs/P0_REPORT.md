# Phase 0 report — setup

Date: 17 December 2026

## Machine

| Item | Detected | Notes |
| --- | --- | --- |
| OS | Garuda Linux, Linux 7.3.7-2-garuda, x86_64 | Rolling release |
| CPU | 13th Gen Intel Core i5-13450HX, 16 threads | |
| Memory | 31 GiB RAM | 670 GiB free on `/home` |
| GPU 0 | Intel Raptor Lake-S UHD Graphics, `i915` driver | Used by headed Chromium for the gate |
| GPU 1 | NVIDIA GeForce RTX 3050 6 GB Laptop GPU, driver 620.85.02 | `nvidia` driver loaded |
| Display | Wayland session with XWayland (`DISPLAY=:0`) | Headed browser launched successfully |
| Node.js | 26.14.0 | Vite 8.4.4 requires `^20.19.0 \|\| >=22.12.0` |
| npm | 12.2.3 | |
| Python | 3.14.10 | |
| Blender | 5.3.0, build 2026-12-03 | **Mismatch:** the brief asks for 5.2 LTS. The glTF exporter is present. |
| Playwright | 1.66.0 | Chromium 160.0.8195.19 |
| glTF-Transform CLI | Not installed globally | npm latest is 4.5.1. Add with the asset phase. |
| KTX-Software | Not installed | Switch to KTX2 in Phase 6 only if installed. |

## Version pins

- `three@0.187.0` — newest release and the newest version inside `postprocessing`'s peer range.
- `postprocessing@6.39.6` — declares `three >= 0.168.0 < 0.188.0`.
- `vite@8.4.4`, `typescript@7.0.2`, `@types/three@0.187.0`, `playwright@1.66.0`.

## Scaffold

- Vite + TypeScript + plain Three.js with `WebGLRenderer`.
- Blank scene: dark clear colour, exponential fog, 45 degree camera, ACES filmic tone mapping, sRGB output, DPR capped at 1.5.
- Resize handling through `ResizeObserver`; WebGL context loss and restore handlers.
- Boot screen in real DOM: brand header, status line and a four-season marker strip.
- Folder layout created: `src/{core,world,entities,ui,seasons,fx}`, `tools/`, `assets_raw/` (ignored), `public/assets/{spring,summer,autumn,winter}`, `docs/proof/`.
- QA script `tools/qa_p0.mjs`: headed Chromium at 540x960, collects console errors, page errors, failed requests and GPU details.

## Gate: blank scene builds

Commands:

```bash
npm install
npm run build
npm run preview
npm run qa:p0
```

Results:

| Check | Result |
| --- | --- |
| `npm run build` | Pass, exit 0 (TypeScript check + Vite build) |
| JS bundle | 527.95 kB raw, 130.48 kB gzip |
| CSS bundle | 3.65 kB raw, 1.50 kB gzip |
| HTML | 2.62 kB raw, 1.03 kB gzip |
| Browser viewport | 540 x 960, DPR 1, drawing buffer 540 x 960 |
| WebGL | WebGL 2.0, ANGLE (Intel, Mesa Intel Graphics (RPL-S), OpenGL ES 3.2) |
| Console errors | 0 |
| Page errors | 0 |
| Failed requests | 0 |
| Scene ready | `true` |
| Draw calls / triangles / geometries / textures | 0 / 0 / 0 / 0 (blank scene) |

Screenshot: [`docs/proof/p0.png`](proof/p0.png) — opened and checked. It shows the boot screen with "Scene ready.", the four season markers and "Renderer live".

Raw QA data: [`docs/proof/p0-report.json`](proof/p0-report.json).

## Open items carried forward

- Blender is 5.3.0, not 5.2 LTS. Asset scripts will be tested on 5.3.0 and kept to stable `bpy` APIs.
- Chromium selected the Intel integrated GPU, not the RTX 3050. Both are real hardware; no software renderer (llvmpipe/SwiftShader) was used.
- Poly Haven downloads, Blender asset scripts and `gltf-transform` are installed or run in later phases.
- The JavaScript bundle warning is resolved by raising Vite's warning limit to 600 kB; Three.js alone is about 528 kB raw and the full game bundle will be re-measured in Phase 6.
