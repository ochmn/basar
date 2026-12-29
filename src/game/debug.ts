import type { OnlineServices } from '../services/OnlineServices';
import { h } from '../ui/dom';
import type { Game } from './Game';

/** `?debug` shows the seed and frame statistics and exposes the game to the end-to-end tests. */
export const attachDebug = (game: Game, services: OnlineServices): void => {
  const box = h('pre', { id: 'debug' });
  document.body.append(box);
  (window as unknown as { basar: Game }).basar = game;
  setInterval(() => {
    const { fps, calls, triangles, ratio } = game.stage.stats;
    const { world } = game;
    box.textContent = [
      `seed ${world.seed}  level ${world.level.id}  ${game.phase}`,
      `${fps.toFixed(0)} fps  ${calls} calls  ${(triangles / 1000).toFixed(0)}k tris  ×${ratio.toFixed(2)}`,
      `storm ${world.weather.storm.toFixed(2)} ${world.weather.kind}  dog ${world.dog.state}`,
      `ai ${services.status.ai ?? 'offline'}  voice ${game.narrator.lastSource}`,
    ].join('\n');
  }, 250);
};
