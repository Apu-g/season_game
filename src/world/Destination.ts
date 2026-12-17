import * as THREE from 'three';
import type { CommonAssets, SeasonAssets } from '../core/assets';
import type { SeasonConfig } from '../seasons/config';
import { TAG_DEFS } from '../seasons/config';
import { glowDotTexture, buildRibbonGeometry } from '../fx/textures';
import type { SeasonMaterials, SharedUniforms } from './materials';
import {
  DEST_PATH_POINTS,
  DEST_STREAM_POINTS,
  HERO_LOCAL,
  JOURNEY_LENGTH,
  pathX,
} from './path';
import { createStreamMaterial, createWaterfallMaterial } from './Water';

export const DEST_CAMERA_DEFAULT_LOCAL: readonly [number, number, number] = [0.3, 1.05, 5.5];
export const DEST_LOOK_TARGET_LOCAL: readonly [number, number, number] = [0.8, 2.6, -7.7];

const TAG_LAYOUT: Array<{ pos: [number, number, number]; attach: [number, number, number] }> = [
  { pos: [-0.15, 4.15, -6.9], attach: [-0.4, 6.5, -8.4] },
  { pos: [1.0, 5.65, -7.7], attach: [1.2, 7.9, -9.0] },
  { pos: [3.0, 4.2, -6.7], attach: [3.2, 6.7, -8.4] },
  { pos: [3.86, 5.5, -7.25], attach: [4.5, 7.4, -8.8] },
];

export interface HangingTagRuntime {
  index: number;
  group: THREE.Group;
  anchor: THREE.Object3D;
  phase: number;
}

/** Hero tree clearing: curved stone path, stream, waterfall, mountain, lantern, tags and glow ring. */
export class Destination {
  readonly root = new THREE.Group();
  readonly tags: HangingTagRuntime[] = [];
  readonly lanternLight: THREE.PointLight;

  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedTexs: THREE.Texture[] = [];
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly ringMat2: THREE.MeshBasicMaterial;
  private readonly ringMesh: THREE.Mesh;
  private readonly ringMesh2: THREE.Mesh;
  private readonly glowSprite: THREE.Sprite;
  private readonly glowBase: number;
  private readonly dummyTarget = new THREE.Vector3();
  private active = false;

  constructor(
    parent: THREE.Object3D,
    private readonly config: SeasonConfig,
    assets: SeasonAssets,
    common: CommonAssets,
    mats: SeasonMaterials,
    uniforms: SharedUniforms,
    private readonly highQuality: boolean,
  ) {
    parent.add(this.root);
    this.root.position.set(pathX(JOURNEY_LENGTH), 0, -JOURNEY_LENGTH);
    this.root.visible = false;

    const branchTex = common.textures.bark_brown_02;

    // ---- prop materials (cloned props share geometry; materials are per-season) ----
    const propMats: Record<string, THREE.MeshStandardMaterial> = {
      TagFrame: new THREE.MeshStandardMaterial({ color: '#6c4d22', metalness: 0.82, roughness: 0.34, envMapIntensity: 1.2 }),
      TagBoard: new THREE.MeshStandardMaterial({
        color: '#f1e5cb',
        roughness: 0.48,
        metalness: 0.08,
        emissive: new THREE.Color('#4a361d'),
        emissiveIntensity: 0.35,
      }),
      WoodPost: new THREE.MeshStandardMaterial({
        map: branchTex?.map ?? null,
        normalMap: branchTex?.normal ?? null,
        color: '#7a5530',
        roughness: 0.85,
        metalness: 0.0,
      }),
      LanternMetal: new THREE.MeshStandardMaterial({ color: '#1c211f', metalness: 0.72, roughness: 0.42 }),
      LanternGlow: new THREE.MeshStandardMaterial({
        color: '#ffd28a',
        emissive: new THREE.Color('#ffac4e'),
        emissiveIntensity: 5.2,
        roughness: 0.4,
      }),
    };
    for (const mat of Object.values(propMats)) {
      this.ownedMats.push(mat);
    }

    const cloneWithSeasonMaterials = (sourceName: string): THREE.Object3D => {
      const source = common.props.getObjectByName(sourceName);
      if (!source) throw new Error(`Missing prop "${sourceName}" in props.glb`);
      const clone = source.clone(true);
      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const matName = (Array.isArray(mesh.material) ? mesh.material[0]?.name : mesh.material?.name) ?? '';
        const replacement = propMats[matName];
        if (replacement) mesh.material = replacement;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      });
      return clone;
    };

    // ---- hero tree -------------------------------------------------------------
    const hero = new THREE.Group();
    hero.name = 'HeroTree';
    hero.position.set(HERO_LOCAL.x, -0.08, HERO_LOCAL.z);
    hero.rotation.y = 0.35;
    hero.scale.setScalar(0.98);
    if (assets.hero.bark) {
      const bark = new THREE.Mesh(assets.hero.bark, mats.bark);
      bark.castShadow = true;
      bark.receiveShadow = false;
      hero.add(bark);
    }
    if (assets.hero.leaves) {
      const leaves = new THREE.Mesh(assets.hero.leaves, mats.leafFor(assets.hero.leafMaterialName ?? ''));
      leaves.castShadow = this.highQuality;
      leaves.receiveShadow = false;
      hero.add(leaves);
    }
    this.root.add(hero);

    // ---- clearing ground disc ---------------------------------------------------
    const discGeo = new THREE.CircleGeometry(19, 64);
    {
      const pos = discGeo.getAttribute('position') as THREE.BufferAttribute;
      const uv = discGeo.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, pos.getX(i) / 3.15 + 0.5, pos.getY(i) / 3.15 + 0.5);
      }
    }
    discGeo.rotateX(-Math.PI / 2);
    this.ownedGeos.push(discGeo);
    const disc = new THREE.Mesh(discGeo, mats.ground);
    disc.position.set(0.3, 0.046, -1.8);
    disc.receiveShadow = true;
    disc.name = 'ClearingGround';
    this.root.add(disc);

    // ---- curved stone path -------------------------------------------------------
    const pathCurve = new THREE.CatmullRomCurve3(DEST_PATH_POINTS.map(([x, z]) => new THREE.Vector3(x, 0.073, z)));
    const pathPts = pathCurve.getPoints(46);
    const pathWidths = pathPts.map((_, i) => {
      const t = i / (pathPts.length - 1);
      return 1.9 + 0.45 * Math.sin(Math.PI * t) + 0.7 * Math.pow(t, 5);
    });
    const clearPathGeo = buildRibbonGeometry(pathPts, pathWidths, 0.56, 1.12, 0);
    this.ownedGeos.push(clearPathGeo);
    const clearPath = new THREE.Mesh(clearPathGeo, mats.path);
    clearPath.receiveShadow = true;
    clearPath.name = 'ClearingStonePath';
    this.root.add(clearPath);

    // ---- stream, stream bed and waterfall -----------------------------------------
    const streamCurve = new THREE.CatmullRomCurve3(DEST_STREAM_POINTS.map(([x, z]) => new THREE.Vector3(x, 0.088, z)));
    const streamPts = streamCurve.getPoints(46);
    const streamWidths = streamPts.map((_, i) => {
      const t = i / (streamPts.length - 1);
      return (2.0 + 0.7 * Math.sin(Math.PI * t)) * config.water.full;
    });
    const streamGeo = buildRibbonGeometry(streamPts, streamWidths, 0.105, 1, 0);
    this.ownedGeos.push(streamGeo);
    const streamMat = createStreamMaterial(config, uniforms.time);
    this.ownedMats.push(streamMat);
    const stream = new THREE.Mesh(streamGeo, streamMat);
    stream.renderOrder = 2;
    stream.name = 'StreamWater';
    this.root.add(stream);

    const bedWidths = streamWidths.map((w) => w + 1.0);
    const bedPts = streamPts.map((p) => p.clone().setY(0.062));
    const bedGeo = buildRibbonGeometry(bedPts, bedWidths, 0.15, 1, 0);
    this.ownedGeos.push(bedGeo);
    const bedMat = new THREE.MeshStandardMaterial({
      color: config.id === 'winter' ? '#58687e' : config.id === 'autumn' ? '#4b4638' : '#4b5449',
      roughness: 0.94,
      metalness: 0,
    });
    this.ownedMats.push(bedMat);
    const bed = new THREE.Mesh(bedGeo, bedMat);
    bed.receiveShadow = true;
    this.root.add(bed);

    const fallGeo = new THREE.PlaneGeometry(2.1, 5.5, 6, 10);
    this.ownedGeos.push(fallGeo);
    const fallMat = createWaterfallMaterial(config, uniforms.time);
    this.ownedMats.push(fallMat);
    const waterfall = new THREE.Mesh(fallGeo, fallMat);
    waterfall.position.set(-5.1, 3.05, -15.65);
    waterfall.rotation.y = 0.14;
    waterfall.renderOrder = 2;
    waterfall.name = 'Waterfall';
    this.root.add(waterfall);

    const mistTex = glowDotTexture('225,238,255');
    this.ownedTexs.push(mistTex);
    const mistMat = new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending });
    this.ownedMats.push(mistMat);
    const mist = new THREE.Sprite(mistMat);
    mist.position.set(-5.1, 0.65, -15.15);
    mist.scale.set(3.4, 2.1, 1);
    this.root.add(mist);

    // cliff rocks that feed the waterfall
    const cliffSpecs: Array<[number, number, number, number, number, number, number]> = [
      [-6.3, -0.35, -17.5, 3.1, 3.55, 2.5, 0.35],
      [-3.7, -0.3, -18.0, 2.5, 2.7, 2.3, 1.2],
      [-8.7, -0.3, -15.9, 2.4, 2.2, 2.1, 2.2],
    ];
    for (const [x, y, z, sx, sy, sz, ry] of cliffSpecs) {
      const rock = new THREE.Mesh(common.cover.rocks[0], mats.rock);
      rock.position.set(x, y, z);
      rock.scale.set(sx, sy, sz);
      rock.rotation.y = ry;
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.root.add(rock);
    }

    // stream bank stones
    const bankStones: Array<[number, number, number, number]> = [
      [-3.7, -11.4, 1, 0.72],
      [-0.7, -8.7, 2, 0.64],
      [-4.2, -6.5, 1, 0.78],
      [-0.6, -4.4, 2, 0.58],
      [-3.0, -1.2, 0, 0.62],
      [-5.7, -2.2, 2, 0.66],
      [-2.0, 1.7, 1, 0.62],
      [-5.3, 3.7, 1, 0.78],
      [-3.0, -13.8, 2, 0.7],
      [-7.4, -8.6, 0, 0.7],
    ];
    for (const [x, z, variant, scale] of bankStones) {
      const rock = new THREE.Mesh(common.cover.rocks[variant]!, mats.rock);
      rock.position.set(x, 0.02, z);
      rock.scale.set(scale * 1.15, scale, scale * 1.05);
      rock.rotation.y = (x * 1.7 + z) % 3;
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.root.add(rock);
    }

    // ---- hazy low-poly mountains behind the clearing -------------------------------
    const mountainDefs: Array<[string, [number, number, number], number, number]> = [
      ['MountainA', [-34, -2.5, -76], 0.64, 0.25],
      ['MountainB', [-64, -2.5, -94], 0.72, 1.35],
      ['MountainC', [16, -2.5, -88], 0.7, 2.4],
    ];
    mats.mountain.fog = false;
    mats.mountain.color.lerp(new THREE.Color(config.fog.color), config.id === 'winter' ? 0.5 : 0.36);
    mats.mountain.needsUpdate = true;
    for (const [name, pos, scale, rot] of mountainDefs) {
      const source = common.mountains.getObjectByName(name) as THREE.Mesh | undefined;
      if (!source) continue;
      const mountain = source.clone(true);
      mountain.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) mesh.material = mats.mountain;
      });
      mountain.position.set(...pos);
      mountain.scale.setScalar(scale);
      mountain.rotation.y = rot;
      this.root.add(mountain);
    }

    // ---- lantern signpost --------------------------------------------------------
    const lantern = cloneWithSeasonMaterials('LanternPost');
    lantern.position.set(-2.95, 0.05, -2.6);
    lantern.scale.setScalar(1.05);
    lantern.rotation.y = 0.16;
    this.root.add(lantern);

    const lanternOffset = new THREE.Vector3(-0.92 * 1.05, 0.05 + 2.38 * 1.05, 0).applyEuler(new THREE.Euler(0, 0.16, 0));
    const lanternLocal = new THREE.Vector3(-2.95 + lanternOffset.x, lanternOffset.y, -2.6 + lanternOffset.z);
    this.lanternLight = new THREE.PointLight(0xffb05c, config.id === 'winter' ? 34 : 15, 12, 2);
    this.lanternLight.position.copy(lanternLocal);
    this.root.add(this.lanternLight);

    const glowTex = glowDotTexture('255,176,96');
    this.ownedTexs.push(glowTex);
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xffc47a,
    });
    this.ownedMats.push(glowMat);
    this.glowSprite = new THREE.Sprite(glowMat);
    this.glowSprite.position.copy(lanternLocal);
    this.glowSprite.scale.set(2.3, 2.3, 1);
    this.root.add(this.glowSprite);
    this.glowBase = this.glowSprite.scale.x;

    // ---- glowing ring at the roots ------------------------------------------------
    const ringGeo = new THREE.TorusGeometry(3.95, 0.052, 8, 96);
    ringGeo.rotateX(Math.PI / 2);
    const ringGeo2 = new THREE.TorusGeometry(4.22, 0.024, 6, 96);
    ringGeo2.rotateX(Math.PI / 2);
    this.ownedGeos.push(ringGeo, ringGeo2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0x7cf5c8,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      side: THREE.DoubleSide,
    });
    this.ringMat2 = this.ringMat.clone();
    this.ringMat2.opacity = 0.36;
    this.ownedMats.push(this.ringMat, this.ringMat2);
    this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
    this.ringMesh.position.set(HERO_LOCAL.x, 0.125, HERO_LOCAL.z);
    this.ringMesh.renderOrder = 3;
    this.ringMesh2 = new THREE.Mesh(ringGeo2, this.ringMat2);
    this.ringMesh2.position.copy(this.ringMesh.position);
    this.ringMesh2.position.y += 0.005;
    this.ringMesh2.renderOrder = 3;
    this.root.add(this.ringMesh, this.ringMesh2);

    // ---- hanging tags + chains ------------------------------------------------------
    const chainMat = new THREE.LineBasicMaterial({ color: 0xdcc597, transparent: true, opacity: 0.8 });
    this.ownedMats.push(chainMat);
    for (let i = 0; i < TAG_DEFS.length; i++) {
      const layout = TAG_LAYOUT[i] ?? TAG_LAYOUT[TAG_LAYOUT.length - 1]!;
      const group = new THREE.Group();
      group.position.set(...layout.pos);
      const board = cloneWithSeasonMaterials('HangingTag');
      board.scale.set(1.12, 1.28, 1.12);
      board.castShadow = false;
      group.add(board);

      const anchor = new THREE.Object3D();
      const boardBox = new THREE.Box3().setFromObject(board);
      const boardCenter = boardBox.getCenter(new THREE.Vector3());
      anchor.position.set(boardCenter.x, boardCenter.y, boardCenter.z + 0.24);
      group.add(anchor);
      this.root.add(group);

      const chainGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(layout.pos[0], layout.pos[1] - 0.02, layout.pos[2]),
        new THREE.Vector3(layout.attach[0], layout.attach[1], layout.attach[2]),
      ]);
      this.ownedGeos.push(chainGeo);
      this.root.add(new THREE.Line(chainGeo, chainMat));

      this.tags.push({ index: i, group, anchor, phase: i * 1.37 + 0.4 });
    }
  }

  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.root.visible = active;
  }

  get isActive(): boolean {
    return this.active;
  }

  /** Call after the camera matrices are updated so tags face the viewer. */
  update(time: number, cameraPosition: THREE.Vector3): void {
    if (!this.active) return;
    for (const tag of this.tags) {
      tag.group.getWorldPosition(this.dummyTarget);
      const face = Math.atan2(cameraPosition.x - this.dummyTarget.x, cameraPosition.z - this.dummyTarget.z);
      tag.group.rotation.y = THREE.MathUtils.clamp(face, -0.9, 0.9) * 0.65;
      tag.group.rotation.z = Math.sin(time * 0.85 + tag.phase) * 0.034;
      tag.group.rotation.x = Math.sin(time * 0.62 + tag.phase * 1.7) * 0.018;
    }
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.9);
    this.ringMat.opacity = 0.78 + pulse * 0.22;
    this.ringMat2.opacity = 0.24 + pulse * 0.2;
    const flicker = 0.92 + 0.06 * Math.sin(time * 7.3) + 0.03 * Math.sin(time * 13.1 + 1.2);
    this.lanternLight.intensity = (this.config.id === 'winter' ? 34 : 15) * flicker;
    this.glowSprite.scale.setScalar(this.glowBase * (0.94 + 0.06 * flicker));
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const geo of this.ownedGeos) geo.dispose();
    for (const mat of this.ownedMats) mat.dispose();
    for (const tex of this.ownedTexs) tex.dispose();
    this.lanternLight.dispose();
  }
}
