# MASTER PROMPT: Season Journey (Blender + Three.js)

You are lead graphics engineer and technical artist. Build a working, good-looking, portrait mobile web game. Read this whole file, then work ONE PHASE AT A TIME. Stop at each gate, show proof (screenshot + numbers), wait for "next".

## 0. Ground rules
- Read every installed skill that applies (frontend design, 3D, testing) before the phase that uses it. Missing skill: continue.
- Never invent an asset ID, API or package option. Verify with the Poly Haven API, `--help`, installed type definitions or official docs.
- Never claim "done" without running it. Every phase ends with `npm run build` passing, zero console errors, and a screenshot you have actually opened and looked at.
- Commit after each gate.
- All assets CC0 or permissive. Log source + license in `ASSETS.md`. Check the license of any tool before shipping its output or textures.

## 1. The game
Refs: `refs/autumn_run.png` (run), `refs/autumn_tree.png` (destination). Open both first. They are concept art: match composition, light, colour and mood; text and UI must be real DOM, not painted.

Loop: pick a date -> rover rolls down a season forest path -> collect pink rings, gold octahedrons, cyan crystals -> arrive at the Date Tree -> hanging tags show plans/reminders for that date -> look around.

- Rover: chrome sphere, panel seams, two side pods with teal light rings, teal underglow and trail. Body rolls, pods stay level.
- Controls: auto-forward; drag or arrow keys to steer within path. Pause, Skip (jump to destination), Agenda.
- Destination: huge hero tree, glowing ring at roots, 4 hanging tags (Reflect & Plan, Year-End Review, Gratitude List, Goals <year+1>), lantern signpost, curved stone path, stream, waterfall, mountain.
- Look Around: drag to orbit, clamped yaw +-110 deg, pitch -10..35 deg, so unbuilt areas never show.
- HUD: back, date header ("Fri, 31 Dec 2027", "N reminders · season"), menu, collected counter + biome + progress bar, bottom buttons. Destination adds "Reached destination" pill and Date Tree card. Dark frosted glass, mint accent #7CF5C8, safe-area insets, 48px touch targets.
- Reminders: localStorage, add/edit/delete in Agenda sheet.
- Season comes from the date. Default: Mar-May spring, Jun-Aug summer, Sep-Nov autumn, Dec-Feb winter. Keep the mapping in one config file. (The mockup shows autumn art on 31 Dec; the code must show winter for that date.)

## 2. Stack
- Vite + TypeScript + plain Three.js. `WebGLRenderer` (stable, well documented) + `postprocessing` (pmndrs). HUD in HTML/CSS.
- Latest Three.js is r187, but first check `npm view postprocessing peerDependencies` and pin the newest `three` it supports.
- Blender 5.2 LTS, driven by headless scripts (`blender -b -P tools/x.py`) so every asset is reproducible. Use MCP for Blender only for look-dev and inspection.
- glTF-Transform CLI for compression.

```
src/{core,world,entities,ui,seasons,fx}/
tools/            fetch + Blender scripts
assets_raw/       downloads (gitignored)
public/assets/<season>/   optimised GLB, textures, HDRI
```

## 3. Assets
### 3.1 Poly Haven
Run `python tools/fetch_polyhaven.py` (manifest: `tools/manifest.json`). It validates IDs live and suggests matches for bad ones. Find more with `python tools/fetch_polyhaven.py --search models fern`. Credit "Assets from Poly Haven" in the menu.

### 3.2 Gaps Poly Haven does not fill
- Maple, cherry blossom, summer broadleaf, bare winter trees: generate. Try SeedThree (github.com/SkyeShark/SeedThree, has Red Maple + GLB export) or EZ-Tree (github.com/dgreenheck/ez-tree). Check licenses, especially leaf textures. Fallback: Blender Geometry Nodes branches + alpha leaf cards. ambientCG LeafSet atlases are CC0.
- Rover, collectibles, hanging tags, lantern post: model in Blender.
- Mountains: low-poly mesh with rock texture behind fog. Waterfall and stream: scrolling normal/alpha shaders.

### 3.3 Optimisation (mandatory)
Poly Haven trees run from ~150k to millions of triangles. Never ship them raw.
- Foliage: do NOT blanket-decimate. Remove a fraction of leaf cards and enlarge the rest. Decimate only trunks and rocks.
- LODs: LOD0 (<= 25k tris, near path), LOD1 (<= 6k), impostor billboards baked from 8 angles (far).
- Hero tree <= 120k tris. Rover <= 8k. Rock <= 1.5k.
- `InstancedMesh` for trees, grass, leaves, rocks. Alpha test, not alpha blend, for foliage.
- Bake AO; pack occlusion/roughness/metal into one texture.
- Textures 1K default, 2K only for hero tree, path, rover.
- `gltf-transform optimize in.glb out.glb --compress meshopt --texture-compress webp --simplify false`. In Phase 6 switch to KTX2 if KTX-Software is installed.

## 4. Look (this is where realism comes from)
In priority order:
1. HDRI for image-based light + one warm low sun matching its direction.
2. ACES or AgX tone mapping, correct colour spaces (sRGB albedo, linear data maps).
3. Exponential height fog, warm near, cool far.
4. One shadow map that follows the rover; contact blobs elsewhere.
5. Dense layered framing: foreground ferns and rocks, mid trunks, far canopy, sky.
6. Path: PBR cobblestone with normal map, wet-spot roughness, scattered leaf instances.
7. Wind in the vertex shader; falling particles.
8. Bloom (emissives only), god rays (cheap additive planes on low tier), vignette, gentle colour grade, SMAA, slight depth of field on desktop only.

## 5. Seasons = data, not four games
One scene system; each season is a typed config: HDRI, sun colour/angle, fog, ground + path textures, tree set, ground cover, particles, water, ambience, accent.

| | Spring | Summer | Autumn | Winter |
|---|---|---|---|---|
| Trees | cherry blossom, fresh broadleaf | full green canopy, pine | red/orange maple | snowy fir/pine, bare branches |
| Ground | new grass, flowers | tall grass, ferns | leaf litter, moss rocks | snow with path showing through |
| Air | petals, butterflies | pollen, fireflies at dusk | falling leaves | snowfall |
| Light | soft, pink-white morning | high, bright, warm | golden shafts | low, pale blue, warm lantern |
| Water | full stream | clear stream | misty falls | frozen edges |

Winter snow: shader blend by world-space normal.y, so no duplicate models. Load only the active season; dispose GPU resources on switch.

## 6. Budgets
- 60 fps laptop, 30+ fps mid-range Android.
- Draw calls <= 150, visible triangles <= 800k, DPR capped at 1.5.
- First load <= 25 MB per season, with a progress bar.
- Quality tiers (low/high) chosen from measured frame time.
- Path is endless via recycled 40 m chunks with a seeded scatter.

## 7. Phases and gates
- P0 Setup: detect OS, GPU, Blender, Node, Python; report. Scaffold. Gate: blank scene builds.
- P1 Greybox: full loop with primitives, HUD, date -> season, reminders, collect, arrive, look around. Gate: playable start to end.
- P2 Autumn assets: fetch, generate, optimise. Gate: contact-sheet render of every asset + triangle/size table.
- P3 Autumn run scene. Gate: screenshot side by side with `refs/autumn_run.png`.
- P4 Autumn destination. Gate: same against `refs/autumn_tree.png`.
- P5 Winter, then spring, then summer. Gate: one screenshot each.
- P6 Performance + polish. Gate: fps, draw calls, triangles, bundle size from `renderer.info` on a real device.

## 8. Visual QA loop (P3 onward)
Screenshot with Playwright at 540x960 on the real GPU (run headed; software rendering misleads). Compare to the ref. List the 5 biggest differences (light, density, scale, colour, composition), fix, repeat. Max 4 rounds, then report what still differs and why. For spring/summer/winter use the refs in `refs/` if present, else section 5.

## 9. Done means
Fresh clone -> `npm install` -> fetch -> build assets -> `npm run dev` works; all four seasons reachable by date; README lists commands; no placeholder geometry visible.

Start with P0 now.
