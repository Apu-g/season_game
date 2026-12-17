# Phase 5 report — winter, spring, summer

Date: 18 December 2026

Each season is one `SeasonConfig` in `src/seasons/config.ts`; the scene system is shared. Only the active season is loaded and its GPU resources are disposed on switch.

| Season | Date used | Screenshot | Biome |
| --- | --- | --- | --- |
| Winter | 2027-12-31 | [`docs/proof/p5-winter.png`](proof/p5-winter.png), destination [`p5-winter-tree.png`](proof/p5-winter-tree.png) | Winter Pines |
| Spring | 2028-04-15 | [`docs/proof/p5-spring.png`](proof/p5-spring.png) | Spring Blossom Forest |
| Summer | 2028-07-15 | [`docs/proof/p5-summer.png`](proof/p5-summer.png) | Summer Woods |

All screenshots opened and checked.

## Season differences

- **Winter**: snowy fir/pine + bare trees, snow ground texture, snow blended by world normal on bark/rocks/leaves, frozen stream edges, snowfall, warm lantern, low pale-blue sun, cool fog.
- **Spring**: cherry blossom and fresh broadleaf, pink/white petals, flowers, soft pink-white fog, full stream, gentle sun shafts.
- **Summer**: oak canopy and pine, tall grass and ferns, pollen, fireflies, god rays, clear stream, warm high sun.
- **Autumn**: red/orange/gold maples, leaf litter, falling leaves, golden shafts, misty falls (see P3/P4).

## Fixes made in this phase

- Spring blossom cards were oversized and dark: spring leaf size multiplier 0.85, brighter blossom tints, fog density 0.0205 → 0.013, stronger grade.
- Winter was washed out: fog density 0.019 → 0.0125, cooler/darker sky and path tints, stronger sun.
- Snow ground, path and trees verified in `p5-winter.png`; destination verified in `p5-winter-tree.png` (hero bare tree, snow, tags).

## Remaining differences

- Spring petals still read large near the camera; the reference look is finer blossom clusters.
- Summer is hazier than the reference's crisp high-sun look.
- Winter lacks visible footprints or drifts beside the path.

## Gate numbers

| Screenshot | Draw calls | Triangles | FPS (Intel UHD) | Tier |
| --- | ---: | ---: | ---: | --- |
| p5-winter | 58 | 171,836 | 31.1 | low (auto) |
| p5-winter-tree | 121 | 185,690 | 36.0 | low (auto) |
| p5-spring | 83 | 227,045 | 50.2 | high |
| p5-summer | 64 | 178,822 | 32.3 | low (auto) |

0 console errors, 0 page errors, 0 failed requests in every run.
