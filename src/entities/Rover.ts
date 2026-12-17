import * as THREE from 'three';
import type { CommonAssets } from '../core/assets';
import type { SeasonConfig } from '../seasons/config';
import { ROVER_RADIUS } from '../world/path';
import { glowDotTexture } from '../fx/textures';

const TEAL = 0x52f2d0;

/** Chrome sphere rover. The seeded body rolls; the pods stay level. */
export class Rover {
  readonly root = new THREE.Group();
  private readonly body: THREE.Object3D;
  private readonly pods: THREE.Object3D;
  private readonly glowMat: THREE.MeshBasicMaterial;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private readonly ringMat: THREE.MeshStandardMaterial;
  private readonly light: THREE.PointLight;
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedTexs: THREE.Texture[] = [];
  private readonly baseLight: number;
  private readonly baseRing: number;
  private rollAngle = 0;

  constructor(parent: THREE.Object3D, common: CommonAssets, config: SeasonConfig) {
    parent.add(this.root);
    this.root.name = 'Rover';

    const chrome = new THREE.MeshStandardMaterial({
      color: '#e3e8ed',
      metalness: 1.0,
      roughness: 0.075,
      envMapIntensity: 1.25,
    });
    const seam = new THREE.MeshStandardMaterial({ color: '#0b1416', metalness: 0.85, roughness: 0.32 });
    const podDark = new THREE.MeshStandardMaterial({ color: '#12191c', metalness: 0.9, roughness: 0.26 });
    const hub = new THREE.MeshStandardMaterial({ color: '#aeb7bf', metalness: 1.0, roughness: 0.18 });
    this.ringMat = new THREE.MeshStandardMaterial({
      color: '#7dffe4',
      emissive: new THREE.Color('#3cf2cd'),
      emissiveIntensity: 4.6,
      metalness: 0.2,
      roughness: 0.22,
      toneMapped: true,
    });
    this.ownedMats.push(chrome, seam, podDark, hub, this.ringMat);
    this.baseRing = 4.6;

    const replacements: Record<string, THREE.Material> = {
      Chrome: chrome,
      SeamDark: seam,
      PodDark: podDark,
      PodHub: hub,
      PodRingTeal: this.ringMat,
    };

    const bodySource = common.rover.getObjectByName('RoverBody');
    const podsSource = common.rover.getObjectByName('RoverPods');
    if (!bodySource || !podsSource) throw new Error('rover.glb is missing RoverBody or RoverPods.');
    this.body = bodySource.clone(true);
    this.pods = podsSource.clone(true);
    for (const node of [this.body, this.pods]) {
      node.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mesh.material = mats.length === 1 ? replacements[mats[0]?.name ?? ''] ?? mats[0]! : mats.map((m) => replacements[m?.name ?? ''] ?? m!);
        mesh.castShadow = true;
        mesh.receiveShadow = false;
      });
      this.root.add(node);
    }

    // ---- teal underglow + ground light ---------------------------------------------
    const glowTex = glowDotTexture('72,242,208');
    this.ownedTexs.push(glowTex);
    this.glowMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0x9dffe9,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    this.ownedMats.push(this.glowMat);
    const glowGeo = new THREE.PlaneGeometry(2.1, 2.1);
    glowGeo.rotateX(-Math.PI / 2);
    this.ownedGeos.push(glowGeo);
    const glow = new THREE.Mesh(glowGeo, this.glowMat);
    glow.position.set(0, 0.028, 0.08);
    glow.renderOrder = 4;
    this.root.add(glow);

    const trailTex = makeTrailTexture();
    this.ownedTexs.push(trailTex);
    this.trailMat = new THREE.MeshBasicMaterial({
      map: trailTex,
      color: 0x8fffe6,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    this.ownedMats.push(this.trailMat);
    const trailGeo = new THREE.PlaneGeometry(0.72, 3.0);
    trailGeo.rotateX(-Math.PI / 2);
    this.ownedGeos.push(trailGeo);
    const trail = new THREE.Mesh(trailGeo, this.trailMat);
    trail.position.set(0, 0.038, 1.58);
    trail.renderOrder = 3;
    this.root.add(trail);

    this.light = new THREE.PointLight(TEAL, config.id === 'winter' ? 6.2 : 4.2, 3.8, 2);
    this.baseLight = this.light.intensity;
    this.light.position.set(0, 0.22, 0.15);
    this.root.add(this.light);
  }

  /** Position the whole rover on the ground and set its lean. */
  setPose(position: THREE.Vector3, yaw: number, bank = 0): void {
    this.root.position.copy(position);
    this.root.rotation.set(0, yaw, bank);
  }

  /** Roll the seeded body by the distance travelled (metres). */
  advance(distance: number): void {
    this.rollAngle -= distance / ROVER_RADIUS;
    this.body.rotation.x = this.rollAngle;
  }

  setBank(bank: number): void {
    this.root.rotation.z = bank;
  }

  update(time: number, speedFactor = 1): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.1);
    this.glowMat.opacity = 0.42 + pulse * 0.16 + speedFactor * 0.08;
    this.trailMat.opacity = 0.1 + speedFactor * 0.36;
    this.light.intensity = this.baseLight * (0.9 + pulse * 0.14);
    this.ringMat.emissiveIntensity = this.baseRing * (0.9 + pulse * 0.14);
  }

  get position(): THREE.Vector3 {
    return this.root.position;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const geo of this.ownedGeos) geo.dispose();
    for (const mat of this.ownedMats) mat.dispose();
    for (const tex of this.ownedTexs) tex.dispose();
    this.light.dispose();
  }
}

function makeTrailTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Texture top row is at the rover; fade toward the tail.
    const fade = ctx.createLinearGradient(0, 0, 0, 512);
    fade.addColorStop(0, 'rgba(160,255,235,0)');
    fade.addColorStop(0.1, 'rgba(160,255,235,0.75)');
    fade.addColorStop(0.45, 'rgba(126,255,228,0.3)');
    fade.addColorStop(1, 'rgba(126,255,228,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 512);
    // two bright streaks
    for (const x of [30, 98]) {
      const streak = ctx.createLinearGradient(0, 0, 0, 512);
      streak.addColorStop(0, 'rgba(220,255,248,0)');
      streak.addColorStop(0.08, 'rgba(220,255,248,0.95)');
      streak.addColorStop(0.55, 'rgba(150,255,232,0.35)');
      streak.addColorStop(1, 'rgba(150,255,232,0)');
      ctx.fillStyle = streak;
      ctx.fillRect(x - 5, 0, 10, 512);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
