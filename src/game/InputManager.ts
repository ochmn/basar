import type { Vec2 } from '../types';

export interface InputActions {
  /** Screen axes, right and down positive. */
  move(x: number, y: number): void;
  tap(nx: number, ny: number): void;
  zoom(delta: number): void;
  call(): void;
  whistle(): void;
  voice(): void;
  focusCommand(): void;
  quick(index: number): void;
  escape(): void;
  /** False while a menu or cinematic is up. */
  playing(): boolean;
}

const MOVE: Record<string, Vec2> = {
  KeyW: { x: 0, z: -1 }, ArrowUp: { x: 0, z: -1 }, KeyS: { x: 0, z: 1 }, ArrowDown: { x: 0, z: 1 },
  KeyA: { x: -1, z: 0 }, ArrowLeft: { x: -1, z: 0 }, KeyD: { x: 1, z: 0 }, ArrowRight: { x: 1, z: 0 },
};

/**
 * Keyboard, mouse and touch. Keys are read by position, so they work on a Mongolian layout too, and they are
 * ignored while the player types.
 */
export class InputManager {
  private held = new Set<string>();
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private downAt: { x: number; y: number; t: number } | null = null;

  constructor(private canvas: HTMLCanvasElement, private actions: InputActions) {
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    window.addEventListener('blur', this.release);
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.drag);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.up);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (actions.playing()) actions.zoom(e.deltaY);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  release = (): void => {
    this.held.clear();
    this.actions.move(0, 0);
  };

  private typing(e: KeyboardEvent): boolean {
    return e.target instanceof HTMLInputElement && e.target.type === 'text';
  }

  private keydown = (e: KeyboardEvent): void => {
    if (this.typing(e)) {
      if (e.code === 'Escape') (e.target as HTMLInputElement).blur();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') {
      if (!e.repeat) this.actions.escape();
      return;
    }
    if (!this.actions.playing()) return;
    if (MOVE[e.code]) {
      e.preventDefault();
      this.held.add(e.code);
      this.steer();
      return;
    }
    if (e.repeat) return;
    // A focused button keeps Enter and Space for itself only when reached with Tab.
    if ((e.code === 'Enter' || e.code === 'Space') && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return;
    switch (e.code) {
      case 'KeyE': this.actions.call(); break;
      case 'Space': this.actions.whistle(); break;
      case 'KeyV': this.actions.voice(); break;
      case 'Enter':
      case 'NumpadEnter': this.actions.focusCommand(); break;
      default: {
        const n = /^(?:Digit|Numpad)([1-5])$/.exec(e.code);
        if (!n) return;
        this.actions.quick(Number(n[1]) - 1);
      }
    }
    e.preventDefault();
  };

  private keyup = (e: KeyboardEvent): void => {
    if (this.held.delete(e.code)) this.steer();
  };

  private steer(): void {
    let x = 0;
    let y = 0;
    for (const k of this.held) {
      x += MOVE[k]!.x;
      y += MOVE[k]!.z;
    }
    this.actions.move(Math.sign(x), Math.sign(y));
  }

  private spread(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private down = (e: PointerEvent): void => {
    (document.activeElement as HTMLElement | null)?.blur();
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.downAt = this.pointers.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    this.pinch = this.spread();
  };

  private drag = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pointers.size === 2) {
      const now = this.spread();
      if (this.actions.playing()) this.actions.zoom((this.pinch - now) * 3.2);
      this.pinch = now;
    }
  };

  private up = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
    const d = this.downAt;
    this.downAt = null;
    if (e.type !== 'pointerup' || !d || !this.actions.playing()) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14 || performance.now() - d.t > 600) return;
    const r = this.canvas.getBoundingClientRect();
    this.actions.tap(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
}
