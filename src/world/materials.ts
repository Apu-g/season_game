import * as THREE from 'three';
import type { SeasonConfig } from '../seasons/config';

export interface SharedUniforms {
  time: { value: number };
}

export interface TextureSet {
  map: THREE.Texture;
  normal: THREE.Texture;
  arm: THREE.Texture;
}

export interface WorldPatchOptions {
  programKey: string;
  time?: { value: number };
  wind?: number;
  windHeight?: [number, number];
  snowCover?: number;
  snowColor?: string;
  wetness?: number;
  leaf?: boolean;
}

/**
 * Patch a MeshStandardMaterial with:
 *  - world-space position/normal varyings,
 *  - per-instance wind sway in the vertex shader (foliage / ferns / grass),
 *  - snow blending by world normal.y (no duplicate winter models),
 *  - procedural wet spots in the roughness/diffuse for cobblestones.
 */
export function applyWorldPatch(material: THREE.MeshStandardMaterial, options: WorldPatchOptions): void {
  const wind = options.wind ?? 0;
  const windHeight = options.windHeight ?? [1.8, 8.0];
  const snowCover = options.snowCover ?? 0;
  const snowColor = options.snowColor ?? '#eef4ff';
  const wetness = options.wetness ?? 0;
  const leaves = options.leaf ?? false;

  material.onBeforeCompile = (shader) => {
    if (options.time) shader.uniforms.uTime = options.time;
    shader.uniforms.uWind = { value: wind };
    shader.uniforms.uWindHeight = { value: new THREE.Vector2(windHeight[0], windHeight[1]) };
    shader.uniforms.uSnowCover = { value: snowCover };
    shader.uniforms.uSnowColor = { value: new THREE.Color(snowColor) };
    shader.uniforms.uWetness = { value: wetness };
    shader.uniforms.uLeafFlag = { value: leaves ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vSjWorldPos;
varying vec3 vSjWorldNormal;
uniform float uTime;
uniform float uWind;
uniform vec2 uWindHeight;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
  float sjPhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
#else
  float sjPhase = modelMatrix[3].x * 0.37 + modelMatrix[3].z * 0.23;
#endif
  float sjH = smoothstep(uWindHeight.x, uWindHeight.y, transformed.y);
  float sjSway = sin(uTime * 1.35 + sjPhase + transformed.y * 0.35) + 0.4 * sin(uTime * 2.7 + sjPhase * 1.9 + transformed.x * 0.6);
  transformed.x += sjSway * sjH * uWind;
  transformed.z += cos(uTime * 1.05 + sjPhase * 1.3) * sjH * uWind * 0.55;
  vec4 sjLocal = vec4(transformed, 1.0);
  vec3 sjNormal = objectNormal;
#ifdef USE_INSTANCING
  sjLocal = instanceMatrix * sjLocal;
  sjNormal = mat3(instanceMatrix) * sjNormal;
#endif
  vSjWorldPos = (modelMatrix * sjLocal).xyz;
  vSjWorldNormal = normalize(mat3(modelMatrix) * sjNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vSjWorldPos;
varying vec3 vSjWorldNormal;
uniform float uSnowCover;
uniform vec3 uSnowColor;
uniform float uWetness;
uniform float uLeafFlag;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  float sjUp = normalize(vSjWorldNormal).y;
  float sjSnow = smoothstep(0.32, 0.80, sjUp) * uSnowCover;
  float sjWetNoise = sin(vSjWorldPos.x * 0.85 + sin(vSjWorldPos.z * 0.65) * 1.9) * 0.5 + 0.5;
  sjWetNoise *= sin(vSjWorldPos.z * 1.37 + vSjWorldPos.x * 0.41) * 0.5 + 0.5;
  float sjWet = smoothstep(0.30, 0.72, sjWetNoise) * uWetness * (1.0 - uLeafFlag);
  diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, sjSnow);
  diffuseColor.rgb *= mix(1.0, 0.78, sjWet);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.72, sjSnow);
  roughnessFactor *= mix(1.0, 0.46, sjWet);`,
      );
  };

  material.customProgramCacheKey = () => options.programKey;
  material.needsUpdate = true;
}

export interface MaterialFactoryOptions {
  config: SeasonConfig;
  atlas: THREE.Texture;
  textures: Record<string, TextureSet>;
  uniforms: SharedUniforms;
}

/** Create a fresh set of materials for one loaded season. Dispose them on season switch. */
export class SeasonMaterials {
  readonly leaf: Record<string, THREE.MeshStandardMaterial> = {};
  readonly groundCover: Record<'grass' | 'fern' | 'flower' | 'litter', THREE.MeshStandardMaterial>;
  readonly bark: THREE.MeshStandardMaterial;
  readonly rock: THREE.MeshStandardMaterial;
  readonly ground: THREE.MeshStandardMaterial;
  readonly path: THREE.MeshStandardMaterial;
  readonly mountain: THREE.MeshStandardMaterial;
  readonly snowBlob: THREE.MeshStandardMaterial;
  readonly all: THREE.Material[] = [];

  constructor(opts: MaterialFactoryOptions) {
    const { config, atlas, textures, uniforms } = opts;
    const snowCover = config.snow.cover;

    // One leaf material per recognised atlas tint key in the season config.
    for (const [key, color] of Object.entries(config.leafColors)) {
      const mat = new THREE.MeshStandardMaterial({
        map: atlas,
        color,
        roughness: config.leafRoughness,
        metalness: 0,
        alphaTest: 0.4,
        transparent: false,
        side: THREE.DoubleSide,
        alphaToCoverage: true,
        dithering: true,
      });
      applyWorldPatch(mat, {
        programKey: `sj-leaf-${config.id}-${key}-${config.snow.foliage}`,
        time: uniforms.time,
        wind: 0.065 + config.ambience.wind * 0.2,
        windHeight: [1.6, 9.0],
        snowCover: config.snow.foliage,
        snowColor: config.snow.tint,
        leaf: true,
      });
      mat.name = `Leaf_${key}`;
      this.leaf[key] = mat;
      this.all.push(mat);
    }

    const cover = (
      key: 'grass' | 'fern' | 'flower' | 'litter',
      color: string,
      wind: number,
      height: [number, number],
      snowScale: number,
      roughness = 0.85,
    ) => {
      const mat = new THREE.MeshStandardMaterial({
        map: atlas,
        color,
        roughness,
        metalness: 0,
        alphaTest: 0.38,
        transparent: false,
        side: THREE.DoubleSide,
        alphaToCoverage: true,
        dithering: true,
      });
      applyWorldPatch(mat, {
        programKey: `sj-cover-${config.id}-${key}-${snowScale}`,
        time: uniforms.time,
        wind,
        windHeight: height,
        snowCover: snowCover * snowScale,
        snowColor: config.snow.tint,
        leaf: true,
      });
      this.all.push(mat);
      return mat;
    };

    this.groundCover = {
      grass: cover('grass', config.scatter.grass.color, 0.055, [0.08, 1.0], 0.75),
      fern: cover('fern', config.scatter.ferns.color, 0.05, [0.1, 1.1], 0.75),
      flower: cover('flower', config.scatter.flowers.color, 0.04, [0.1, 0.7], 0.35, 0.8),
      litter: cover('litter', '#ffffff', 0, [0, 1], 0.85, 0.9),
    };

    const barkTex = textures.bark_brown_02;
    this.bark = new THREE.MeshStandardMaterial({
      map: barkTex?.map ?? null,
      normalMap: barkTex?.normal ?? null,
      roughnessMap: barkTex?.arm ?? null,
      color: config.id === 'winter' ? '#8b908f' : config.id === 'spring' ? '#b8a698' : config.id === 'summer' ? '#9c8974' : '#b19373',
      roughness: 1.0,
      metalness: 0.0,
      normalScale: new THREE.Vector2(1.1, 1.1),
    });
    applyWorldPatch(this.bark, {
      programKey: `sj-bark-${config.id}-${snowCover}`,
      snowCover,
      snowColor: config.snow.tint,
    });
    this.all.push(this.bark);

    const groundTex = textures.forest_ground_04;
    this.rock = new THREE.MeshStandardMaterial({
      map: groundTex?.map ?? null,
      normalMap: groundTex?.normal ?? null,
      roughnessMap: groundTex?.arm ?? null,
      color: config.id === 'winter' ? '#8e96a6' : config.id === 'autumn' ? '#8b7b64' : '#7d8277',
      roughness: 1.0,
      metalness: 0.0,
      normalScale: new THREE.Vector2(1.25, 1.25),
    });
    applyWorldPatch(this.rock, {
      programKey: `sj-rock-${config.id}-${snowCover}`,
      snowCover: snowCover * 0.98,
      snowColor: config.snow.tint,
    });
    this.all.push(this.rock);

    const gTex = textures[config.ground.texture];
    this.ground = new THREE.MeshStandardMaterial({
      map: gTex?.map ?? null,
      normalMap: gTex?.normal ?? null,
      roughnessMap: gTex?.arm ?? null,
      color: config.ground.tint,
      roughness: config.ground.roughness,
      metalness: 0.0,
      normalScale: new THREE.Vector2(1.0, 1.0),
      dithering: true,
    });
    applyWorldPatch(this.ground, {
      programKey: `sj-ground-${config.id}`,
      snowCover: 0,
      snowColor: config.snow.tint,
    });
    this.all.push(this.ground);

    const pTex = textures.cobblestone_floor_04;
    this.path = new THREE.MeshStandardMaterial({
      map: pTex?.map ?? null,
      normalMap: pTex?.normal ?? null,
      roughnessMap: pTex?.arm ?? null,
      color: config.path.tint,
      roughness: 1.0,
      metalness: 0.02,
      normalScale: new THREE.Vector2(1.25, 1.25),
      dithering: true,
    });
    applyWorldPatch(this.path, {
      programKey: `sj-path-${config.id}`,
      wetness: config.path.wetness,
    });
    this.all.push(this.path);

    this.mountain = new THREE.MeshStandardMaterial({
      map: groundTex?.map ?? null,
      color: config.id === 'winter' ? '#8b9fbe' : config.id === 'autumn' ? '#7f8089' : '#7d8b98',
      roughness: 1.0,
      metalness: 0.0,
      flatShading: true,
    });
    applyWorldPatch(this.mountain, {
      programKey: `sj-mountain-${config.id}`,
      snowCover: config.id === 'winter' ? 0.95 : config.id === 'spring' ? 0.3 : 0.08,
      snowColor: config.snow.tint,
    });
    this.all.push(this.mountain);

    this.snowBlob = new THREE.MeshStandardMaterial({
      color: config.id === 'winter' ? '#c9d8ee' : '#7a7464',
      roughness: 0.95,
      metalness: 0,
    });
    this.all.push(this.snowBlob);
  }

  leafFor(materialName: string): THREE.MeshStandardMaterial {
    const key = materialName.startsWith('Leaf_') ? materialName.slice(5) : materialName;
    return this.leaf[key] ?? this.groundCover.fern;
  }

  dispose(): void {
    for (const mat of this.all) mat.dispose();
  }
}
