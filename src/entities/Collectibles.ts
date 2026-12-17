import * as THREE from 'three';
import { bakeMeshGeometry, type CommonAssets } from '../core/assets';
import { JOURNEY_LENGTH, pathX } from '../world/path';
import { glowDotTexture } from '../fx/textures';

export type PickupKind = 'ring' | 'gold' | 'crystal';
type KindIndex = 0 | 1 | 2;

const KIND_NAMES: PickupKind[] = ['ring', 'gold', 'crystal'];
const KIND_COLORS = ['#ff6fae', '#ffc84a', '#47e8ff'];
const HALO_COLORS: [number, number, number][] = [
  [1.0, 0.36, 0.62],
  [1.0, 0.72, 0.22],
  [0.24, 0.84, 1.0],
];

interface Pickup {
  kind: PickupKind;
  kindIndex: KindIndex;
  instanceIndex: number;
  s: number;
  lateral: number;
  phase: number;
  collected: boolean;
  collectStarted: number;
  done: boolean;
}

/** Pink rings, gold octahedrons and cyan crystals placed along the trail. */
export class Collectibles {
  readonly root = new THREE.Group();
  readonly pickups: Pickup[] = [];
  totalCollected = 0;

  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly haloPoints: THREE.Points;
  private readonly haloPositions: Float32Array;
  private readonly dummy = new THREE.Object3D();
  private readonly haloMat: THREE.PointsMaterial;
  private active = true;

  constructor(parent: THREE.Object3D, common: CommonAssets) {
    parent.add(this.root);
    this.root.name = 'Collectibles';

    // Meshopt quantized GLBs store real size/offset on the node, so bake node transforms in.
    common.collectibles.updateMatrixWorld(true);
    const source = (name: string): THREE.BufferGeometry => {
      const node = common.collectibles.getObjectByName(name);
      let geo: THREE.BufferGeometry | null = null;
      node?.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!geo && mesh.isMesh) {
          geo = bakeMeshGeometry(mesh);
          this.ownedGeos.push(geo);
        }
      });
      if (!geo) throw new Error(`collectibles.glb is missing mesh "${name}".`);
      return geo;
    };
    const geos = [source('Ring'), source('Octahedron'), source('Crystal')];

    const mats = [
      new THREE.MeshStandardMaterial({
        color: KIND_COLORS[0],
        emissive: new THREE.Color('#ff3f95'),
        emissiveIntensity: 2.3,
        roughness: 0.24,
        metalness: 0.15,
      }),
      new THREE.MeshStandardMaterial({
        color: KIND_COLORS[1],
        emissive: new THREE.Color('#ffad28'),
        emissiveIntensity: 1.75,
        roughness: 0.2,
        metalness: 0.8,
      }),
      new THREE.MeshStandardMaterial({
        color: KIND_COLORS[2],
        emissive: new THREE.Color('#20d6ff'),
        emissiveIntensity: 2.5,
        roughness: 0.12,
        metalness: 0.28,
      }),
    ];
    this.ownedMats.push(...mats);

    // Deterministic pickup layout: 3 items every ~22 m, alternating across the trail.
    const lateralSeq = [0.0, 0.72, -0.62, 0.32, -0.86, 0.58, -0.25, 0.88, -0.55, 0.15, 0.65, -0.78, 0.4, -0.3, 0.82, -0.48, 0.08, 0.7, -0.7, 0.3];
    let s = 7.5;
    let i = 0;
    const perKind = [0, 0, 0];
    while (s < JOURNEY_LENGTH - 19) {
      const kindIndex = (i % 3) as KindIndex;
      const kind = KIND_NAMES[kindIndex]!;
      const instanceIndex = perKind[kindIndex]!;
      perKind[kindIndex]! += 1;
      this.pickups.push({
        kind,
        kindIndex,
        instanceIndex,
        s,
        lateral: (lateralSeq[i % lateralSeq.length] ?? 0) * 0.98,
        phase: i * 1.71 + 0.3,
        collected: false,
        collectStarted: 0,
        done: false,
      });
      i++;
      s += 7.4 + (i % 3) * 0.45;
    }

    const counts = [0, 0, 0];
    for (const p of this.pickups) counts[p.kindIndex]! += 1;
    for (let k = 0; k < 3; k++) {
      const mesh = new THREE.InstancedMesh(geos[k]!, mats[k]!, counts[k]!);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.name = `Pickup_${KIND_NAMES[k]}`;
      this.meshes.push(mesh);
      this.root.add(mesh);
    }

    // Shared additive halo points: one draw call for every glow.
    const haloGeo = new THREE.BufferGeometry();
    this.haloPositions = new Float32Array(this.pickups.length * 3);
    const colors = new Float32Array(this.pickups.length * 3);
    for (let idx = 0; idx < this.pickups.length; idx++) {
      const p = this.pickups[idx]!;
      const col = HALO_COLORS[p.kindIndex]!;
      colors[idx * 3] = col[0];
      colors[idx * 3 + 1] = col[1];
      colors[idx * 3 + 2] = col[2];
    }
    haloGeo.setAttribute('position', new THREE.BufferAttribute(this.haloPositions, 3));
    haloGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.ownedGeos.push(haloGeo);
    const haloTex = glowDotTexture('255,255,255');
    this.haloMat = new THREE.PointsMaterial({
      map: haloTex,
      size: 1.5,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      toneMapped: false,
      fog: false,
      alphaTest: 0.02,
    });
    this.ownedMats.push(this.haloMat);
    this.haloPoints = new THREE.Points(haloGeo, this.haloMat);
    this.haloPoints.frustumCulled = false;
    this.haloPoints.renderOrder = 3;
    this.root.add(this.haloPoints);

    this.update(0, -999, 0, true);
  }

  reset(): void {
    for (const p of this.pickups) {
      p.collected = false;
      p.collectStarted = 0;
      p.done = false;
    }
    this.totalCollected = 0;
  }

  setVisible(visible: boolean): void {
    this.active = visible;
    this.root.visible = visible;
  }

  setTotal(total: number): void {
    this.totalCollected = total;
  }

  /** Returns the kind of a newly collected item, or null. */
  update(time: number, roverS: number, roverLateral: number, paused: boolean): PickupKind | null {
    if (!this.active) return null;
    let picked: PickupKind | null = null;

    // Each item is written to its fixed per-kind instance slot.
    for (let idx = 0; idx < this.pickups.length; idx++) {
      const p = this.pickups[idx]!;
      const mesh = this.meshes[p.kindIndex]!;
      const x = pathX(p.s) + p.lateral;
      const z = -p.s;
      const baseY = 1.12 + Math.sin(time * 1.7 + p.phase) * 0.12;

      let scale = 1;
      let y = baseY;
      let visible = true;

      if (!p.collected) {
        const ds = Math.abs(p.s - roverS);
        const dl = Math.abs(p.lateral - roverLateral);
        if (!paused && ds < 0.85 && dl < 0.72) {
          p.collected = true;
          p.collectStarted = time;
          this.totalCollected++;
          picked = p.kind;
        }
      }

      if (p.collected) {
        const t = Math.min(1, (time - p.collectStarted) / 0.34);
        if (t >= 1) {
          p.done = true;
          scale = 0;
          visible = false;
        } else {
          scale = (1 + 0.55 * Math.sin(Math.PI * t)) * (1 - t);
          y = baseY + t * 0.5;
        }
      }

      this.dummy.position.set(x, y, z);
      if (p.kind === 'ring') {
        this.dummy.rotation.set(Math.sin(time * 0.8 + p.phase) * 0.28, Math.sin(time * 0.6 + p.phase * 1.4) * 0.22, time * 0.55 + p.phase);
        this.dummy.scale.setScalar(0.82 * scale);
      } else if (p.kind === 'gold') {
        this.dummy.rotation.set(Math.sin(time * 0.7 + p.phase) * 0.12, time * 1.05 + p.phase, Math.sin(time * 0.9 + p.phase) * 0.10);
        this.dummy.scale.setScalar(0.84 * scale);
      } else {
        this.dummy.rotation.set(0.08 * Math.sin(time + p.phase), time * 0.9 + p.phase, 0.1);
        this.dummy.scale.set(0.78 * scale, 0.8 * scale, 0.78 * scale);
      }
      this.dummy.updateMatrix();
      mesh.setMatrixAt(p.instanceIndex, this.dummy.matrix);

      if (visible) {
        this.haloPositions[idx * 3] = x;
        this.haloPositions[idx * 3 + 1] = y;
        this.haloPositions[idx * 3 + 2] = z;
      } else {
        this.haloPositions[idx * 3] = 0;
        this.haloPositions[idx * 3 + 1] = -9999;
        this.haloPositions[idx * 3 + 2] = 0;
      }
    }

    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
    (this.haloPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.haloMat.opacity = 0.42 + 0.1 * Math.sin(time * 2.2);
    return picked;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.haloMat.map?.dispose();
    for (const geo of this.ownedGeos) geo.dispose();
    for (const mat of this.ownedMats) mat.dispose();
  }
}
