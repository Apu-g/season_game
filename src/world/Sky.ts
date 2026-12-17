import * as THREE from 'three';
import type { SeasonConfig } from '../seasons/config';

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uBottom;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uTime;

void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.62, h));
  col = mix(col, uBottom, smoothstep(0.02, -0.42, h) * 0.86);
  // warm horizon band and a soft solar glow, no hard disc
  col += uSunColor * 0.12 * exp(-abs(h) * 9.0);
  float s = max(dot(dir, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(s, 18.0) * 0.28 + pow(s, 90.0) * 0.45);
  // very light dithering keeps the gradient from banding on 8-bit panels
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uTime * 0.0) * 43758.5453) - 0.5;
  col += dither * 0.008;
  gl_FragColor = vec4(col, 1.0);
}
`;

export class SkyDome {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uTop: { value: new THREE.Color('#33538d') },
        uHorizon: { value: new THREE.Color('#d5dbea') },
        uBottom: { value: new THREE.Color('#697d97') },
        uSunColor: { value: new THREE.Color('#ffe6c8') },
        uSunDir: { value: new THREE.Vector3(-0.4, 0.5, 0.3).normalize() },
        uTime: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const geometry = new THREE.SphereGeometry(220, 40, 20);
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'SkyDome';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -100;
  }

  apply(config: SeasonConfig): void {
    const u = this.material.uniforms;
    (u.uTop!.value as THREE.Color).set(config.sky.top);
    (u.uHorizon!.value as THREE.Color).set(config.sky.horizon);
    (u.uBottom!.value as THREE.Color).set(config.sky.bottom);
    (u.uSunColor!.value as THREE.Color).set(config.sky.sun);
    (u.uSunDir!.value as THREE.Vector3).set(...config.sun.direction).normalize();
  }

  update(time: number): void {
    this.material.uniforms.uTime!.value = time;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
