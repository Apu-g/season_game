import * as THREE from 'three';

/** Radial soft dot used for snow, pollen, fireflies, glows and contact shadows. */
export function radialTexture(stops: Array<[number, string]>, size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [offset, color] of stops) gradient.addColorStop(offset, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Soft white dot for alpha-tested petals and snow. */
export function softDotTexture(): THREE.CanvasTexture {
  return radialTexture(
    [
      [0, 'rgba(255,255,255,1)'],
      [0.45, 'rgba(255,255,255,0.95)'],
      [0.72, 'rgba(255,255,255,0.35)'],
      [1, 'rgba(255,255,255,0)'],
    ],
    64,
  );
}

/** Additive glow dot for fireflies, lantern bloom helpers and teal lights. */
export function glowDotTexture(color = '255,255,255'): THREE.CanvasTexture {
  return radialTexture(
    [
      [0, `rgba(${color},1)`],
      [0.25, `rgba(${color},0.85)`],
      [0.55, `rgba(${color},0.28)`],
      [1, `rgba(${color},0)`],
    ],
    128,
  );
}

/** Dark soft blob for contact shadows. */
export function blobTexture(): THREE.CanvasTexture {
  return radialTexture(
    [
      [0, 'rgba(0,0,0,0.55)'],
      [0.5, 'rgba(0,0,0,0.35)'],
      [1, 'rgba(0,0,0,0)'],
    ],
    128,
  );
}

/** Crop one quadrant of the 4x2 leaf atlas into a standalone alpha texture. */
export function atlasCropTexture(
  image: CanvasImageSource & { width: number; height: number },
  col: number,
  row: number,
  cols = 4,
  rows = 2,
  size = 128,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const sw = image.width / cols;
    const sh = image.height / rows;
    ctx.drawImage(image, col * sw, row * sh, sw, sh, 0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Build a textured ribbon mesh from left/right edge points. Used for paths and streams. */
export function buildRibbonGeometry(
  points: THREE.Vector3[],
  widths: number[] | number,
  vPerMeter: number,
  uRepeat = 1,
  yLift = 0,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let distance = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const tangent = new THREE.Vector3().subVectors(next, prev).setY(0);
    if (tangent.lengthSq() < 1e-8) tangent.set(0, 0, -1);
    tangent.normalize();
    const side = new THREE.Vector3(-tangent.z, 0, tangent.x);
    const half = (Array.isArray(widths) ? (widths[i] ?? widths[widths.length - 1] ?? 1) : widths) * 0.5;
    if (i > 0) distance += p.distanceTo(prev);
    const left = p.clone().addScaledVector(side, -half);
    const right = p.clone().addScaledVector(side, half);
    positions.push(left.x, p.y + yLift, left.z, right.x, p.y + yLift, right.z);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, distance * vPerMeter, uRepeat, distance * vPerMeter);
    if (i < points.length - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}
