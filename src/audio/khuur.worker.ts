import { ride, steppe, triumph } from './khuur';

/** Computes the score away from the main thread. The calm piece comes first because the menu needs it. */
for (const [name, make] of [['steppe', steppe], ['triumph', triumph], ['ride', ride]] as const) {
  const piece = make();
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage({ name, ...piece }, [piece.data.buffer as ArrayBuffer]);
}
