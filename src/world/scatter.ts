import type { SeasonConfig } from '../seasons/config';
import {
  CHUNK_LENGTH,
  DEST_PATH_POINTS,
  DEST_STREAM_POINTS,
  HERO_LOCAL,
  JOURNEY_LENGTH,
  distToPolyline,
  groundHeight,
  inDestinationClearing,
  mulberry32,
  pathX,
} from './path';

export interface TreeItem {
  species: number;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  jitter: number;
  fixed?: boolean;
}

export interface CoverItem {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  tiltX?: number;
  tiltZ?: number;
  variant?: number;
  color?: number;
}

export interface ChunkScatter {
  trees: TreeItem[];
  grass: CoverItem[];
  ferns: CoverItem[];
  flowers: CoverItem[];
  rocks: CoverItem[];
  litter: CoverItem[];
}

function weightedSpecies(config: SeasonConfig, r: number): number {
  let total = 0;
  for (const tree of config.trees) total += tree.weight;
  let pick = r * total;
  for (let i = 0; i < config.trees.length; i++) {
    pick -= config.trees[i]!.weight;
    if (pick <= 0) return i;
  }
  return config.trees.length - 1;
}

function pickScale(choice: SeasonConfig['trees'][number], r: number): number {
  return choice.scale[0] + (choice.scale[1] - choice.scale[0]) * r;
}

function pickColor(colors: string[], r: number): number {
  const hex = colors[Math.min(colors.length - 1, Math.floor(r * colors.length))] ?? '#ffffff';
  return parseInt(hex.replace('#', ''), 16);
}

/** Deterministic 40 m chunk scatter. Same seed -> same forest after recycling. */
export function buildChunkScatter(chunkIndex: number, config: SeasonConfig): ChunkScatter {
  const start = chunkIndex * CHUNK_LENGTH;
  const rng = mulberry32(0x5ea50a + chunkIndex * 7919);
  const out: ChunkScatter = { trees: [], grass: [], ferns: [], flowers: [], rocks: [], litter: [] };
  if (start >= JOURNEY_LENGTH - 2) return out;

  // ---- mid trunks, placed in loose pairs left/right of the trail ------------
  let attempts = 0;
  while (out.trees.length < 13 && attempts < 90) {
    attempts++;
    const s = start + 1.5 + rng() * (CHUNK_LENGTH - 3);
    if (s > JOURNEY_LENGTH - 2) continue;
    const side = rng() < 0.5 ? -1 : 1;
    const near = rng() < 0.42;
    const lateral = side * (near ? 3.7 + rng() * 1.9 : 5.6 + rng() * 12.5);
    const x = pathX(s) + lateral;
    const z = -s;
    if (inDestinationClearing(x, z, true)) continue;
    // keep a minimum spacing so trunks read clearly
    let tooClose = false;
    for (const t of out.trees) {
      if (Math.hypot(t.x - x, t.z - z) < 2.8) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    const species = weightedSpecies(config, rng());
    const choice = config.trees[species]!;
    out.trees.push({
      species,
      x,
      y: groundHeight(s, lateral) - 0.06,
      z,
      scale: pickScale(choice, rng()) * (near ? 1.02 : 1.0),
      rotY: rng() * Math.PI * 2,
      jitter: 0.86 + rng() * 0.26,
    });
  }

  // ---- ground cover ---------------------------------------------------------
  const scatter = config.scatter;
  const pushCover = (list: CoverItem[], s: number, lateral: number, scale: number, yLift = -0.02, extra?: Partial<CoverItem>) => {
    const x = pathX(s) + lateral;
    const z = -s;
    if (inDestinationClearing(x, z, false)) return;
    const onPath = Math.abs(lateral) < 1.7;
    list.push({
      x,
      y: onPath ? 0.0 : groundHeight(s, lateral) + yLift,
      z,
      scale,
      rotY: rng() * Math.PI * 2,
      ...extra,
    });
  };

  // grass tufts: the edge of the trail and the banks beyond it
  for (let i = 0; i < scatter.grass.count; i++) {
    const s = start + rng() * CHUNK_LENGTH;
    const edge = rng() < 0.5;
    const side = rng() < 0.5 ? -1 : 1;
    const lateral = side * (edge ? 1.95 + rng() * 1.5 : 3.3 + Math.pow(rng(), 1.4) * 8.9);
    pushCover(out.grass, s, lateral, 0.7 + rng() * 0.6, -0.03);
  }
  for (let i = 0; i < scatter.ferns.count; i++) {
    const s = start + rng() * CHUNK_LENGTH;
    const side = rng() < 0.5 ? -1 : 1;
    const lateral = side * (2.2 + Math.pow(rng(), 1.2) * 4.2);
    pushCover(out.ferns, s, lateral, 0.75 + rng() * 0.6, -0.02);
  }
  for (let i = 0; i < scatter.flowers.count; i++) {
    const s = start + rng() * CHUNK_LENGTH;
    const side = rng() < 0.5 ? -1 : 1;
    const lateral = side * (2.05 + Math.pow(rng(), 1.35) * 6.0);
    pushCover(out.flowers, s, lateral, 0.72 + rng() * 0.62, -0.02);
  }
  // rocks at the trail edge, in three sizes
  for (let i = 0; i < scatter.rocks; i++) {
    const s = start + rng() * CHUNK_LENGTH;
    const side = rng() < 0.5 ? -1 : 1;
    const big = rng() < 0.32;
    const lateral = side * (big ? 3.3 + rng() * 2.4 : 2.05 + rng() * 1.7);
    const variant = big ? 0 : rng() < 0.55 ? 1 : 2;
    const scale = variant === 0 ? 0.55 + rng() * 0.55 : variant === 1 ? 0.42 + rng() * 0.45 : 0.36 + rng() * 0.4;
    pushCover(out.rocks, s, lateral, scale, -0.06, { variant });
  }
  // leaf litter or petals: on the cobbles and spilling onto both banks
  for (let i = 0; i < scatter.leaves.count; i++) {
    const s = start + rng() * CHUNK_LENGTH;
    const side = rng() < 0.5 ? -1 : 1;
    const onPath = rng() < 0.52;
    const lateral = onPath ? (rng() * 2 - 1) * 1.58 : side * (1.85 + Math.pow(rng(), 1.4) * 5.8);
    const color = pickColor(scatter.leaves.colors, rng());
    const size = scatter.leaves.size * (0.75 + rng() * 0.65);
    const x = pathX(s) + lateral;
    const z = -s;
    if (inDestinationClearing(x, z, false)) continue;
    out.litter.push({
      x,
      z,
      y: onPath ? 0.058 : groundHeight(s, lateral) + 0.035,
      scale: size,
      rotY: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.25,
      tiltZ: (rng() - 0.5) * 0.25,
      color,
    });
  }

  return out;
}

/** Fixed forest ring and ground cover for the hero clearing (world coordinates). */
export function buildClearingScatter(config: SeasonConfig): ChunkScatter {
  const rng = mulberry32(0xde57a7);
  const out: ChunkScatter = { trees: [], grass: [], ferns: [], flowers: [], rocks: [], litter: [] };

  // Trees that frame the hero and fill the gap outside the visible clearing.
  const ring: Array<[number, number]> = [
    [-11.4, -14.0],
    [-14.6, -8.8],
    [-9.4, -18.3],
    [-15.0, -15.8],
    [-6.8, -22.8],
    [-18.2, -3.2],
    [11.9, -5.4],
    [14.8, -10.6],
    [11.0, -16.0],
    [15.6, -18.2],
    [7.0, -22.6],
    [19.2, -6.5],
    [-0.6, -25.4],
    [-20.0, -17.5],
    [21.0, -14.0],
  ];
  for (const [lx, lz] of ring) {
    const species = weightedSpecies(config, rng());
    const choice = config.trees[species]!;
    out.trees.push({
      species,
      x: lx,
      y: -0.08,
      z: -JOURNEY_LENGTH + lz,
      scale: pickScale(choice, rng()) * 1.04,
      rotY: rng() * Math.PI * 2,
      jitter: 0.88 + rng() * 0.22,
      fixed: true,
    });
  }

  // Destination-local coordinates share the world X axis; local Z is shifted by the trail end.
  const worldOf = (lx: number, lz: number): [number, number] => [lx, -JOURNEY_LENGTH + lz];

  const addGround = (list: CoverItem[], count: number, variantScale: [number, number], mode: number) => {
    let tries = 0;
    while (list.length < count && tries < count * 14) {
      tries++;
      const a = rng() * Math.PI * 2;
      const rad = 2.4 + Math.sqrt(rng()) * 13.2;
      const lx = HERO_LOCAL.x + Math.cos(a) * rad;
      const lz = HERO_LOCAL.z + Math.sin(a) * rad * 0.92;
      if (distToPolyline(lx, lz, DEST_PATH_POINTS) < 1.25) continue;
      if (distToPolyline(lx, lz, DEST_STREAM_POINTS) < 1.75) continue;
      if (Math.hypot(lx - HERO_LOCAL.x, lz - HERO_LOCAL.z) < 2.55) continue;
      if (lx > -3.2 && lx < 2.8 && lz > 0.2 && lz < 5.6) continue; // rover stand
      const [x, z] = worldOf(lx, lz);
      list.push({
        x,
        y: 0.052 + (mode === 2 ? 0.014 : 0),
        z,
        scale: variantScale[0] + rng() * (variantScale[1] - variantScale[0]),
        rotY: rng() * Math.PI * 2,
        ...(mode === 2 ? { color: pickColor(config.scatter.leaves.colors, rng()), tiltX: (rng() - 0.5) * 0.2, tiltZ: (rng() - 0.5) * 0.2 } : {}),
      });
    }
  };

  addGround(out.grass, 125, [0.5, 0.9], 0);
  addGround(out.ferns, 26, [0.55, 0.92], 0);
  if (config.scatter.flowers.count > 0) addGround(out.flowers, 48, [0.6, 0.95], 0);
  addGround(out.litter, config.id === 'winter' ? 0 : config.scatter.leaves.count > 50 ? 95 : 55, [0.2, 0.38], 2);

  // Hand-placed rocks: path edging, foreground corners and stream banks.
  const rocks: Array<[number, number, number, number]> = [
    [-6.6, 3.6, 0, 0.9],
    [-3.7, 2.2, 1, 0.8],
    [-2.4, -1.0, 2, 0.8],
    [4.7, -1.6, 0, 0.95],
    [6.8, -4.4, 1, 0.85],
    [5.6, 1.6, 2, 0.7],
    [-4.2, 4.75, 1, 0.72],
    [4.15, 4.65, 1, 0.68],
    [-3.3, 5.35, 2, 0.6],
    [4.95, 5.2, 2, 0.58],
    [-7.4, -1.2, 0, 0.85],
    [-8.8, -5.2, 1, 0.8],
    [-9.1, -10.2, 0, 0.95],
    [-6.3, -10.7, 2, 0.72],
    [-10.8, 2.8, 1, 0.88],
    [-1.0, -6.9, 2, 0.58],
    [2.9, -5.8, 2, 0.62],
  ];
  for (const [lx, lz, variant, scale] of rocks) {
    const [x, z] = worldOf(lx, lz);
    out.rocks.push({ x, z, y: 0.05, scale, rotY: rng() * Math.PI * 2, variant });
  }
  // Extra grass/fern tufts hugging the foreground rocks.
  for (let i = 0; i < 26; i++) {
    const lx = -4.9 + rng() * 10.4;
    const lz = 2.6 + rng() * 3.1;
    if (lx > -1.6 && lx < 1.6) continue;
    const [x, z] = worldOf(lx, lz);
    out.grass.push({ x, z, y: 0.056, scale: 0.8 + rng() * 0.55, rotY: rng() * Math.PI * 2 });
    if (rng() < 0.38) out.ferns.push({ x: x + 0.25, z: z - 0.2, y: 0.056, scale: 0.8 + rng() * 0.45, rotY: rng() * Math.PI * 2 });
  }

  return out;
}
