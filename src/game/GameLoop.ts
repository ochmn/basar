import { STEP } from '../core/Config';

/** Fixed simulation steps under a free-running display. Sleeps completely while the tab is hidden. */
export class GameLoop {
  /** Debug and test tool: simulation seconds per real second. */
  timeScale = 1;
  private last = 0;
  private acc = 0;
  private handle = 0;

  constructor(private step: (dt: number) => void, private frame: (dt: number, alpha: number) => void) {}

  start(): void {
    this.last = performance.now();
    cancelAnimationFrame(this.handle);
    this.handle = requestAnimationFrame(this.tick);
  }

  stop(): void {
    cancelAnimationFrame(this.handle);
  }

  private tick = (now: number): void => {
    this.handle = requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    // After a long stall the game slows down instead of leaping ahead.
    this.acc += dt * this.timeScale;
    while (this.acc >= STEP) {
      this.step(STEP);
      this.acc -= STEP;
    }
    this.frame(dt, this.acc / STEP);
  };
}
