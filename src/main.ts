import './style.css';
import { Game } from './core/Game';

const PHASE = 'P6';
const container = document.querySelector<HTMLElement>('#scene');

function showBootstrapError(error: unknown): void {
  const loading = document.getElementById('loading');
  const fatal = document.getElementById('fatal');
  const message = document.getElementById('fatal-message');
  if (loading) loading.classList.add('is-hidden');
  if (fatal) fatal.hidden = false;
  if (message) {
    const detail = error instanceof Error && error.message ? ` (${error.message})` : '';
    message.textContent = `WebGL 2 could not start${detail}. Try a recent browser with hardware acceleration turned on.`;
  }
  document.documentElement.dataset.sceneReady = 'error';
}

document.getElementById('fatal-retry')?.addEventListener('click', () => window.location.reload());

if (!container) {
  const error = new Error('Missing #scene container.');
  console.error('[Season Journey]', error);
  showBootstrapError(error);
} else {
  try {
    const game = new Game(container);
    window.__SEASON_JOURNEY__ = { phase: PHASE, game };
    game.onFirstFrame = () => {
      document.documentElement.dataset.sceneReady = 'true';
    };
    game.start();
  } catch (error) {
    console.error('[Season Journey] WebGL bootstrap failed.', error);
    showBootstrapError(error);
  }
}
