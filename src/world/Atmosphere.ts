import * as THREE from 'three';
import type { SeasonConfig } from '../seasons/config';
import { SkyDome } from './Sky';

/** Sky, image-based lighting, one warm directional sun with a rover-following shadow map, and fog. */
export class Atmosphere {
  readonly sky = new SkyDome();
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  readonly sunDirection = new THREE.Vector3(-0.4, 0.6, 0.4).normalize();
  private fog: THREE.FogExp2;

  constructor(private readonly scene: THREE.Scene) {
    this.fog = new THREE.FogExp2(0xb7c9de, 0.019);
    this.scene.fog = this.fog;
    this.scene.add(this.sky.mesh);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x445544, 0.6);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 75;
    this.sun.shadow.camera.left = -11;
    this.sun.shadow.camera.right = 11;
    this.sun.shadow.camera.top = 14;
    this.sun.shadow.camera.bottom = -12;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 2.5;
    this.sun.target = new THREE.Object3D();
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  }

  apply(config: SeasonConfig, envMap: THREE.Texture, exposure: number, environmentIntensity: number, quality: 'low' | 'high'): void {
    this.scene.environment = envMap;
    this.scene.environmentIntensity = environmentIntensity;
    this.scene.background = null;
    this.fog.color.set(config.fog.color);
    this.fog.density = config.fog.density;

    this.hemi.color.set(config.hemi.sky);
    this.hemi.groundColor.set(config.hemi.ground);
    this.hemi.intensity = config.hemi.intensity;

    this.sun.color.set(config.sun.color);
    this.sun.intensity = config.sun.intensity;
    this.sunDirection.set(...config.sun.direction).normalize();
    this.setQuality(quality);
    this.sky.apply(config);
    (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = environmentIntensity;
    void exposure;
  }

  /** Resize the single shadow map for the active quality tier. */
  setQuality(quality: 'low' | 'high'): void {
    const size = quality === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x === size) return;
    this.sun.shadow.mapSize.setScalar(size);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      // Force the shadow map to be re-created at the new resolution.
      (this.sun.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null;
    }
    this.sun.shadow.needsUpdate = true;
  }

  /** Keep the single shadow frustum centered on the action. */
  focusShadow(center: THREE.Vector3): void {
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(this.sunDirection, 34);
    this.sun.target.updateMatrixWorld();
  }

  update(cameraPosition: THREE.Vector3, time: number): void {
    this.sky.mesh.position.copy(cameraPosition);
    this.sky.update(time);
  }

  dispose(): void {
    this.sky.dispose();
    this.sun.shadow.map?.dispose();
    this.scene.remove(this.sky.mesh, this.hemi, this.sun, this.sun.target);
  }
}
