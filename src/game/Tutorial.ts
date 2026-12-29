import type { World } from '../core/World';
import { t } from '../i18n';
import type { Hud } from '../ui/Hud';

type Step = 'call' | 'gather' | 'watch' | 'home' | 'done' | 'over';

/** The first half minute of level 1. Each step waits for the player to really do it. */
export class Tutorial {
  private step: Step = 'over';
  private world: World | null = null;
  private timer = 0;
  private greet = 0;

  constructor(private hud: Hud, private finished: () => void) {}

  get active(): boolean {
    return this.step !== 'over';
  }

  begin(world: World): void {
    this.world = world;
    this.step = 'call';
    // The level title has the stage to itself first.
    this.greet = 4;
    world.events.on('dogCalled', () => this.step === 'call' && this.go('gather'));
    world.events.on('actionStarted', ({ type }) => {
      if ((this.step === 'call' || this.step === 'gather') && type !== 'CALL' && type !== 'STOP') this.go(type === 'DRIVE_TO_PEN' ? 'done' : 'watch');
      else if (this.step === 'home' && type === 'DRIVE_TO_PEN') this.go('done');
    });
    world.events.on('actionDone', ({ type, remaining }) => {
      if (this.step === 'watch' && type === 'GATHER') this.go(remaining ? 'done' : 'home');
    });
    world.events.on('sheepSaved', () => {
      if (!this.active) return;
      this.step = 'done';
      this.hud.setLesson({ title: t('tutorial.done'), how: '', skip: false });
      this.timer = 4.5;
    });
  }

  skip(): void {
    if (!this.active) return;
    this.end();
    this.finished();
  }

  end(): void {
    this.step = 'over';
    if (this.world) this.world.clockHeld = false;
    this.world = null;
    this.hud.setLesson(null);
  }

  /** Redraws the current step, also after a language switch. */
  show(): void {
    const lesson = { skip: true } as const;
    if (this.step === 'call' && this.greet > 0) return;
    if (this.step === 'call') this.hud.setLesson({ ...lesson, title: t('tutorial.call'), how: t('tutorial.callHow'), call: true });
    else if (this.step === 'gather') this.hud.setLesson({ ...lesson, title: t('tutorial.gather'), how: t('tutorial.gatherHow') });
    else if (this.step === 'watch') this.hud.setLesson({ ...lesson, title: t('tutorial.watch'), how: '' });
    else if (this.step === 'home') this.hud.setLesson({ ...lesson, title: t('tutorial.home'), how: t('tutorial.homeHow') });
    else this.hud.setLesson(null);
  }

  /** What to suggest under the input during this step. */
  get hint(): string | null {
    return this.step === 'gather' ? t('hint.gather') : this.step === 'home' ? t('hint.home') : null;
  }

  private go(step: Step): void {
    this.step = step;
    this.show();
  }

  update(dt: number): void {
    if (!this.active || !this.world) return;
    // The storm waits until the player has given a first order.
    this.world.clockHeld = this.step === 'call' || this.step === 'gather';
    if (this.greet > 0) {
      this.greet -= dt;
      if (this.greet <= 0) this.show();
    }
    if (this.timer > 0) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.end();
        this.finished();
      }
    }
  }
}
