import * as THREE from 'three';

/** Journey layout shared by scattering, camera, rover and destination. */
export const JOURNEY_LENGTH = 170;
export const CHUNK_LENGTH = 40;
export const CHUNK_COUNT = 3;
export const PATH_HALF_WIDTH = 1.75;
export const TERRAIN_HALF_WIDTH = 27;
export const ROVER_RADIUS = 0.44;

/** Destination clearing is centred just past the trail end. */
export const DEST_CENTER = { x: 0.8, z: -JOURNEY_LENGTH - 2.2 };
export const HERO_LOCAL = { x: 1.3, z: -7.8 };
export const ROVER_DEST_LOCAL = { x: 0.0, z: 1.35 };

/** Local-space polylines of the hero clearing props (origin = trail end). */
export const DEST_PATH_POINTS: ReadonlyArray<readonly [number, number]> = [
  [-6.8, 6.2],
  [-5.6, 3.2],
  [-4.5, 0.9],
  [-3.0, -1.2],
  [-1.8, -3.4],
  [-0.5, -5.3],
  [0.5, -6.6],
];

export const DEST_STREAM_POINTS: ReadonlyArray<readonly [number, number]> = [
  [-5.9, -17.5],
  [-3.1, -12.0],
  [-1.7, -7.2],
  [-2.4, -2.8],
  [-4.3, 1.2],
  [-6.3, 6.0],
];

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const START_OFFSET = 3.3 * Math.sin(0.2) + 1.3 * Math.sin(0.4);

/** Lateral world X of the path centre at distance s. It straightens into the clearing. */
export function pathX(s: number): number {
  const raw = 3.3 * Math.sin(s * 0.037 + 0.2) + 1.3 * Math.sin(s * 0.083 + 0.4) - START_OFFSET;
  const fade = 1 - smoothstep(JOURNEY_LENGTH - 36, JOURNEY_LENGTH - 6, s);
  return raw * fade;
}

/** World position on the trail: s metres forward, optional lateral offset, optional height. */
export function pathPoint(s: number, lateral = 0, y = 0, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(pathX(s) + lateral, y, -s);
}

/** Forward tangent (unit) at distance s. */
export function pathTangent(s: number, out = new THREE.Vector3()): THREE.Vector3 {
  const x0 = pathX(s - 0.5);
  const x1 = pathX(s + 0.5);
  return out.set(x1 - x0, 0, -1).normalize();
}

/** Terrain height for a lateral offset from the path at distance s. Flat on the path. */
export function groundHeight(s: number, lateral: number): number {
  const absD = Math.abs(lateral);
  if (absD <= 2.2) return 0;
  const t = Math.min(1, (absD - 2.2) / 13);
  const swell = Math.pow(t, 1.2) * (0.9 + 0.25 * Math.sin(s * 0.07 + 1.1));
  const ripple = Math.sin(s * 0.115 + lateral * 0.33) * 0.15 * t + Math.sin(s * 0.041 + lateral * 0.19 + 1.7) * 0.2 * t;
  return Math.max(-0.15, swell + ripple);
}

export function pathYaw(s: number): number {
  const t = pathTangent(s);
  return Math.atan2(-t.x, -t.z);
}

/** True inside the elliptical gap kept clear for the hero clearing. */
export function inDestinationClearing(x: number, z: number, forTrees = false): boolean {
  const dx = x - DEST_CENTER.x;
  const dz = z - DEST_CENTER.z;
  const rx = forTrees ? 10.6 : 16.4;
  const rz = forTrees ? 10.4 : 14.4;
  return (dx * dx) / (rx * rx) + (dz * dz) / (rz * rz) < 1;
}

/** Destination-local -> world helper. */
export function destWorld(localX: number, y: number, localZ: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(pathX(JOURNEY_LENGTH) + localX, y, -JOURNEY_LENGTH + localZ);
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function distToPolyline(x: number, z: number, points: ReadonlyArray<readonly [number, number]>): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const vx = b[0] - a[0];
    const vz = b[1] - a[1];
    const wx = x - a[0];
    const wz = z - a[1];
    const len2 = vx * vx + vz * vz;
    const t = len2 > 1e-8 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / len2)) : 0;
    const dx = x - (a[0] + vx * t);
    const dz = z - (a[1] + vz * t);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}

/** 0..1 position along the clearing path polyline, useful for stream/path UVs. */
export function polylineInfo(x: number, z: number, points: ReadonlyArray<readonly [number, number]>): { dist: number; along: number } {
  let best = Infinity;
  let bestAlong = 0;
  let travelled = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const vx = b[0] - a[0];
    const vz = b[1] - a[1];
    const len = Math.hypot(vx, vz);
    const wx = x - a[0];
    const wz = z - a[1];
    const t = len > 1e-8 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / (len * len))) : 0;
    const dx = x - (a[0] + vx * t);
    const dz = z - (a[1] + vz * t);
    const dist = Math.hypot(dx, dz);
    if (dist < best) {
      best = dist;
      bestAlong = travelled + len * t;
    }
    travelled += len;
  }
  return { dist: best, along: bestAlong };
}
