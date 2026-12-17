# Season Journey

A portrait mobile web game. Pick a date, roll a small chrome rover through a season forest, collect glowing shapes, and arrive at your Date Tree. The season comes from the date: Mar–May spring, Jun–Aug summer, Sep–Nov autumn, Dec–Feb winter. The default date, 31 Dec 2027, shows winter.

Built with Vite, TypeScript, plain Three.js (`WebGLRenderer`), pmndrs `postprocessing`, and Blender-generated assets. HUD and sheets are real DOM.

## Requirements

- Node.js 20.19+ (tested on 26.14.0) and npm
- Python 3 (only to re-fetch Poly Haven sources)
- Blender 5.x (tested on 5.3.0; the brief asks for 5.2 LTS) — only to regenerate assets
- A browser with WebGL 2; Playwright Chromium for the QA scripts

## Commands

```bash
npm install                 # install dependencies
npm run dev                 # Vite dev server at http://127.0.0.1:5173
npm run build               # type-check (tsc --noEmit) and build into dist/
npm run preview             # serve dist/ at http://127.0.0.1:4173
npm run typecheck           # tsc --noEmit only

# QA (preview server must run for qa:run / qa:flow; dev server for qa:contact)
npm run qa:run -- --url http://127.0.0.1:4173 --out docs/proof/p3-run.png
npm run qa:flow             # end-to-end loop: date, reminders, skip, look-around, pause, sheets
npm run qa:contact          # asset contact sheet (needs npm run dev)
npm run qa:p0               # original P0 blank-scene gate
```

### Rebuild assets from scratch

```bash
python tools/fetch_polyhaven.py --res 1k          # HDRIs + textures into assets_raw/ (gitignored)
python tools/make_leaf_atlas.py                   # leaf atlas -> public/assets/common/leaf_atlas.png
blender -b --factory-startup -P tools/blender_rover.py
blender -b --factory-startup -P tools/blender_collectibles.py
blender -b --factory-startup -P tools/blender_props.py
blender -b --factory-startup -P tools/blender_groundcover.py
blender -b --factory-startup -P tools/blender_trees.py
bash tools/optimize_assets.sh                     # glTF-Transform -> public/assets/
```

## Controls

- **Auto-forward**: the rover rolls down the trail by itself.
- **Steer**: drag left/right on the scene, or use `←`/`→` (or `A`/`D`).
- **Pause / Resume**: bottom button or `Space`.
- **Skip**: jump to the Date Tree.
- **Agenda**: add, edit and delete reminders for the current date (saved in `localStorage`).
- **Back** (top-left): date sheet with a date input, quick picks and the season legend.
- **Menu** (top-right): graphics quality (Auto / Low / High), credits, current season.
- **Look Around** (destination): tap to enable, drag to orbit. Yaw is clamped to ±110°, pitch to −10°…35°. Tap again to reset. `L` toggles it.

## URL parameters (QA deep links)

| Parameter | Example | Effect |
| --- | --- | --- |
| `date` | `?date=2027-10-15` | Start on this date (season follows the month). |
| `season` | `?season=spring` | Start on a sample date for that season. |
| `s` | `?s=40` | Start this far along the trail (metres). |
| `jump` | `?jump=destination` | Start at the Date Tree. |
| `look` | `?look=55,12` | Destination orbit yaw/pitch in degrees. |
| `quality` | `?quality=low` | Force a quality tier (`auto`, `low`, `high`). |

The debug handle is `window.__SEASON_JOURNEY__ = { phase, game }` with `game.getState()`, `game.getStats()`, `game.setDate(iso)`, `game.setS(n)`, `game.jumpToDestination()`, `game.setLook(yaw, pitch)`, `game.setQuality(setting)`.

## Structure

```
index.html        HUD, loading/error overlays, date/agenda/menu sheets
src/core/         Game loop, camera, input, quality tiers, asset loading (assets.ts)
src/world/        path + scatter, ChunkedWorld (recycled 40 m chunks), Destination, Sky, Atmosphere, Water, materials
src/entities/     Rover, Collectibles
src/fx/           Post pipeline, Particles (petals/pollen/leaves/snow, fireflies, sun shafts), canvas textures
src/ui/           AppUI (DOM HUD, sheets, tags, reminders CRUD), ReminderStore
src/seasons/      config.ts — the single source of truth for seasons and the month → season mapping
tools/            fetch, Blender scripts, optimisation, QA scripts, contact sheet
public/assets/    optimised GLBs, textures, HDRIs, leaf atlas
public/fonts/     Manrope variable font + OFL licence
docs/             phase reports and gate proofs (docs/proof/)
refs/             concept art
```

## Seasons

The month → season mapping lives only in `src/seasons/config.ts` (`SEASON_BY_MONTH`, `seasonForDate`). Each season is one typed `SeasonConfig`: HDRI, sun, fog, sky, ground/path textures, tree set, scatter, particles, water, snow, grade, vignette. Only the active season is loaded; switching disposes its GPU resources.

## Budgets and quality tiers

- Draw calls ≤ 150, visible triangles ≤ 800k, DPR ≤ 1.5 (low tier renders at 0.78×).
- Auto quality samples frame times; if the median frame time stays above 24 ms after ~1.6 s it switches to the low tier (lower pixel ratio, 1024 shadow map, no leaf shadows, no DOF, fewer sun shafts).
- First load per season: shared assets ≈ 9.7 MB + one season ≈ 2.2–3.2 MB, under the 25 MB budget.

See [`docs/P6_REPORT.md`](docs/P6_REPORT.md) for measured numbers and [`ASSETS.md`](ASSETS.md) for asset sources and licences.
