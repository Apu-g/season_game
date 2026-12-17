import * as THREE from 'three';

const MAX_PIXEL_RATIO = 1.5;
const CLEAR_COLOR = 0x07120f;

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
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  onFirstFrame?: () => void;

  private readonly container: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private readonly onContextLost: (event: Event) => void;
  private readonly onContextRestored: () => void;
  private firstFrameRendered = false;
  private disposed = false;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setClearColor(CLEAR_COLOR, 1);
    this.renderer.domElement.classList.add('webgl');
    this.renderer.domElement.setAttribute('aria-hidden', 'true');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CLEAR_COLOR);
    this.scene.fog = new THREE.FogExp2(0x0d211b, 0.028);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 120);
    this.camera.position.set(0, 1.6, 4);
    this.camera.lookAt(0, 1.2, 0);

    this.container.appendChild(this.renderer.domElement);
    this.resize();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);

    this.onContextLost = (event: Event) => {
      event.preventDefault();
      this.renderer.setAnimationLoop(null);
      document.documentElement.dataset.sceneReady = 'lost';
    };
    this.onContextRestored = () => {
      this.renderer.setAnimationLoop(this.render);
      document.documentElement.dataset.sceneReady = 'true';
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  start(): void {
    this.renderer.setAnimationLoop(this.render);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  getStats(): GameStats {
    const gl = this.renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const info = this.renderer.info;

    return {
      renderer: debugInfo
        ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER)),
      vendor: debugInfo
        ? String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL))
        : String(gl.getParameter(gl.VENDOR)),
      webglVersion: gl.getParameter(gl.VERSION) as number,
      drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      pixelRatio: this.renderer.getPixelRatio(),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      points: info.render.points,
      lines: info.render.lines,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
    };
  }

  private readonly render = (): void => {
    this.renderer.render(this.scene, this.camera);

    if (!this.firstFrameRendered) {
      this.firstFrameRendered = true;
      this.onFirstFrame?.();
    }
  };

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    this.renderer.setSize(width, height, false);
  }
}
