import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { SeasonConfig, SeasonId } from '../seasons/config';
import type { TextureSet } from '../world/materials';

const TEXTURE_NAMES = ['cobblestone_floor_04', 'forest_ground_04', 'forest_leaves_04', 'snow_02', 'bark_brown_02'] as const;

export function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || './';
  return `${base}${path.replace(/^\.?\//, '')}`;
}

export interface CommonAssets {
  rover: THREE.Group;
  collectibles: THREE.Group;
  props: THREE.Group;
  mountains: THREE.Group;
  cover: {
    grass: THREE.BufferGeometry;
    fern: THREE.BufferGeometry;
    flowers: THREE.BufferGeometry;
    rocks: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
  };
  leafAtlas: THREE.Texture;
  leafAtlasImage: HTMLImageElement;
  textures: Record<string, TextureSet>;
  dispose(): void;
}

export interface TreeGeometry {
  bark?: THREE.BufferGeometry;
  leaves?: THREE.BufferGeometry;
  leafMaterialName?: string;
  triangles: number;
}

export interface LoadedTree {
  name: string;
  lod0: TreeGeometry;
  lod1?: TreeGeometry;
}

export interface SeasonAssets {
  id: SeasonId;
  envMap: THREE.Texture;
  trees: LoadedTree[];
  hero: TreeGeometry;
  bytes: number;
  dispose(): void;
}

type ProgressFn = (fraction: number) => void;

async function runTasks(tasks: Array<() => Promise<unknown>>, onProgress?: ProgressFn): Promise<void> {
  if (tasks.length === 0) {
    onProgress?.(1);
    return;
  }
  let done = 0;
  onProgress?.(0);
  await Promise.all(
    tasks.map(async (task) => {
      await task();
      done++;
      onProgress?.(done / tasks.length);
    }),
  );
  onProgress?.(1);
}

function makeGltfLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

function materialName(mesh: THREE.Mesh): string {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  return mat?.name ?? '';
}

function trianglesOf(geometry: THREE.BufferGeometry): number {
  return geometry.index ? geometry.index.count / 3 : (geometry.getAttribute('position')?.count ?? 0) / 3;
}


/**
 * Copy a mesh geometry into plain float attributes and bake the node world matrix in.
 * Meshopt-quantized GLBs store normalized integers in the accessor and the real size/offset
 * on the node, so neither can be used directly for instancing.
 */
export function bakeMeshGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  const src = mesh.geometry;
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal', 'uv'] as const;
  for (const name of names) {
    const attr = src.getAttribute(name) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
    if (!attr) continue;
    const size = attr.itemSize;
    const data = new Float32Array(attr.count * size);
    // BufferAttribute.getX/Y/Z already de-normalize quantized accessors in Three r187.
    for (let i = 0; i < attr.count; i++) {
      const base = i * size;
      data[base] = attr.getX(i);
      if (size > 1) data[base + 1] = attr.getY(i);
      if (size > 2) data[base + 2] = attr.getZ(i);
      if (size > 3) data[base + 3] = (attr as THREE.BufferAttribute).getW(i);
    }
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  if (src.index) out.setIndex(src.index.clone());
  out.applyMatrix4(mesh.matrixWorld);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

function parseTree(gltf: GLTF): { geometry: TreeGeometry; dispose: Array<{ dispose(): void }> } {
  const geometry: TreeGeometry = { triangles: 0 };
  const cleanup: Array<{ dispose(): void }> = [];
  // Meshopt-quantized GLBs keep their real size/offset in node transforms, so bake them in.
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = materialName(mesh);
    if (name.startsWith('Leaf_')) {
      geometry.leaves = bakeMeshGeometry(mesh);
      geometry.leafMaterialName = name;
      geometry.triangles += trianglesOf(geometry.leaves);
    } else if (name.toLowerCase().includes('bark')) {
      geometry.bark = bakeMeshGeometry(mesh);
      geometry.triangles += trianglesOf(geometry.bark);
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (mat) cleanup.push(mat);
    }
  });
  return { geometry, dispose: cleanup };
}

async function loadTree(
  loader: GLTFLoader,
  url: string,
): Promise<{ data: { geometry: TreeGeometry; dispose: Array<{ dispose(): void }> }; gltf: GLTF }> {
  const gltf = await loader.loadAsync(url);
  return { data: parseTree(gltf), gltf };
}

export class AssetStore {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly gltf = makeGltfLoader();
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly pmrem: THREE.PMREMGenerator;
  private common: CommonAssets | null = null;
  private loadingCommon: Promise<CommonAssets> | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
  }

  getCommon(): CommonAssets {
    if (!this.common) throw new Error('Common assets are not loaded yet.');
    return this.common;
  }

  async loadCommon(onProgress?: ProgressFn): Promise<CommonAssets> {
    if (this.common) {
      onProgress?.(1);
      return this.common;
    }
    if (this.loadingCommon) {
      const result = await this.loadingCommon;
      onProgress?.(1);
      return result;
    }

    this.loadingCommon = this.loadCommonInternal(onProgress);
    try {
      this.common = await this.loadingCommon;
      return this.common;
    } finally {
      this.loadingCommon = null;
    }
  }

  private async loadCommonInternal(onProgress?: ProgressFn): Promise<CommonAssets> {
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const textures: Record<string, TextureSet> = {};
    const cleanup: Array<{ dispose(): void }> = [];
    const tasks: Array<() => Promise<unknown>> = [];

    let rover!: THREE.Group;
    let collectibles!: THREE.Group;
    let props!: THREE.Group;
    let mountains!: THREE.Group;
    let coverScene!: THREE.Group;

    const loadGroup = (file: string, assign: (group: THREE.Group) => void) => {
      tasks.push(async () => {
        const gltf = await this.gltf.loadAsync(assetUrl(`assets/common/${file}.glb`));
        assign(gltf.scene);
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          cleanup.push(mesh.geometry);
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          // Common GLBs use runtime materials; their baked placeholder materials are unused.
          for (const mat of mats) {
            if (mat && !mat.name.startsWith('Leaf_') && mat.name !== 'Rock' && mat.name !== 'Mountain') cleanup.push(mat);
          }
        });
      });
    };

    loadGroup('rover', (g) => (rover = g));
    loadGroup('collectibles', (g) => (collectibles = g));
    loadGroup('props', (g) => (props = g));
    loadGroup('mountains', (g) => (mountains = g));
    loadGroup('groundcover', (g) => (coverScene = g));

    let atlas!: THREE.Texture;
    let atlasImage!: HTMLImageElement;
    tasks.push(async () => {
      atlas = await this.textureLoader.loadAsync(assetUrl('assets/common/leaf_atlas.png'));
      atlas.colorSpace = THREE.SRGBColorSpace;
      atlas.wrapS = THREE.ClampToEdgeWrapping;
      atlas.wrapT = THREE.ClampToEdgeWrapping;
      atlas.anisotropy = maxAniso;
      atlas.generateMipmaps = true;
      atlas.needsUpdate = true;
      atlasImage = atlas.image as HTMLImageElement;
    });

    for (const name of TEXTURE_NAMES) {
      tasks.push(async () => {
        const [map, normal, arm] = await Promise.all([
          this.textureLoader.loadAsync(assetUrl(`assets/common/textures/${name}_diff.jpg`)),
          this.textureLoader.loadAsync(assetUrl(`assets/common/textures/${name}_nor.jpg`)),
          this.textureLoader.loadAsync(assetUrl(`assets/common/textures/${name}_arm.jpg`)),
        ]);
        map.colorSpace = THREE.SRGBColorSpace;
        normal.colorSpace = THREE.NoColorSpace;
        arm.colorSpace = THREE.NoColorSpace;
        for (const tex of [map, normal, arm]) {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = maxAniso;
          tex.needsUpdate = true;
          cleanup.push(tex);
        }
        textures[name] = { map, normal, arm };
      });
    }

    await runTasks(tasks, onProgress);

    const meshByName = (name: string): THREE.Mesh => {
      let found: THREE.Mesh | null = null;
      coverScene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!found && mesh.isMesh && mesh.name === name) found = mesh;
      });
      if (!found) throw new Error(`Missing mesh "${name}" in groundcover.glb`);
      return found;
    };

    // Meshopt quantized GLBs store real size/offset on the node, so bake node transforms in.
    coverScene.updateMatrixWorld(true);
    const bakedGeometry = (name: string): THREE.BufferGeometry => {
      const mesh = meshByName(name);
      const geo = bakeMeshGeometry(mesh);
      cleanup.push(geo);
      return geo;
    };
    const cover = {
      grass: bakedGeometry('GrassTuft'),
      fern: bakedGeometry('Fern'),
      flowers: bakedGeometry('Wildflowers'),
      rocks: [bakedGeometry('RockA'), bakedGeometry('RockB'), bakedGeometry('RockC')] as [
        THREE.BufferGeometry,
        THREE.BufferGeometry,
        THREE.BufferGeometry,
      ],
    };
    for (const mesh of [meshByName('GrassTuft'), meshByName('Fern'), meshByName('Wildflowers'), meshByName('RockA'), meshByName('RockB'), meshByName('RockC')]) {
      cleanup.push(mesh.material as THREE.Material);
    }

    const assets: CommonAssets = {
      rover,
      collectibles,
      props,
      mountains,
      cover,
      leafAtlas: atlas,
      leafAtlasImage: atlasImage,
      textures,
      dispose: () => {
        const seen = new Set<unknown>();
        for (const item of cleanup) {
          if (!item || seen.has(item)) continue;
          seen.add(item);
          if (typeof item.dispose === 'function') item.dispose();
        }
      },
    };
    return assets;
  }

  /** Load exactly one season: HDRI + its non-hero trees (LOD0/LOD1) + the hero tree. */
  async loadSeason(id: SeasonId, config: SeasonConfig, onProgress?: ProgressFn): Promise<SeasonAssets> {
    const geometries: THREE.BufferGeometry[] = [];
    const trees = new Map<string, LoadedTree>();
    let hero!: TreeGeometry;
    let envMap!: THREE.Texture;
    let bytes = 0;

    interface Job {
      weight: number;
      run: () => Promise<void>;
    }
    const jobs: Job[] = [];

    jobs.push({
      weight: 3,
      run: async () => {
        const hdr = await new HDRLoader().loadAsync(assetUrl(config.hdri.replace(/^\.\//, '')));
        bytes += hdr.image?.data?.byteLength ?? 0;
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        envMap = this.pmrem.fromEquirectangular(hdr).texture;
        hdr.dispose();
      },
    });

    const loadOne = (file: string, weight: number, assign: (tree: TreeGeometry) => void, name: string) => {
      jobs.push({
        weight,
        run: async () => {
          const result = await loadTree(this.gltf, assetUrl(`assets/${id}/trees/${file}.glb`));
          for (const mat of result.data.dispose) mat.dispose();
          geometries.push(...[result.data.geometry.bark, result.data.geometry.leaves].filter((g): g is THREE.BufferGeometry => Boolean(g)));
          assign(result.data.geometry);
          bytes += (result.gltf.parser.json as { buffers?: Array<{ byteLength: number }> }).buffers?.reduce((n, b) => n + (b.byteLength ?? 0), 0) ?? 0;
          void name;
        },
      });
    };

    for (const choice of config.trees) {
      const entry: LoadedTree = { name: choice.name, lod0: { triangles: 0 } };
      trees.set(choice.name, entry);
      loadOne(choice.name, 2, (geo) => {
        const existing = trees.get(choice.name)!;
        existing.lod0 = geo;
        entry.lod0 = geo;
      }, choice.name);
      loadOne(`${choice.name}_lod1`, 1, (geo) => {
        const existing = trees.get(choice.name)!;
        existing.lod1 = geo;
        entry.lod1 = geo;
      }, `${choice.name}_lod1`);
    }
    loadOne(config.heroTree, 2, (geo) => (hero = geo), config.heroTree);

    const total = jobs.reduce((n, job) => n + job.weight, 0);
    let doneWeight = 0;
    onProgress?.(0);
    await Promise.all(
      jobs.map(async (job) => {
        await job.run();
        doneWeight += job.weight;
        onProgress?.(Math.min(1, doneWeight / total));
      }),
    );
    onProgress?.(1);

    return {
      id,
      envMap,
      trees: config.trees.map((choice) => trees.get(choice.name)!),
      hero,
      bytes,
      dispose: () => {
        envMap?.dispose();
        for (const geo of geometries) geo.dispose();
      },
    };
  }

  dispose(): void {
    this.common?.dispose();
    this.common = null;
    this.pmrem.dispose();
  }
}
