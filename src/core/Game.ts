import * as THREE from 'three';
import { AssetStore, type CommonAssets, type SeasonAssets } from './assets';
import { AppUI, type SheetId, type TagChipPosition } from '../ui/AppUI';
import {
  DEFAULT_DATE,
  SEASONS,
  formatDisplayDate,
  parseISODate,
  seasonForDate,
  toISODate,
  type QualitySetting,
  type SeasonConfig,
  type SeasonId,
} from '../seasons/config';
import { Atmosphere } from '../world/Atmosphere';
import { ChunkedWorld } from '../world/ChunkedWorld';
import { Destination } from '../world/Destination';
import { SeasonMaterials } from '../world/materials';
import {
  JOURNEY_LENGTH,
  ROVER_DEST_LOCAL,
  ROVER_RADIUS,
  pathPoint,
  pathX,
  pathYaw,
  smoothstep,
} from '../world/path';
import { Rover } from '../entities/Rover';
import { Collectibles } from '../entities/Collectibles';
import { SeasonFx } from '../fx/Particles';
import { PostPipeline } from '../fx/Post';

const MAX_PIXEL_RATIO = 1.5;
const CLEAR_COLOR = 0x07120f;
const START_S = 5;
const RUN_SPEED = 6.3;
const SKIP_DURATION = 0.8;
const ARRIVE_BLEND = 1.7;
const MAX_LATERAL = 1.15;
const DEST_VISIBLE_AT = JOURNEY_LENGTH - 34;
const LOOK_YAW_MAX = THREE.MathUtils.degToRad(110);
const LOOK_PITCH_MIN = THREE.MathUtils.degToRad(-10);
const LOOK_PITCH_MAX = THREE.MathUtils.degToRad(35);

const SEASON_SAMPLE_DATES: Record<SeasonId, string> = {
  spring: '2028-04-15',
  summer: '2028-07-15',
  autumn: '2027-10-15',
  winter: '2027-12-31',
};

type Mode = 'loading' | 'run' | 'dest';
type Tier = 'low' | 'high';

interface ActiveSeason {
  id: SeasonId;
  config: SeasonConfig;
  assets: SeasonAssets;
  mats: SeasonMaterials;
  world: ChunkedWorld;
  destination: Destination;
  fx: SeasonFx;
  rover: Rover;
  collectibles: Collectibles;
}

export interface GameStats {
  renderer: string;
  vendor: string;
  webglVersion: number;
  drawingBuffer: [number, number];
  pixelRatio: number;
  drawCalls: number;
  triangles: number;
  points: number;
  lines: number;
  geometries: number;
  textures: number;
  fps: number;
  frameMs: number;
  quality: Tier;
  qualitySetting: QualitySetting;
  season: SeasonId;
  mode: Mode;
  s: number;
  progress: number;
  collected: number;
  totalPickups: number;
  tagsVisible: number;
  world: ReturnType<ChunkedWorld['getDebugInfo']> | null;
}

export interface GameState {
  date: string;
  season: SeasonId;
  mode: Mode;
  s: number;
  progress: number;
  collected: number;
  totalPickups: number;
  paused: boolean;
  lookActive: boolean;
  lookYawDeg: number;
  lookPitchDeg: number;
  quality: Tier;
  qualitySetting: QualitySetting;
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly ui: AppUI;
  onFirstFrame?: () => void;

  private readonly container: HTMLElement;
  private readonly assets: AssetStore;
  private readonly atmosphere: Atmosphere;
  private readonly post: PostPipeline;
  private readonly uniforms = { time: { value: 0 } };
  private readonly resizeObserver: ResizeObserver;

  private common: CommonAssets | null = null;
  private season: ActiveSeason | null = null;
  private seasonId: SeasonId = 'winter';
  private date: Date = new Date(2027, 11, 31, 12);
  private iso = DEFAULT_DATE;

  private mode: Mode = 'loading';
  private s = START_S;
  private lateral = 0;
  private lateralTarget = 0;
  private prevS = START_S;
  private paused = false;
  private lookActive = false;
  private lookYaw = 0;
  private lookPitch = 0;
  private arrivedLateral = 0;
  private arriveBlend = 0;
  private skipT = -1;
  private skipStart = START_S;
  private collected = 0;

  private readonly keys = { left: false, right: false };
  private dragging = false;
  private pointerId: number | null = null;
  private dragX = 0;
  private dragY = 0;

  private quality: Tier = 'high';
  private qualitySetting: QualitySetting = 'auto';
  private autoTuned = false;
  private tuneStart = 0;
  private readonly frameTimes: number[] = [];
  private fps = 0;
  private lastFrameMs = 16.7;

  private time = 0;
  private lastTimestamp = 0;
  private seasonToken = 0;
  private firstFrameDone = false;
  private running = false;
  private disposed = false;
  private tagsShown = 0;

  private readonly tmpV1 = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly tmpV3 = new THREE.Vector3();
  private readonly tmpV4 = new THREE.Vector3();
  private readonly tmpV5 = new THREE.Vector3();
  private readonly tmpPrevRover = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private readonly tagProjection: TagChipPosition[] = [];
  private runCamPos = new THREE.Vector3();
  private runCamLook = new THREE.Vector3();
  private destCamPos = new THREE.Vector3();
  private destCamLook = new THREE.Vector3();

  private readonly onKeyDown: (event: KeyboardEvent) => void;
  private readonly onKeyUp: (event: KeyboardEvent) => void;
  private readonly onPointerDown: (event: PointerEvent) => void;
  private readonly onPointerMove: (event: PointerEvent) => void;
  private readonly onPointerUp: (event: PointerEvent) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.ui = new AppUI();

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(CLEAR_COLOR, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.renderer.domElement.classList.add('webgl');
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = null;
    this.camera = new THREE.PerspectiveCamera(56, 1, 0.08, 320);
    this.camera.position.set(0, 1.7, 6);

    this.atmosphere = new Atmosphere(this.scene);
    this.post = new PostPipeline(this.renderer, this.scene, this.camera, {
      highQuality: true,
      allowDof: window.matchMedia('(pointer: fine)').matches,
    });
    this.assets = new AssetStore(this.renderer);

    // ---- initial date / quality from URL (QA deep links) ------------------------
    const params = new URLSearchParams(window.location.search);
    const dateParam = params.get('date');
    const seasonParam = params.get('season') as SeasonId | null;
    const initialIso =
      dateParam && parseISODate(dateParam)
        ? toISODate(parseISODate(dateParam)!)
        : seasonParam && SEASON_SAMPLE_DATES[seasonParam]
          ? SEASON_SAMPLE_DATES[seasonParam]
          : DEFAULT_DATE;
    const parsedDate = parseISODate(initialIso)!;
    this.date = parsedDate;
    this.iso = initialIso;
    this.seasonId = seasonForDate(parsedDate);

    const qualityParam = params.get('quality');
    if (qualityParam === 'low' || qualityParam === 'high' || qualityParam === 'auto') {
      this.qualitySetting = qualityParam;
    }
    this.quality = this.qualitySetting === 'low' ? 'low' : 'high';
    this.applyQualityVisuals();

    this.ui.setHandlers({
      onDateSelect: (iso) => void this.setDate(iso),
      onPause: () => this.togglePause(),
      onSkip: () => this.skip(),
      onLookAround: () => this.toggleLookAround(),
      onAgenda: () => this.onAgendaOpened(),
      onQuality: (setting) => this.setQuality(setting),
    });

    const initialConfig = SEASONS[this.seasonId]!;
    this.ui.createTags();
    this.ui.setDate(this.date, initialConfig);
    this.ui.setQuality(this.qualitySetting, this.quality);
    this.ui.showLoading(initialConfig.biome, formatDisplayDate(this.date), 'Loading the trail');

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();

    // ---- input ---------------------------------------------------------------------
    this.onKeyDown = (event) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
        this.keys.left = true;
        event.preventDefault();
      } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
        this.keys.right = true;
        event.preventDefault();
      } else if (event.key === ' ' || event.code === 'Space') {
        if (!this.ui.isSheetOpen) {
          this.togglePause();
          event.preventDefault();
        }
      } else if (event.key === 'l' || event.key === 'L') {
        if (this.mode === 'dest') this.toggleLookAround();
      }
    };
    this.onKeyUp = (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') this.keys.left = false;
      if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') this.keys.right = false;
    };
    this.onPointerDown = (event) => {
      if (this.ui.isSheetOpen) return;
      this.dragging = true;
      this.pointerId = event.pointerId;
      this.dragX = event.clientX;
      this.dragY = event.clientY;
      this.container.classList.add('is-dragging');
      try {
        this.container.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic events may not have an active pointer to capture.
      }
    };
    this.onPointerMove = (event) => {
      if (!this.dragging || event.pointerId !== this.pointerId) return;
      const dx = event.clientX - this.dragX;
      const dy = event.clientY - this.dragY;
      this.dragX = event.clientX;
      this.dragY = event.clientY;
      if (this.mode === 'run') {
        if (!this.paused) {
          this.lateralTarget = THREE.MathUtils.clamp(this.lateralTarget + dx * 0.013, -MAX_LATERAL, MAX_LATERAL);
        }
      } else if (this.mode === 'dest' && this.lookActive) {
        this.lookYaw = THREE.MathUtils.clamp(this.lookYaw - dx * 0.0065, -LOOK_YAW_MAX, LOOK_YAW_MAX);
        this.lookPitch = THREE.MathUtils.clamp(this.lookPitch + dy * 0.0048, LOOK_PITCH_MIN, LOOK_PITCH_MAX);
      }
    };
    this.onPointerUp = (event) => {
      if (event.pointerId !== this.pointerId) return;
      this.dragging = false;
      this.pointerId = null;
      this.container.classList.remove('is-dragging');
    };
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.container.addEventListener('pointerdown', this.onPointerDown);
    this.container.addEventListener('pointermove', this.onPointerMove);
    this.container.addEventListener('pointerup', this.onPointerUp);
    this.container.addEventListener('pointercancel', this.onPointerUp);

    // QA deep links: ?s=120, ?jump=destination, ?look=30,12
    const sParam = params.get('s');
    if (sParam !== null && Number.isFinite(Number(sParam))) {
      this.s = THREE.MathUtils.clamp(Number(sParam), START_S, JOURNEY_LENGTH);
    }
    const lookParam = params.get('look');
    if (lookParam) {
      const [yaw, pitch] = lookParam.split(',').map(Number);
      if (Number.isFinite(yaw)) this.lookYaw = THREE.MathUtils.clamp(THREE.MathUtils.degToRad(yaw!), -LOOK_YAW_MAX, LOOK_YAW_MAX);
      if (Number.isFinite(pitch)) {
        this.lookPitch = THREE.MathUtils.clamp(THREE.MathUtils.degToRad(pitch!), LOOK_PITCH_MIN, LOOK_PITCH_MAX);
      }
      if (yaw !== undefined || pitch !== undefined) this.lookActive = true;
    }
  }

  // ------------------------------------------------------------------ startup
  start(): void {
    if (this.running) return;
    this.running = true;
    this.renderer.setAnimationLoop(this.frame);
    void this.init().catch((error: unknown) => {
      console.error('[Season Journey] start-up failed.', error);
      document.documentElement.dataset.sceneReady = 'error';
      this.ui.showFatal(error instanceof Error ? error.message : 'Could not start the forest.');
    });
  }

  private async init(): Promise<void> {
    const token = ++this.seasonToken;
    const config = SEASONS[this.seasonId]!;
    const display = formatDisplayDate(this.date);

    this.ui.showLoading(config.biome, display, 'Loading shared assets');
    this.common = await this.assets.loadCommon((p) => {
      if (token === this.seasonToken) {
        this.ui.setLoading(0.04 + p * 0.34, config.biome, display, 'Loading shared assets');
      }
    });
    if (token !== this.seasonToken) return;

    this.ui.setLoading(0.4, config.biome, display, `Growing the ${config.shortName} forest`);
    const active = await this.buildSeason(this.seasonId, config, this.common, token, (p) => {
      if (token === this.seasonToken) {
        this.ui.setLoading(0.4 + p * 0.56, config.biome, display, `Growing the ${config.shortName} forest`);
      }
    });
    if (!active) return;

    this.ui.setLoading(0.985, config.biome, display, 'Lighting the sun');
    this.season = active;
    this.applySeason(active);

    const params = new URLSearchParams(window.location.search);
    const jump = params.get('jump');
    this.resetJourney(this.s);
    this.ui.setDate(this.date, config);
    this.ui.setQuality(this.qualitySetting, this.quality);
    if (jump === 'destination' || this.s >= JOURNEY_LENGTH - 0.01) {
      this.arrive(true);
    }
    this.ui.setProgress(this.progress());
  }

  private async buildSeason(
    id: SeasonId,
    config: SeasonConfig,
    common: CommonAssets,
    token: number,
    onProgress: (p: number) => void,
  ): Promise<ActiveSeason | null> {
    const assets = await this.assets.loadSeason(id, config, onProgress);
    if (token !== this.seasonToken) {
      assets.dispose();
      return null;
    }
    const mats = new SeasonMaterials({
      config,
      atlas: common.leafAtlas,
      textures: common.textures,
      uniforms: this.uniforms,
    });
    const tier: Tier = this.quality;
    const world = new ChunkedWorld(this.scene, config, assets, common, mats, this.uniforms, tier === 'high');
    const destination = new Destination(this.scene, config, assets, common, mats, this.uniforms, tier === 'high');
    const fx = new SeasonFx(this.scene, config, common.leafAtlasImage, tier === 'high');
    const rover = new Rover(this.scene, common, config);
    const collectibles = new Collectibles(this.scene, common);
    return { id, config, assets, mats, world, destination, fx, rover, collectibles };
  }

  private applySeason(active: ActiveSeason): void {
    const config = active.config;
    this.atmosphere.apply(config, active.assets.envMap, config.exposure, config.environmentIntensity, this.quality);
    this.post.applyConfig(config);
    this.post.setFocus(8.5);
    active.fx.setRaysVisible(config.godRays.enabled);
    active.collectibles.setTotal(this.collected);
  }

  private disposeSeason(active: ActiveSeason): void {
    active.world.dispose();
    active.destination.dispose();
    active.fx.dispose();
    active.rover.dispose();
    active.collectibles.dispose();
    active.mats.dispose();
    active.assets.dispose();
  }

  // ------------------------------------------------------------------ state changes
  async setDate(iso: string): Promise<void> {
    const parsed = parseISODate(iso);
    if (!parsed) {
      this.ui.showToast('Choose a valid date');
      return;
    }
    const nextIso = toISODate(parsed);
    const nextSeason = seasonForDate(parsed);
    this.date = parsed;
    this.iso = nextIso;

    if (nextSeason === this.seasonId && this.season) {
      const config = SEASONS[nextSeason]!;
      this.season.config = config;
      this.ui.setDate(parsed, config);
      this.ui.showToast(`Journey set to ${formatDisplayDate(parsed)}`);
      return;
    }
    if (!this.common) return;

    const config = SEASONS[nextSeason]!;
    const token = ++this.seasonToken;
    const display = formatDisplayDate(parsed);
    this.ui.setMode('loading');
    this.ui.setDate(parsed, config);
    this.ui.showLoading(config.biome, display, `Growing the ${config.shortName} forest`);

    try {
      const active = await this.buildSeason(nextSeason, config, this.common, token, (p) => {
        if (token === this.seasonToken) {
          this.ui.setLoading(0.06 + p * 0.9, config.biome, display, `Growing the ${config.shortName} forest`);
        }
      });
      if (!active) return;
      const previous = this.season;
      this.season = active;
      this.seasonId = nextSeason;
      this.applySeason(active);
      if (previous) this.disposeSeason(previous);
      this.resetJourney(START_S);
      this.ui.setDate(parsed, config);
      this.ui.setProgress(0);
      this.ui.setLoading(1, config.biome, display, 'Ready');
      this.ui.hideLoading();
    } catch (error) {
      console.error('[Season Journey] season load failed.', error);
      this.ui.hideLoading();
      this.ui.setDate(this.date, SEASONS[this.seasonId]!);
      this.ui.setMode(this.mode === 'loading' ? 'run' : this.mode);
      this.ui.showToast('Could not load that season');
    }
  }

  private resetJourney(startS: number): void {
    const active = this.season;
    this.mode = 'run';
    this.s = THREE.MathUtils.clamp(startS, START_S, JOURNEY_LENGTH);
    this.prevS = this.s;
    this.lateral = 0;
    this.lateralTarget = 0;
    this.paused = false;
    this.lookActive = false;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.arrivedLateral = 0;
    this.arriveBlend = 0;
    this.skipT = -1;
    this.collected = 0;
    this.keys.left = false;
    this.keys.right = false;
    this.tmpPrevRover.set(Number.POSITIVE_INFINITY, 0, 0);
    if (active) {
      active.collectibles.reset();
      active.collectibles.setVisible(true);
      active.collectibles.setTotal(0);
      active.destination.setActive(false);
      active.destination.root.updateMatrixWorld(true);
      this.placeRoverForRun(active, 0, 0);
      active.rover.advance(0);
      this.ui.setCollected(0, active.collectibles.pickups.length);
    }
    this.ui.setPaused(false);
    this.ui.setLookAround(false);
    this.ui.setMode('run');
  }

  private progress(): number {
    return THREE.MathUtils.clamp((this.s - START_S) / (JOURNEY_LENGTH - START_S), 0, 1);
  }

  private togglePause(): void {
    if (this.mode === 'loading') return;
    this.paused = !this.paused;
    this.ui.setPaused(this.paused);
  }

  private skip(): void {
    if (this.mode !== 'run' || this.skipT >= 0) return;
    this.paused = false;
    this.ui.setPaused(false);
    this.skipStart = this.s;
    this.skipT = 0;
  }

  private toggleLookAround(): void {
    if (this.mode !== 'dest') return;
    if (this.lookActive) {
      this.lookActive = false;
      this.lookYaw = 0;
      this.lookPitch = 0;
    } else {
      this.lookActive = true;
    }
    this.ui.setLookAround(this.lookActive);
  }

  private onAgendaOpened(): void {
    if (this.mode === 'run' && !this.paused) {
      this.paused = true;
      this.ui.setPaused(true);
    }
  }

  private arrive(instant = false): void {
    if (this.mode === 'dest') return;
    const active = this.season;
    this.mode = 'dest';
    this.paused = false;
    this.skipT = -1;
    this.arrivedLateral = this.lateral;
    this.arriveBlend = instant ? 1 : 0;
    this.tmpPrevRover.set(Number.POSITIVE_INFINITY, 0, 0);
    if (active) {
      active.destination.setActive(true);
      active.destination.root.updateMatrixWorld(true);
      active.collectibles.setVisible(false);
    }
    this.ui.setPaused(false);
    this.ui.setProgress(1);
    this.lookActive = false;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.ui.setLookAround(false);
    this.ui.setMode('dest');
    if (instant) this.updateArrivalRover(active, 1);
  }

  // ------------------------------------------------------------------ quality
  setQuality(setting: QualitySetting): void {
    this.qualitySetting = setting;
    this.autoTuned = false;
    this.frameTimes.length = 0;
    this.tuneStart = this.time;
    if (setting === 'low') this.quality = 'low';
    else if (setting === 'high') this.quality = 'high';
    else this.quality = 'high';
    this.applyQualityVisuals();
    this.ui.setQuality(this.qualitySetting, this.quality);
  }

  private applyQualityVisuals(): void {
    const base = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    this.renderer.setPixelRatio(this.quality === 'low' ? Math.min(base, 1.0) * 0.78 : base);
    this.atmosphere.setQuality(this.quality);
    this.post.setDofEnabled(this.quality === 'high');
    if (this.season) {
      this.season.world.setHighQuality(this.quality === 'high');
      this.season.fx.setLowQuality(this.quality === 'low');
    }
    if (this.renderer.domElement) {
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.renderer.setSize(w, h, false);
      this.post.setSize(w, h);
    }
  }

  private sampleFrame(dt: number): void {
    const ms = dt * 1000;
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.frameTimes.push(ms);
    if (this.frameTimes.length > 90) this.frameTimes.shift();
    if (this.frameTimes.length >= 20) {
      let sum = 0;
      for (const v of this.frameTimes) sum += v;
      const avg = sum / this.frameTimes.length;
      if (!this.autoTuned || this.qualitySetting !== 'auto') {
        this.lastFrameMs = avg;
        this.fps = 1000 / Math.max(0.01, avg);
      }
    }
    if (this.qualitySetting !== 'auto' || this.autoTuned) return;
    if (this.time - this.tuneStart < 1.6 || this.frameTimes.length < 45) return;
    const sorted = [...this.frameTimes].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 16;
    if (median > 24) {
      this.autoTuned = true;
      this.quality = 'low';
      this.lastFrameMs = median;
      this.applyQualityVisuals();
      this.ui.setQuality('auto', 'low');
    }
  }

  // ------------------------------------------------------------------ frame loop
  private readonly frame = (timestamp: number): void => {
    if (this.disposed) return;
    const dtRaw = this.lastTimestamp ? (timestamp - this.lastTimestamp) / 1000 : 1 / 60;
    this.lastTimestamp = timestamp;
    const dt = THREE.MathUtils.clamp(dtRaw, 0.001, 0.05);
    this.time += dt;

    const active = this.season;
    if (active) {
      this.sampleFrame(dtRaw < 0.5 ? dtRaw : dt);
      const dtGame = this.paused || this.mode !== 'run' ? 0 : dt;
      this.update(dt, dtGame, active);
      this.renderer.info.reset();
      this.post.render(dt);
    }

    if (!this.firstFrameDone && active) {
      this.firstFrameDone = true;
      this.ui.hideLoading();
      this.ui.setMode(this.mode);
      document.documentElement.dataset.sceneReady = 'true';
      this.onFirstFrame?.();
    }
  };

  private update(dt: number, dtGame: number, active: ActiveSeason): void {
    this.uniforms.time.value = this.time;
    const config = active.config;

    if (this.mode === 'run') {
      // ---- steering + forward motion -------------------------------------------
      if (dtGame > 0) {
        if (this.keys.left) this.lateralTarget = Math.max(-MAX_LATERAL, this.lateralTarget - 2.9 * dtGame);
        if (this.keys.right) this.lateralTarget = Math.min(MAX_LATERAL, this.lateralTarget + 2.9 * dtGame);
        this.lateral += (this.lateralTarget - this.lateral) * Math.min(1, dtGame * 9);
        if (this.skipT >= 0) {
          this.skipT += dt / SKIP_DURATION;
          const t = Math.min(1, this.skipT);
          const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          this.s = this.skipStart + (JOURNEY_LENGTH - this.skipStart) * ease;
        } else {
          this.s += RUN_SPEED * dtGame;
        }
        this.s = Math.min(JOURNEY_LENGTH, this.s);
      }
      const lateralDelta = this.lateralTarget - this.lateral;
      const bank = THREE.MathUtils.clamp(lateralDelta * 0.5, -0.32, 0.32);
      this.placeRoverForRun(active, this.lateral, bank);
      const travelled = Math.max(0, this.s - this.prevS);
      active.rover.advance(travelled);
      active.rover.update(this.time, this.paused ? 0 : 1);
      this.prevS = this.s;

      // collectibles + arrival
      const picked = active.collectibles.update(this.time, this.s, this.lateral, this.paused || this.skipT >= 0);
      if (picked) {
        this.collected++;
        active.collectibles.setTotal(this.collected);
        this.ui.setCollected(this.collected, active.collectibles.pickups.length);
      }
      active.destination.setActive(this.s > DEST_VISIBLE_AT);
      if (this.s >= JOURNEY_LENGTH - 0.0001) {
        this.prevS = JOURNEY_LENGTH;
        this.arrive(false);
      }
      this.ui.setProgress(this.progress());
      this.computeRunCamera(active, this.runCamPos, this.runCamLook);
      this.camera.position.copy(this.runCamPos);
      this.camera.lookAt(this.runCamLook);
      this.post.setFocus(8.5);
    } else if (this.mode === 'dest') {
      // ---- arrival blend + rover glide into place ---------------------------------
      if (this.arriveBlend < 1) this.arriveBlend = Math.min(1, this.arriveBlend + dt / ARRIVE_BLEND);
      this.updateArrivalRover(active, this.arriveBlend);
      active.rover.update(this.time, 0.35);
      active.destination.setActive(true);

      this.computeRunCamera(active, this.runCamPos, this.runCamLook);
      this.computeDestCamera(active, this.destCamPos, this.destCamLook);
      const t = smoothstep(0, 1, this.arriveBlend);
      this.camera.position.lerpVectors(this.runCamPos, this.destCamPos, t);
      this.camera.lookAt(this.tmpV5.lerpVectors(this.runCamLook, this.destCamLook, t));
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld(true);
      const focus = this.camera.position.distanceTo(active.destination.root.position) * 0.9;
      this.post.setFocus(focus);
    }

    const targetFov = this.mode === 'dest' ? 62 : 56;
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld(true);

    // ---- world, light, fog, FX ---------------------------------------------------
    active.world.update(this.s, this.camera.position);
    if (this.mode === 'run') {
      pathPoint(this.s + 3.5, this.lateral * 0.4, 0.4, this.tmpV1);
      this.atmosphere.focusShadow(this.tmpV1);
    } else {
      this.tmpV1.copy(active.destination.root.position);
      this.tmpV1.x += 0.8;
      this.tmpV1.z -= 4.2;
      this.tmpV1.y = 0.6;
      this.atmosphere.focusShadow(this.tmpV1);
    }
    this.atmosphere.update(this.camera.position, this.time);
    active.fx.setRaysVisible(config.godRays.enabled);

    if (this.mode === 'run') {
      pathPoint(this.s + 7, 0, 0, this.tmpV2);
      active.fx.update(this.time, this.tmpV2);
    } else {
      this.tmpV2.copy(active.destination.root.position);
      this.tmpV2.z -= 3.2;
      active.fx.update(this.time, this.tmpV2);
    }

    active.destination.root.updateMatrixWorld(true);
    active.destination.update(this.time, this.camera.position);

    // ---- DOM hanging tags ---------------------------------------------------------
    if (this.mode === 'dest') {
      this.projectTags(active);
    } else if (this.tagsShown > 0) {
      this.tagsShown = 0;
      this.ui.positionTags([]);
    }
  }

  private placeRoverForRun(active: ActiveSeason, lateral: number, bank: number): void {
    const pos = active.rover.position;
    pathPoint(this.s, lateral, ROVER_RADIUS + 0.03, pos);
    const heading = pathYaw(this.s);
    const steer = THREE.MathUtils.clamp((this.lateralTarget - lateral) * 0.35, -0.3, 0.3);
    active.rover.setPose(pos, heading + steer, bank);
  }

  private updateArrivalRover(active: ActiveSeason | null, blend: number): void {
    if (!active) return;
    const t = smoothstep(0, 1, Math.min(1, blend * 1.25));
    const start = this.tmpV3;
    pathPoint(JOURNEY_LENGTH, this.arrivedLateral, ROVER_RADIUS + 0.03, start);
    const end = this.tmpV4.set(
      pathX(JOURNEY_LENGTH) + ROVER_DEST_LOCAL.x,
      ROVER_RADIUS + 0.03,
      -JOURNEY_LENGTH + ROVER_DEST_LOCAL.z,
    );
    const pos = active.rover.position;
    pos.lerpVectors(start, end, t);
    const heading = pathYaw(JOURNEY_LENGTH) * (1 - t);
    if (Number.isFinite(this.tmpPrevRover.x)) {
      const moved = pos.distanceTo(this.tmpPrevRover);
      if (moved < 1) active.rover.advance(moved);
    }
    this.tmpPrevRover.copy(pos);
    active.rover.setPose(pos, heading, 0);
  }

  private computeRunCamera(active: ActiveSeason, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    void active;
    const s = this.s;
    pathPoint(s - 6.0, this.lateral * 0.4, 2.25, outPos);
    pathPoint(s + 5.4, this.lateral * 0.6, 0.82, outLook);
  }

  private computeDestCamera(active: ActiveSeason, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const root = active.destination.root.position;
    // Orbit around a pivot just above the rover so the camera never leaves the clearing.
    const pivotX = root.x + 0.65;
    const pivotY = 1.7;
    const pivotZ = root.z + 3.4;
    const radius = 7.0;
    const basePitch = -0.05;
    const pitch = this.lookPitch + basePitch;
    const cosP = Math.cos(pitch);
    outPos.set(
      pivotX + radius * cosP * Math.sin(this.lookYaw),
      pivotY + radius * Math.sin(pitch),
      pivotZ + radius * cosP * Math.cos(this.lookYaw),
    );
    outLook.set(root.x + 0.7, 3.15, root.z - 7.6);
  }

  private projectTags(active: ActiveSeason): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const tags = active.destination.tags;
    this.tagProjection.length = 0;
    let visibleCount = 0;
    for (let i = 0; i < tags.length; i++) {
      const tag = tags[i]!;
      tag.anchor.getWorldPosition(this.tmpV1);
      const dist = this.camera.position.distanceTo(this.tmpV1);
      this.tmpV2.copy(this.tmpV1).project(this.camera);
      const inFront = this.tmpV2.z > -1 && this.tmpV2.z < 1;
      const visible =
        inFront &&
        Math.abs(this.tmpV2.x) < 1.08 &&
        Math.abs(this.tmpV2.y) < 1.08 &&
        this.arriveBlend > 0.45;
      if (visible) visibleCount++;
      this.tagProjection.push({
        x: (this.tmpV2.x * 0.5 + 0.5) * width,
        y: (-this.tmpV2.y * 0.5 + 0.5) * height,
        scale: THREE.MathUtils.clamp(5.6 / Math.max(1, dist), 0.72, 1.12),
        visible,
      });
    }
    this.tagsShown = visibleCount;
    this.ui.positionTags(this.tagProjection);
  }

  // ------------------------------------------------------------------ QA / debug API
  jumpToDestination(instant = true): void {
    if (!this.season) return;
    this.s = JOURNEY_LENGTH;
    this.arrive(instant);
    this.ui.setProgress(1);
  }

  setS(value: number): void {
    if (this.mode !== 'run') this.resetJourney(THREE.MathUtils.clamp(value, START_S, JOURNEY_LENGTH));
    else this.s = THREE.MathUtils.clamp(value, START_S, JOURNEY_LENGTH);
    this.prevS = this.s;
    if (this.s >= JOURNEY_LENGTH - 0.001) this.arrive(true);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.ui.setPaused(paused);
  }

  setLook(yawDeg: number, pitchDeg: number, active = true): void {
    this.lookActive = active;
    this.lookYaw = THREE.MathUtils.clamp(THREE.MathUtils.degToRad(yawDeg), -LOOK_YAW_MAX, LOOK_YAW_MAX);
    this.lookPitch = THREE.MathUtils.clamp(THREE.MathUtils.degToRad(pitchDeg), LOOK_PITCH_MIN, LOOK_PITCH_MAX);
    this.ui.setLookAround(this.lookActive && this.mode === 'dest');
  }

  openSheet(id: SheetId): void {
    this.ui.openSheet(id);
  }

  closeSheet(): void {
    this.ui.closeSheet();
  }

  getState(): GameState {
    return {
      date: this.iso,
      season: this.seasonId,
      mode: this.mode,
      s: Number(this.s.toFixed(2)),
      progress: Number(this.progress().toFixed(3)),
      collected: this.collected,
      totalPickups: this.season?.collectibles.pickups.length ?? 0,
      paused: this.paused,
      lookActive: this.lookActive,
      lookYawDeg: Number(THREE.MathUtils.radToDeg(this.lookYaw).toFixed(1)),
      lookPitchDeg: Number(THREE.MathUtils.radToDeg(this.lookPitch).toFixed(1)),
      quality: this.quality,
      qualitySetting: this.qualitySetting,
    };
  }

  getStats(): GameStats {
    const gl = this.renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const info = this.renderer.info;
    return {
      renderer: debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER)),
      vendor: debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR)),
      webglVersion: gl.getParameter(gl.VERSION) as number,
      drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      pixelRatio: this.renderer.getPixelRatio(),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      points: info.render.points,
      lines: info.render.lines,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      fps: Number(this.fps.toFixed(1)),
      frameMs: Number(this.lastFrameMs.toFixed(2)),
      quality: this.quality,
      qualitySetting: this.qualitySetting,
      season: this.seasonId,
      mode: this.mode,
      s: Number(this.s.toFixed(2)),
      progress: Number(this.progress().toFixed(3)),
      collected: this.collected,
      totalPickups: this.season?.collectibles.pickups.length ?? 0,
      tagsVisible: this.tagsShown,
      world: this.season?.world.getDebugInfo() ?? null,
    };
  }

  // ------------------------------------------------------------------ lifecycle
  private resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const base = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    this.renderer.setPixelRatio(this.quality === 'low' ? Math.min(base, 1.0) * 0.78 : base);
    this.renderer.setSize(width, height, false);
    this.post.setSize(width, height);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.container.removeEventListener('pointerdown', this.onPointerDown);
    this.container.removeEventListener('pointermove', this.onPointerMove);
    this.container.removeEventListener('pointerup', this.onPointerUp);
    this.container.removeEventListener('pointercancel', this.onPointerUp);
    if (this.season) this.disposeSeason(this.season);
    this.season = null;
    this.atmosphere.dispose();
    this.post.dispose();
    this.assets.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
