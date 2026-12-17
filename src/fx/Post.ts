import * as THREE from 'three';
import {
  BloomEffect,
  BrightnessContrastEffect,
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  RenderPass,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  type Effect,
} from 'postprocessing';
import type { SeasonConfig } from '../seasons/config';

export interface PostOptions {
  highQuality: boolean;
  allowDof: boolean;
}

/** HDR pipeline: bloom (emissives), grade, vignette, ACES tone mapping, SMAA, optional desktop DOF. */
export class PostPipeline {
  readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private mainPass: EffectPass;
  private dofEnabled: boolean;
  private readonly smaaPass: EffectPass;
  private readonly bloom: BloomEffect;
  private readonly brightness: BrightnessContrastEffect;
  private readonly hue: HueSaturationEffect;
  private readonly vignette: VignetteEffect;
  private readonly toneMapping: ToneMappingEffect;
  private readonly dof: DepthOfFieldEffect | null = null;
  private readonly focusPoint = new THREE.Vector3();
  private readonly focusDir = new THREE.Vector3();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    options: PostOptions,
  ) {
    // postprocessing applies tone mapping itself; the renderer must stay linear.
    renderer.toneMapping = THREE.NoToneMapping;
    this.composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: 0,
      depthBuffer: true,
    });

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.bloom = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 0.84,
      luminanceSmoothing: 0.24,
      intensity: 0.5,
      radius: 0.7,
      levels: options.highQuality ? 6 : 4,
    });
    this.brightness = new BrightnessContrastEffect({ brightness: 0, contrast: 0.05 });
    this.hue = new HueSaturationEffect({ hue: 0, saturation: 0.05 });
    this.vignette = new VignetteEffect({ offset: 0.3, darkness: 0.5 });
    this.toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    if (options.allowDof) {
      // Only constructed for fine-pointer desktop screens on the high tier.
      this.dof = new DepthOfFieldEffect(camera, { focusDistance: 8.5, focusRange: 8.0, bokehScale: 0.75 });
    }
    this.dofEnabled = Boolean(this.dof);
    this.mainPass = this.buildMainPass();
    this.composer.addPass(this.mainPass);

    this.smaaPass = new EffectPass(camera, new SMAAEffect());
    this.composer.addPass(this.smaaPass);
  }

  private buildMainPass(): EffectPass {
    const effects: Effect[] = [this.bloom, this.brightness, this.hue, this.vignette];
    if (this.dof && this.dofEnabled) effects.push(this.dof);
    effects.push(this.toneMapping);
    return new EffectPass(this.camera, ...effects);
  }

  /** Rebuild the main pass without DOF on the low tier. */
  setDofEnabled(enabled: boolean): void {
    if (!this.dof || this.dofEnabled === enabled) return;
    this.dofEnabled = enabled;
    this.composer.removePass(this.mainPass);
    this.mainPass = this.buildMainPass();
    this.composer.addPass(this.mainPass, 1);
  }

  applyConfig(config: SeasonConfig): void {
    this.renderer.toneMappingExposure = config.exposure;
    this.bloom.intensity = config.grade.bloomIntensity;
    this.bloom.luminanceMaterial.threshold = config.grade.bloomThreshold;
    this.bloom.mipmapBlurPass.radius = config.grade.bloomRadius;
    this.brightness.brightness = config.grade.brightness;
    this.brightness.contrast = config.grade.contrast;
    this.hue.saturation = config.grade.saturation;
    this.vignette.offset = config.vignette.offset;
    this.vignette.darkness = config.vignette.darkness;
  }

  setFocus(distance: number): void {
    if (!this.dof) return;
    this.camera.getWorldDirection(this.focusDir);
    this.focusPoint.copy(this.camera.position).addScaledVector(this.focusDir, Math.max(1, distance));
    this.dof.target = this.focusPoint;
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height, false);
  }

  render(deltaSeconds: number): void {
    this.composer.render(deltaSeconds);
  }

  setPassesEnabled(enabled: boolean): void {
    this.renderPass.enabled = enabled;
    this.mainPass.enabled = enabled;
    this.smaaPass.enabled = enabled;
  }

  dispose(): void {
    this.composer.dispose();
  }
}
