import { BRIDGE, HILL, MAP, riverCenterX } from '../core/Config';
import { clamp, smoothstep } from '../utils/math';
import { noise3 } from './sculpt';

export const WATER_LEVEL = -0.42;

/** Terrain height. Purely visual, gameplay is flat. */
export const groundHeight = (x: number, z: number): number => {
  const dHill = Math.hypot(x - HILL.x, (z - HILL.z) * 1.15) / HILL.r;
  let y = HILL.height * (1 - smoothstep(0, 1, dHill));
  y += noise3(x * 0.09, 3.3, z * 0.09) * 0.22;
  // Foothills rise beyond the playable steppe.
  const out = Math.max(Math.abs(x) - MAP.halfX - 3, -z - MAP.halfZ - 3, (z - MAP.halfZ - 6) * 0.35, 0);
  if (out > 0) y += Math.min(out * 0.16, 7) * (0.75 + 0.6 * noise3(x * 0.05, 8, z * 0.05)) + noise3(x * 0.13, 1, z * 0.13) * Math.min(out * 0.05, 1.3);
  const river = Math.abs(x - riverCenterX(z));
  const bank = smoothstep(1.35, 3.1, river);
  return y * smoothstep(1.6, 7, river) - 1.05 * (1 - bank);
};

const deck = (x: number): number => {
  const t = clamp((x - riverCenterX(BRIDGE.z)) / 3.7, -1, 1);
  return 0.12 + 0.42 * (1 - t * t);
};

export const onDeck = (x: number, z: number): boolean =>
  Math.abs(z - BRIDGE.z) < BRIDGE.halfWidth + 0.25 && Math.abs(x - riverCenterX(BRIDGE.z)) < 3.7;
export const deckHeight = deck;

/** Height characters stand on: the bridge deck where there is one. */
export const walkHeight = (x: number, z: number): number => (onDeck(x, z) ? Math.max(deck(x), groundHeight(x, z)) : groundHeight(x, z));
