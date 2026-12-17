import * as THREE from 'three';
import type { SeasonConfig } from '../seasons/config';

const NOISE = /* glsl */ `
float sjHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float sjNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sjHash(i), sjHash(i + vec2(1.0, 0.0)), f.x),
             mix(sjHash(i + vec2(0.0, 1.0)), sjHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

const STREAM_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec3 p = position;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorldPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const STREAM_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform float uSpeed;
uniform float uFrozen;
varying vec2 vUv;
varying vec3 vWorldPos;
${NOISE}
void main() {
  vec2 p = vec2(vUv.x * 2.6, vUv.y * 1.35 - uTime * uSpeed * 0.45);
  float warp = sjNoise(p * 1.7 + vec2(0.0, uTime * 0.05));
  float n = sjNoise(p * 2.1 + warp * 1.4);
  float ripples = sjNoise(vec2(p.x * 7.0, p.y * 3.2 + warp));
  vec3 col = mix(uDeep, uShallow, smoothstep(0.25, 0.82, n));
  col = mix(col, uFoam, smoothstep(0.68, 0.92, ripples * 0.65 + n * 0.45) * 0.62);
  // reflected sky sheen along the centre
  col += vec3(0.08, 0.11, 0.12) * sjNoise(p * 1.3 + 7.0);
  float edge = smoothstep(0.28, 0.48, abs(vUv.x - 0.5));
  if (uFrozen > 0.5) {
    vec3 ice = vec3(0.80, 0.88, 0.97);
    float crack = smoothstep(0.55, 0.8, sjNoise(vec2(vUv.x * 13.0, vUv.y * 9.0)));
    col = mix(col, ice, edge * 0.86 + crack * 0.18);
  } else {
    col = mix(col, uFoam, edge * 0.22);
  }
  float alpha = mix(0.88, 0.97, edge);
  gl_FragColor = vec4(col, alpha);
}
`;

const FALL_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FALL_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform float uSpeed;
uniform float uFrozen;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 p = vec2(vUv.x * 4.0, vUv.y * 3.4 + uTime * uSpeed * (uFrozen > 0.5 ? 0.4 : 1.8));
  float n = sjNoise(vec2(p.x * 1.8, p.y * 1.4 + sjNoise(p * 2.0) * 0.7));
  float streaks = smoothstep(0.38, 0.80, n);
  float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
  vec3 col = mix(uShallow, uFoam, smoothstep(0.35, 0.82, streaks));
  if (uFrozen > 0.5) {
    float icicle = smoothstep(0.55, 0.8, sjNoise(vec2(vUv.x * 16.0, vUv.y * 5.0)));
    col = mix(col, vec3(0.86, 0.93, 1.0), 0.55 + icicle * 0.3);
  }
  // mist at the bottom and a soft fade at the top edge
  float mist = smoothstep(0.38, 0.0, vUv.y);
  float bottomFade = smoothstep(0.0, 0.06, vUv.y);
  float alpha = (0.50 + streaks * 0.42 + mist * 0.22) * edge * bottomFade;
  gl_FragColor = vec4(col + mist * 0.15, clamp(alpha, 0.0, 0.96));
}
`;

export function createStreamMaterial(config: SeasonConfig, time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: STREAM_VERTEX,
    fragmentShader: STREAM_FRAGMENT,
    uniforms: {
      uTime: time,
      uShallow: { value: new THREE.Color(config.water.shallow) },
      uDeep: { value: new THREE.Color(config.water.deep) },
      uFoam: { value: new THREE.Color(config.water.foam) },
      uSpeed: { value: config.water.speed },
      uFrozen: { value: config.water.frozenEdges ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
  });
}

export function createWaterfallMaterial(config: SeasonConfig, time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FALL_VERTEX,
    fragmentShader: FALL_FRAGMENT,
    uniforms: {
      uTime: time,
      uShallow: { value: new THREE.Color(config.water.shallow) },
      uFoam: { value: new THREE.Color(config.water.foam) },
      uSpeed: { value: config.water.speed },
      uFrozen: { value: config.water.frozenEdges ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
