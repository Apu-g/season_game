/// <reference types="vite/client" />

import type { Game } from './core/Game';

declare global {
  interface Window {
    __SEASON_JOURNEY__?: {
      phase: string;
      game: Game;
    };
  }
}

export {};
