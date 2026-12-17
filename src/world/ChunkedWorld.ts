import * as THREE from 'three';
import type { CommonAssets, LoadedTree, SeasonAssets, TreeGeometry } from '../core/assets';
import type { SeasonConfig } from '../seasons/config';
import { blobTexture } from '../fx/textures';
import type { SeasonMaterials, SharedUniforms } from './materials';
import {
  CHUNK_COUNT,
  CHUNK_LENGTH,
  JOURNEY_LENGTH,
  PATH_HALF_WIDTH,
  TERRAIN_HALF_WIDTH,
  groundHeight,
  pathX,
} from './path';
import { buildChunkScatter, buildClearingScatter, type ChunkScatter, type CoverItem, type TreeItem } from './scatter';

const ACROSS = [-27, -21, -16, -12, -8, -5.5, -3.8, -2.7, -1.3, 0, 1.3, 2.7, 3.8, 5.5, 8, 12, 16, 21, 27];
const GROUND_ROWS = 14;
const PATH_ROWS = 18;
const TREE_CAPACITY = CHUNK_COUNT * 14 + 24;
const MAX_FIRST = Math.max(0, Math.ceil((JOURNEY_LENGTH + 1) / CHUNK_LENGTH) - CHUNK_COUNT);

interface ChunkSlot {
  index: number;
  start: number;
  end: number;
  scatter: ChunkScatter;
  ground: THREE.Mesh;
  path: THREE.Mesh;
}

interface SpeciesRuntime {
  choice: SeasonConfig['trees'][number];
  lod0: TreeGeometry;
  lod1?: TreeGeometry;
  bark0: THREE.InstancedMesh | null;
  leaf0: THREE.InstancedMesh | null;
  bark1: THREE.InstancedMesh | null;
  leaf1: THREE.InstancedMesh | null;
}

function buildGridGeometry(rows: number, cols: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const indices: number[] = [];
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function fillGroundGeometry(geometry: THREE.BufferGeometry, start: number, end: number): void {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const length = Math.max(0.001, end - start);
  for (let i = 0; i < GROUND_ROWS; i++) {
    const s = start + (length * i) / (GROUND_ROWS - 1);
    for (let j = 0; j < ACROSS.length; j++) {
      const d = ACROSS[j]!;
      const idx = i * ACROSS.length + j;
      pos.setXYZ(idx, pathX(s) + d, groundHeight(s, d), -s);
      uv.setXY(idx, d / 3.4, s / 3.4);
    }
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

function fillPathGeometry(geometry: THREE.BufferGeometry, start: number, end: number): void {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const length = Math.max(0.001, end - start);
  for (let i = 0; i < PATH_ROWS; i++) {
    const s = start + (length * i) / (PATH_ROWS - 1);
    const cx = pathX(s);
    pos.setXYZ(i * 2, cx - PATH_HALF_WIDTH, 0.032, -s);
    pos.setXYZ(i * 2 + 1, cx + PATH_HALF_WIDTH, 0.032, -s);
    uv.setXY(i * 2, 0, s * 0.6);
    uv.setXY(i * 2 + 1, 2.35, s * 0.6);
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

/** Scrolling 40 m trail chunks, instanced forest, ground cover and contact blobs. */
export class ChunkedWorld {
  readonly root = new THREE.Group();
  private readonly slots: ChunkSlot[] = [];
  private readonly species: SpeciesRuntime[] = [];
  private readonly treeItems: TreeItem[] = [];
  private readonly fixedTrees: TreeItem[] = [];
  private readonly clearing: ChunkScatter;
  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly lastCam = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);

  private readonly grass: THREE.InstancedMesh;
  private readonly ferns: THREE.InstancedMesh;
  private readonly flowers: THREE.InstancedMesh;
  private readonly rocks: THREE.InstancedMesh[];
  private readonly litter: THREE.InstancedMesh;
  private readonly blobs: THREE.InstancedMesh;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];

  private firstChunk = -1;
  private treesDirty = true;

  constructor(
    parent: THREE.Object3D,
    private readonly config: SeasonConfig,
    assets: SeasonAssets,
    common: CommonAssets,
    mats: SeasonMaterials,
    uniforms: SharedUniforms,
    private highQuality: boolean,
  ) {
    parent.add(this.root);
    void uniforms;
    this.clearing = buildClearingScatter(config);
    this.fixedTrees.push(...this.clearing.trees);

    // ---- recycled ground + path chunks --------------------------------------
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const gGeo = buildGridGeometry(GROUND_ROWS, ACROSS.length);
      const pGeo = buildGridGeometry(PATH_ROWS, 2);
      this.ownedGeometries.push(gGeo, pGeo);
      const ground = new THREE.Mesh(gGeo, mats.ground);
      ground.receiveShadow = true;
      ground.frustumCulled = false;
      ground.name = `GroundChunk${i}`;
      const path = new THREE.Mesh(pGeo, mats.path);
      path.receiveShadow = true;
      path.frustumCulled = false;
      path.name = `PathChunk${i}`;
      this.root.add(ground, path);
      this.slots.push({
        index: -1,
        start: 0,
        end: 0,
        scatter: this.emptyScatter(),
        ground,
        path,
      });
    }

    // ---- instanced trees, split by species and LOD ---------------------------
    for (let i = 0; i < config.trees.length; i++) {
      const choice = config.trees[i]!;
      const tree = assets.trees[i]!;
      const runtime: SpeciesRuntime = {
        choice,
        lod0: tree.lod0,
        lod1: tree.lod1,
        bark0: null,
        leaf0: null,
        bark1: null,
        leaf1: null,
      };
      const make = (geo: TreeGeometry | undefined, bark: boolean, lod0: boolean): THREE.InstancedMesh | null => {
        const geometry = bark ? geo?.bark : geo?.leaves;
        if (!geometry) return null;
        const material = bark ? mats.bark : mats.leafFor(geo?.leafMaterialName ?? '');
        const mesh = new THREE.InstancedMesh(geometry, material, TREE_CAPACITY);
        mesh.count = 0;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = lod0 && (bark || this.highQuality);
        mesh.receiveShadow = false;
        mesh.name = `${choice.name}_${bark ? 'bark' : 'leaf'}_${lod0 ? 'lod0' : 'lod1'}`;
        if (!bark) mesh.setColorAt(0, new THREE.Color(1, 1, 1));
        this.root.add(mesh);
        return mesh;
      };
      runtime.bark0 = make(runtime.lod0, true, true);
      runtime.leaf0 = make(runtime.lod0, false, true);
      runtime.bark1 = make(runtime.lod1, true, false);
      runtime.leaf1 = make(runtime.lod1, false, false);
      this.species.push(runtime);
    }

    // ---- instanced ground cover ---------------------------------------------
    const c = this.clearing;
    const grassCap = CHUNK_COUNT * config.scatter.grass.count + c.grass.length + 12;
    const fernCap = CHUNK_COUNT * config.scatter.ferns.count + c.ferns.length + 8;
    const flowerCap = CHUNK_COUNT * config.scatter.flowers.count + c.flowers.length + 8;
    const litterCap = CHUNK_COUNT * config.scatter.leaves.count + c.litter.length + 12;
    const rockCap = CHUNK_COUNT * config.scatter.rocks + c.rocks.length + 8;

    this.grass = this.makeCover(common.cover.grass, mats.groundCover.grass, grassCap, 'GrassInstances');
    this.ferns = this.makeCover(common.cover.fern, mats.groundCover.fern, fernCap, 'FernInstances');
    this.flowers = this.makeCover(common.cover.flowers, mats.groundCover.flower, flowerCap, 'FlowerInstances');
    this.rocks = [0, 1, 2].map((variant) => {
      const mesh = new THREE.InstancedMesh(common.cover.rocks[variant]!, mats.rock, rockCap);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = this.highQuality;
      mesh.name = `RockInstances${variant}`;
      this.root.add(mesh);
      return mesh;
    });

    // Flat quad mapped to atlas quadrant 6 (single leaf, bottom row, column 2).
    const litterGeo = new THREE.BufferGeometry();
    litterGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3));
    litterGeo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    litterGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 0.5, 0.75, 0.5, 0.75, 0.0, 0.5, 0.0], 2));
    litterGeo.setIndex([0, 2, 1, 0, 3, 2]);
    litterGeo.computeBoundingSphere();
    this.ownedGeometries.push(litterGeo);
    this.litter = new THREE.InstancedMesh(litterGeo, mats.groundCover.litter, litterCap);
    this.litter.count = 0;
    this.litter.frustumCulled = false;
    this.litter.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.litter.setColorAt(0, new THREE.Color(1, 1, 1));
    this.litter.name = 'LeafLitterInstances';
    this.root.add(this.litter);

    // ---- soft contact blobs under trees and big rocks -----------------------
    const blobGeo = new THREE.PlaneGeometry(1, 1);
    blobGeo.rotateX(-Math.PI / 2);
    this.ownedGeometries.push(blobGeo);
    const blobTex = blobTexture();
    this.ownedTextures.push(blobTex);
    const blobMat = new THREE.MeshBasicMaterial({
      map: blobTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      fog: true,
      toneMapped: false,
      color: config.id === 'winter' ? 0x5f6f8c : 0x1a140d,
    });
    this.ownedMaterials.push(blobMat);
    this.blobs = new THREE.InstancedMesh(blobGeo, blobMat, TREE_CAPACITY + 64);
    this.blobs.count = 0;
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 1;
    this.blobs.name = 'ContactBlobs';
    this.root.add(this.blobs);

    this.syncChunks(0, new THREE.Vector3(0, 1.5, 4));
  }

  private emptyScatter(): ChunkScatter {
    return { trees: [], grass: [], ferns: [], flowers: [], rocks: [], litter: [] };
  }

  private makeCover(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, name: string): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = false;
    mesh.name = name;
    this.root.add(mesh);
    return mesh;
  }

  private assignSlot(slot: ChunkSlot, chunkIndex: number): void {
    const start = chunkIndex * CHUNK_LENGTH;
    const end = Math.min(start + CHUNK_LENGTH, JOURNEY_LENGTH + 1);
    slot.index = chunkIndex;
    slot.start = start;
    slot.end = end;
    slot.scatter = buildChunkScatter(chunkIndex, this.config);
    const visible = end - start > 1;
    slot.ground.visible = visible;
    slot.path.visible = visible;
    if (visible) {
      fillGroundGeometry(slot.ground.geometry, start, end);
      fillPathGeometry(slot.path.geometry, start, end);
    }
  }

  /** Assign the visible chunk window. Chunks that fall behind are recycled ahead. */
  private syncChunks(s: number, cameraPosition: THREE.Vector3): void {
    const targetFirst = Math.max(0, Math.min(MAX_FIRST, Math.floor(Math.max(0, s) / CHUNK_LENGTH)));
    if (targetFirst === this.firstChunk) {
      this.updateTrees(cameraPosition, false);
      return;
    }
    this.firstChunk = targetFirst;
    const desired: number[] = [];
    for (let i = 0; i < CHUNK_COUNT; i++) desired.push(targetFirst + i); // may include 4, which is empty except 160..171
    for (const index of desired) {
      if (this.slots.some((slot) => slot.index === index)) continue;
      const slot = this.slots.find((candidate) => !desired.includes(candidate.index));
      if (slot) this.assignSlot(slot, index);
    }
    this.rebuildScatter();
    this.updateTrees(cameraPosition, true);
  }

  private writeCovers(
    mesh: THREE.InstancedMesh,
    items: CoverItem[],
    mode: 'plant' | 'rock' | 'litter',
    yOffset = 0,
  ): void {
    const count = Math.min(items.length, mesh.instanceMatrix.count);
    for (let i = 0; i < count; i++) {
      const item = items[i]!;
      this.dummy.position.set(item.x, item.y + yOffset, item.z);
      if (mode === 'litter') {
        this.dummy.rotation.set(item.tiltX ?? 0, item.rotY, item.tiltZ ?? 0);
        this.dummy.scale.set(item.scale, 1, item.scale);
      } else if (mode === 'rock') {
        this.dummy.rotation.set(0, item.rotY, 0);
        this.dummy.scale.set(item.scale * 1.08, item.scale, item.scale);
      } else {
        this.dummy.rotation.set(0, item.rotY, 0);
        this.dummy.scale.set(item.scale, item.scale * (0.9 + ((i * 37) % 11) / 55), item.scale);
      }
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
      if (mode === 'litter') {
        this.tmpColor.setHex(item.color ?? 0xffffff);
        mesh.setColorAt(i, this.tmpColor);
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private rebuildScatter(): void {
    const grass: CoverItem[] = [...this.clearing.grass];
    const ferns: CoverItem[] = [...this.clearing.ferns];
    const flowers: CoverItem[] = [...this.clearing.flowers];
    const rocks: CoverItem[] = [...this.clearing.rocks];
    const litter: CoverItem[] = [...this.clearing.litter];

    this.treeItems.length = 0;
    this.treeItems.push(...this.fixedTrees);
    for (const slot of this.slots) {
      if (slot.index < 0) continue;
      this.treeItems.push(...slot.scatter.trees);
      grass.push(...slot.scatter.grass);
      ferns.push(...slot.scatter.ferns);
      flowers.push(...slot.scatter.flowers);
      rocks.push(...slot.scatter.rocks);
      litter.push(...slot.scatter.litter);
    }

    this.writeCovers(this.grass, grass, 'plant', 0);
    this.writeCovers(this.ferns, ferns, 'plant', 0);
    this.writeCovers(this.flowers, flowers, 'plant', 0);
    this.writeCovers(this.litter, litter, 'litter', 0);
    for (let v = 0; v < 3; v++) {
      const subset = rocks.filter((rock) => (rock.variant ?? 0) === v);
      this.writeCovers(this.rocks[v]!, subset, 'rock', 0);
    }

    // Contact blobs: one per tree and one per large rock.
    let blobCount = 0;
    for (const tree of this.treeItems) {
      if (blobCount >= this.blobs.instanceMatrix.count) break;
      const size = 4.8 * tree.scale;
      this.dummy.position.set(tree.x, tree.y + 0.055, tree.z);
      this.dummy.rotation.set(0, tree.rotY, 0);
      this.dummy.scale.set(size, 1, size);
      this.dummy.updateMatrix();
      this.blobs.setMatrixAt(blobCount++, this.dummy.matrix);
    }
    for (const rock of rocks) {
      if (blobCount >= this.blobs.instanceMatrix.count) break;
      if (rock.scale < 0.55) continue;
      this.dummy.position.set(rock.x, rock.y + 0.07, rock.z);
      this.dummy.rotation.set(0, rock.rotY, 0);
      const size = 2.6 * rock.scale;
      this.dummy.scale.set(size, 1, size);
      this.dummy.updateMatrix();
      this.blobs.setMatrixAt(blobCount++, this.dummy.matrix);
    }
    this.blobs.count = blobCount;
    this.blobs.instanceMatrix.needsUpdate = true;
    this.treesDirty = true;
  }

  /** Distance-based LOD selection: LOD0 near, LOD1 mid, hidden in fog beyond. */
  private updateTrees(cameraPosition: THREE.Vector3, force: boolean): void {
    if (!force && !this.treesDirty && cameraPosition.distanceToSquared(this.lastCam) < 0.09) return;
    this.lastCam.copy(cameraPosition);
    this.treesDirty = false;
    const nearSq = this.config.lod.near * this.config.lod.near;
    const farSq = this.config.lod.far * this.config.lod.far;

    for (const rt of this.species) rt.bark0 && (rt.bark0.count = 0);
    let speciesIndex = -1;
    for (const rt of this.species) {
      speciesIndex++;
      let n0 = 0;
      let n1 = 0;
      const useLod1 = Boolean(rt.lod1 && rt.bark1);
      for (const item of this.treeItems) {
        if (item.species !== speciesIndex) continue;
        const dx = item.x - cameraPosition.x;
        const dz = item.z - cameraPosition.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > farSq) continue;
        const lod0 = distSq <= nearSq || !useLod1;
        let index: number;
        if (lod0) {
          if (n0 >= TREE_CAPACITY) continue;
          index = n0++;
        } else {
          if (n1 >= TREE_CAPACITY) continue;
          index = n1++;
        }
        this.dummy.position.set(item.x, item.y, item.z);
        this.dummy.rotation.set(0, item.rotY, 0);
        this.dummy.scale.setScalar(item.scale);
        this.dummy.updateMatrix();
        const bark = lod0 ? rt.bark0 : rt.bark1;
        const leaf = lod0 ? rt.leaf0 : rt.leaf1;
        bark?.setMatrixAt(index, this.dummy.matrix);
        if (leaf) {
          leaf.setMatrixAt(index, this.dummy.matrix);
          this.tmpColor.setRGB(item.jitter * 1.03, item.jitter, item.jitter * 0.92);
          leaf.setColorAt(index, this.tmpColor);
        }
      }
      if (rt.bark0) {
        rt.bark0.count = n0;
        rt.bark0.instanceMatrix.needsUpdate = true;
      }
      if (rt.leaf0) {
        rt.leaf0.count = n0;
        rt.leaf0.instanceMatrix.needsUpdate = true;
        if (rt.leaf0.instanceColor) rt.leaf0.instanceColor.needsUpdate = true;
      }
      if (rt.bark1) {
        rt.bark1.count = n1;
        rt.bark1.instanceMatrix.needsUpdate = true;
      }
      if (rt.leaf1) {
        rt.leaf1.count = n1;
        rt.leaf1.instanceMatrix.needsUpdate = true;
        if (rt.leaf1.instanceColor) rt.leaf1.instanceColor.needsUpdate = true;
      }
    }
  }

  /** Call every frame with the rover's distance s and the camera position. */
  update(s: number, cameraPosition: THREE.Vector3): void {
    this.syncChunks(s, cameraPosition);
  }

  /** Toggle expensive shadow casters when the quality tier changes. */
  setHighQuality(high: boolean): void {
    if (this.highQuality === high) return;
    this.highQuality = high;
    for (const rt of this.species) {
      if (rt.leaf0) rt.leaf0.castShadow = high;
    }
    for (const rock of this.rocks) rock.castShadow = high;
  }

  getDebugInfo() {
    return {
      chunks: this.slots.map((slot) => slot.index).sort((a, b) => a - b),
      visibleTrees: this.treeItems.length,
      fixedTrees: this.fixedTrees.length,
      grass: this.grass.count,
      ferns: this.ferns.count,
      flowers: this.flowers.count,
      rocks: this.rocks.reduce((n, mesh) => n + mesh.count, 0),
      litter: this.litter.count,
      blobs: this.blobs.count,
    };
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const geometry of this.ownedGeometries) geometry.dispose();
    for (const material of this.ownedMaterials) material.dispose();
    for (const texture of this.ownedTextures) texture.dispose();
  }
}

export type WorldTreeAsset = LoadedTree;

// Keep TERRAIN_HALF_WIDTH referenced for future scatter tuning and documentation.
void TERRAIN_HALF_WIDTH;
