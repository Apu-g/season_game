import * as THREE from 'three';
import type { SeasonConfig } from '../seasons/config';
import { atlasCropTexture, glowDotTexture, softDotTexture } from './textures';

interface AirState {
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  size: number;
}

const RAY_LAYOUT: Array<[number, number, number, number, number]> = [
  [-6.0, 6.2, -9.5, 1.7, 15],
  [2.2, 7.0, -13.5, 2.2, 18],
  [-2.4, 5.2, -6.5, 1.3, 13],
  [6.4, 5.6, -17.5, 2.6, 19],
  [-8.8, 5.4, -19.5, 2.0, 17],
  [0.8, 8.0, -23.0, 2.8, 20],
  [8.6, 7.8, -25.5, 2.2, 18],
];

const RAY_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RAY_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
uniform float uPhase;
varying vec2 vUv;
void main() {
  float side = smoothstep(0.0, 0.32, vUv.x) * smoothstep(1.0, 0.68, vUv.x);
  float along = smoothstep(0.0, 0.55, vUv.y) * (0.35 + 0.65 * smoothstep(1.0, 0.72, vUv.y));
  float shimmer = 0.78 + 0.22 * sin(uTime * 0.55 + uPhase + vUv.y * 2.2);
  float a = side * along * shimmer * uIntensity;
  gl_FragColor = vec4(uColor, a);
}
`;

/** Falling petals/leaves/snow, drifting pollen/fireflies and cheap additive sun shafts. */
export class SeasonFx {
  readonly root = new THREE.Group();
  private readonly airPoints: THREE.Points | null = null;
  private readonly airMat: THREE.PointsMaterial | null = null;
  private readonly airState: AirState[] = [];
  private readonly airX: Float32Array;
  private readonly airZ: Float32Array;
  private readonly airY: Float32Array;
  private readonly fireflyPoints: THREE.Points | null = null;
  private readonly fireflyState: Array<{ x: number; y: number; z: number; phase: number; r: number }> = [];
  private readonly rayGroup = new THREE.Group();
  private readonly rayMats: THREE.ShaderMaterial[] = [];
  private readonly rayMeshes: THREE.Mesh[] = [];
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedTexs: THREE.Texture[] = [];
  private airCount = 0;

  constructor(parent: THREE.Object3D, private readonly config: SeasonConfig, atlasImage: HTMLImageElement, highQuality: boolean) {
    parent.add(this.root);
    this.root.name = 'SeasonFx';
    parent.add(this.rayGroup);
    this.rayGroup.name = 'GodRays';
    this.rayGroup.renderOrder = 5;

    const q = highQuality ? 1 : 0.55;
    const count = Math.max(8, Math.round(config.particles.count * q));
    this.airCount = count;
    this.airX = new Float32Array(count);
    this.airY = new Float32Array(count);
    this.airZ = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.airState.push({
        baseX: (Math.random() * 2 - 1) * 10.5,
        baseY: Math.random() * 7.8 + 0.2,
        baseZ: -Math.random() * 26 + 5.5,
        phase: Math.random() * Math.PI * 2,
        speed: 0.65 + Math.random() * 0.75,
        size: 0.7 + Math.random() * 0.6,
      });
    }

    // ---- air particles -----------------------------------------------------------------
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const tmpColor = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const hex = config.particles.colors[i % config.particles.colors.length] ?? '#ffffff';
      tmpColor.set(hex);
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    const airGeo = new THREE.BufferGeometry();
    airGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    airGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.ownedGeos.push(airGeo);

    let airTex: THREE.Texture;
    let alphaTest = 0.34;
    if (config.particles.kind === 'leaves') {
      airTex = atlasCropTexture(atlasImage, 0, 0);
      this.ownedTexs.push(airTex);
    } else if (config.particles.kind === 'petals') {
      airTex = atlasCropTexture(atlasImage, 2, 0);
      this.ownedTexs.push(airTex);
    } else if (config.particles.kind === 'pollen') {
      airTex = glowDotTexture('255,246,205');
      this.ownedTexs.push(airTex);
      alphaTest = 0.04;
    } else {
      airTex = softDotTexture();
      this.ownedTexs.push(airTex);
      alphaTest = 0.08;
    }

    const airMat = new THREE.PointsMaterial({
      map: airTex,
      size: config.particles.size * (config.particles.kind === 'leaves' ? 1.15 : 1.0),
      sizeAttenuation: true,
      transparent: config.particles.additive,
      opacity: 1,
      vertexColors: true,
      alphaTest,
      depthWrite: false,
      blending: config.particles.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
      fog: false,
      dithering: true,
    });
    this.airMat = airMat;
    this.ownedMats.push(airMat);
    const points = new THREE.Points(airGeo, airMat);
    points.frustumCulled = false;
    points.renderOrder = 6;
    points.name = `AirParticles_${config.particles.kind}`;
    this.airPoints = points;
    this.root.add(points);

    // ---- fireflies (summer dusk) --------------------------------------------------------
    if (config.fireflies && config.fireflies.count > 0) {
      const fCount = Math.round(config.fireflies.count * (highQuality ? 1 : 0.6));
      const fPos = new Float32Array(fCount * 3);
      const fCol = new Float32Array(fCount * 3);
      const fc = new THREE.Color(config.fireflies.color);
      for (let i = 0; i < fCount; i++) {
        this.fireflyState.push({
          x: (Math.random() * 2 - 1) * 9.5,
          y: 0.45 + Math.random() * 2.3,
          z: -Math.random() * 20 + 3.5,
          phase: Math.random() * Math.PI * 2,
          r: 0.35 + Math.random() * 0.8,
        });
        fCol[i * 3] = fc.r;
        fCol[i * 3 + 1] = fc.g;
        fCol[i * 3 + 2] = fc.b;
      }
      const fGeo = new THREE.BufferGeometry();
      fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
      fGeo.setAttribute('color', new THREE.BufferAttribute(fCol, 3));
      this.ownedGeos.push(fGeo);
      const fTex = glowDotTexture('255,236,150');
      this.ownedTexs.push(fTex);
      const fMat = new THREE.PointsMaterial({
        map: fTex,
        size: 0.2,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.9,
        vertexColors: true,
        alphaTest: 0.02,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: false,
      });
      this.ownedMats.push(fMat);
      const fPoints = new THREE.Points(fGeo, fMat);
      fPoints.frustumCulled = false;
      fPoints.renderOrder = 6;
      fPoints.name = 'Fireflies';
      this.fireflyPoints = fPoints;
      this.root.add(fPoints);
    }

    // ---- cheap additive sun shafts -------------------------------------------------------
    if (config.godRays.enabled) {
      const rayCount = highQuality ? RAY_LAYOUT.length : 3;
      const rayColor = new THREE.Color(config.godRays.color);
      for (let i = 0; i < rayCount; i++) {
        const [x, y, z, width, height] = RAY_LAYOUT[i]!;
        const geo = new THREE.PlaneGeometry(width, height, 1, 1);
        this.ownedGeos.push(geo);
        const mat = new THREE.ShaderMaterial({
          vertexShader: RAY_VERTEX,
          fragmentShader: RAY_FRAGMENT,
          uniforms: {
            uColor: { value: rayColor },
            uIntensity: { value: config.godRays.intensity * (highQuality ? 1 : 0.85) },
            uTime: { value: 0 },
            uPhase: { value: i * 1.31 },
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        this.ownedMats.push(mat);
        this.rayMats.push(mat);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y, z);
        mesh.rotation.set(0, 0, 0.34 + (i % 3) * 0.05);
        mesh.renderOrder = 5;
        mesh.frustumCulled = false;
        this.rayGroup.add(mesh);
        this.rayMeshes.push(mesh);
      }
    }
  }

  update(time: number, center: THREE.Vector3): void {
    const p = this.config.particles;
    const sway = p.sway;
    const fall = p.speed;
    for (let i = 0; i < this.airCount; i++) {
      const s = this.airState[i]!;
      const t = time * s.speed;
      let localY = s.baseY - t * fall;
      localY = ((localY % 7.8) + 7.8) % 7.8 + 0.15;
      const localX = s.baseX + Math.sin(t * 0.9 + s.phase) * sway + Math.sin(t * 0.31 + s.phase * 2.1) * sway * 0.5;
      const localZ = s.baseZ + Math.cos(t * 0.62 + s.phase * 1.4) * sway * 0.85;
      this.airX[i] = center.x + localX;
      this.airY[i] = localY;
      this.airZ[i] = center.z + localZ;
    }
    if (this.airPoints) {
      const pos = this.airPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      (pos.array as Float32Array).set(this.interleave(this.airX, this.airY, this.airZ));
      pos.needsUpdate = true;
    }

    if (this.fireflyPoints) {
      const pos = this.fireflyPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < this.fireflyState.length; i++) {
        const f = this.fireflyState[i]!;
        const t = time * 0.45 + f.phase;
        arr[i * 3] = center.x + f.x + Math.sin(t * 0.9) * f.r + Math.sin(t * 2.1 + 1.3) * 0.22;
        arr[i * 3 + 1] = f.y + Math.sin(t * 1.3 + 0.7) * 0.34;
        arr[i * 3 + 2] = center.z + f.z + Math.cos(t * 0.7) * f.r;
      }
      pos.needsUpdate = true;
      (this.fireflyPoints.material as THREE.PointsMaterial).opacity = 0.72 + 0.22 * Math.sin(time * 1.7);
    }

    if (this.rayMats.length > 0) {
      this.rayGroup.position.set(center.x, 0, center.z);
      for (const mat of this.rayMats) mat.uniforms.uTime!.value = time;
    }
  }

  setRaysVisible(visible: boolean): void {
    this.rayGroup.visible = visible && this.rayMats.length > 0;
  }

  /** Low tier keeps only the first three sun shafts. */
  setLowQuality(low: boolean): void {
    for (let i = 0; i < this.rayMeshes.length; i++) {
      this.rayMeshes[i]!.visible = !low || i < 3;
    }
  }

  private interleave(x: Float32Array, y: Float32Array, z: Float32Array): Float32Array {
    const out = new Float32Array(x.length * 3);
    for (let i = 0; i < x.length; i++) {
      out[i * 3] = x[i]!;
      out[i * 3 + 1] = y[i]!;
      out[i * 3 + 2] = z[i]!;
    }
    return out;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.rayGroup.removeFromParent();
    for (const geo of this.ownedGeos) geo.dispose();
    for (const mat of this.ownedMats) mat.dispose();
    for (const tex of this.ownedTexs) tex.dispose();
    void this.airMat;
  }
}
