import './style.css';
import { Game } from './core/Game';

const PHASE = 'P0';
const container = document.querySelector<HTMLElement>('#scene');
const statusText = document.querySelector<HTMLElement>('#boot-status-text');
const statusEl = document.querySelector<HTMLElement>('#boot-status');

function setStatus(text: string, state: 'loading' | 'ready' | 'error'): void {
  if (statusText) statusText.textContent = text;
  if (statusEl) statusEl.dataset.state = state;
}

if (!container) {
  throw new Error('Missing #scene container.');
}

try {
  const game = new Game(container);
  window.__SEASON_JOURNEY__ = { phase: PHASE, game };

  game.onFirstFrame = () => {
    setStatus('Renderer live', 'ready');
    document.documentElement.dataset.sceneReady = 'true';
  };

  game.start();
  setStatus('Renderer live', 'ready');
  document.documentElement.dataset.sceneReady = 'true';
} catch (error) {
  console.error('[Season Journey] WebGL bootstrap failed.', error);
  setStatus('WebGL is not available', 'error');
  document.documentElement.dataset.sceneReady = 'error';
}
