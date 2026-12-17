# Phase 3 report — autumn run scene

Date: 18 December 2026

Gate screenshot: [`docs/proof/p3-run.png`](proof/p3-run.png) (540×960, headed Chromium on the Intel UHD iGPU, `?date=2027-10-15&s=40`). Reference: `refs/autumn_run.png`.

## Visual QA rounds (max 4)

### Round 1 — first render

Five biggest differences vs the reference:

1. **No foliage at all** — trees were bare poles. Cause: glTF-Transform had pruned `TEXCOORD_0`, so alpha cards sampled UV (0,0). Fix: `--prune false --prune-attributes false` in `tools/optimize_assets.sh`, re-optimised.
2. **Wrong scale** — collectibles and ground cover were giant or missing. Cause: Meshopt-quantized GLBs keep size/offset on the node; raw geometry is ±1. Fix: `bakeMeshGeometry()` bakes the node matrix into float attributes for trees, ground cover and collectibles.
3. **Camera too close and low** — path filled the screen, rover too large. Fix: camera moved back to 6 m behind / 2.25 m high, path narrowed from 4.5 m to 3.5 m, steering range narrowed to ±1.15 m.
4. **Flat front lighting, washed-out ochre fog** — sun was behind the camera. Fix: sun direction moved to the front-left (backlit), fog density 0.018 → 0.0125, deeper ground/path tints, stronger grade (contrast 0.11, saturation 0.14).
5. **Sparse canopy and oversized falling leaves** — leaf cards were small and clustered at branch tips; particle sprites were 0.24 m. Fix: leaf counts ×1.65, card size ×1.3, wider leaf cloud; particle size 0.125 m, brighter colours, `toneMapped: false`.

### Round 2 — after fixes

Remaining differences and fixes applied:

1. **Ground cover too sparse** — autumn grass 28 → 46, ferns 8 → 18, rocks 6 → 9, leaf litter 62 → 110 per chunk.
2. **Rover trail too bright and wide** — trail plane 1.05 → 0.72 m, opacity lowered, underglow 2.7 → 2.1 m.
3. **Collectibles slightly large** — scales reduced ~12%.
4. **Hero trees too heavy on the iGPU** — hero leaf multiplier 1.25 → 0.95; auto quality now drops to low after 1.6 s (median frame > 24 ms).

### Round 3 — final

Gate screenshot `p3-run.png` opened and checked. Composition now matches the reference: canopy arch over the trail, warm backlit haze, cobblestone path with wet spots and leaf litter, chrome rover with teal pods/underglow/trail, collectibles ahead, HUD with counter, biome and progress bar.

## Remaining differences (reported, not fixed)

- Leaf cards read as stylised cut-outs up close; the reference has denser, smaller leaves and softer bokeh.
- The reference has a stronger single sun shaft through the canopy; our additive shafts are subtle and partly hidden by foliage.
- Ground is flatter than the reference (no real terrain relief beside the path beyond gentle swells).
- Distant trees fade into fog earlier than the reference's layered far canopy.
- Frame rate on the test machine's Intel UHD iGPU is 35 fps on the low tier (see P6); the reference is concept art, not a performance target.

## Gate numbers

Draw calls 65, triangles 157,958, 0 console errors, 0 page errors, 0 failed requests. Report: [`docs/proof/p3-run-report.json`](proof/p3-run-report.json).
