# Phase 2 report — assets

Date: 18 December 2026

## Pipeline

1. `python tools/fetch_polyhaven.py --res 1k` — 4 HDRIs and 5 PBR texture sets (diffuse, normal, ARM) into `assets_raw/` (gitignored).
2. `python tools/make_leaf_atlas.py` — 4×2 greyscale RGBA leaf atlas (maple, oval, blossom, needle sprig / grass, wildflowers, single leaf, fern), 251 KB.
3. Headless Blender 5.3.0 scripts generate every model: rover, collectibles, props (hanging tag + lantern), ground cover, mountains, and 17 trees × LOD0/LOD1 (maple, blossom, fresh broadleaf, oak, pine, fir, bare winter, 4 hero trees).
4. `bash tools/optimize_assets.sh` — glTF-Transform `optimize --compress meshopt --texture-compress webp --simplify false --join false --palette false --prune false --prune-attributes false`. `--prune false --prune-attributes false` is required: otherwise glTF-Transform drops `TEXCOORD_0` because the placeholder materials have no textures, and every alpha card samples UV (0,0).

## Gate: contact sheet + triangle/size table

- Contact sheet: [`docs/proof/p2-contact-sheet.png`](proof/p2-contact-sheet.png) — rendered from the shipped optimised GLBs in headed Chromium (`node tools/qa_contact.mjs`, needs `npm run dev`). Opened and checked.
- Table: [`docs/proof/p2-assets.json`](proof/p2-assets.json).

| Asset | Triangles | Size |
| --- | ---: | ---: |
| rover | 6,664 | 62.7 KB |
| collectibles | 1,268 | 14.4 KB |
| props (tags + lantern) | 1,344 | 30.3 KB |
| groundcover | 516 | 15.1 KB |
| mountains | 1,800 | 52.7 KB |
| maple_a / maple_b / maple_c | 6,214 / 7,172 / 4,934 | 121.5 / 139.6 / 99.0 KB |
| hero_maple | 31,620 | 600.0 KB |
| blossom_a / blossom_b / fresh_a | 6,452 / 6,980 / 5,758 | 126.0 / 136.0 / 109.9 KB |
| hero_cherry | 31,280 | 597.2 KB |
| oak_a / oak_b / pine_a | 7,932 / 6,810 / 6,556 | 153.6 / 132.2 / 123.1 KB |
| hero_oak | 38,588 | 738.1 KB |
| fir_a / fir_b | 7,726 / 6,090 | 144.0 / 114.0 KB |
| bare_a / bare_b | 1,712 / 1,690 | 26.7 / 26.5 KB |
| hero_winter | 7,120 | 101.3 KB |

Budget check: non-hero LOD0 ≤ 25k tris (max 7,932), hero trees ≤ 120k (max 38,588), rover ≤ 8k (6,664), rocks ≤ 1.5k (largest 320). LOD1 files ship beside every LOD0 (16–26% of the cards, larger cards).

Shipped size: common 9.7 MB, autumn 3.0 MB, spring 3.0 MB, summer 3.2 MB, winter 2.2 MB. First load = common + one season ≈ 12–13 MB, under the 25 MB budget.

## Notes

- Blender is 5.3.0, not the 5.2 LTS named in the brief. Scripts use stable `bpy` APIs only.
- Leaf cards are alpha-tested `MeshStandardMaterial` tinted per season from the atlas; no alpha blending for foliage.
- Snow is a shader blend by world normal (no duplicate winter models).
