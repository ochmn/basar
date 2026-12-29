import { SCORE } from '../core/Config';

export const starsFor = (won: boolean, timeLeft: number, limit: number): 0 | 1 | 2 | 3 => {
  if (!won) return 0;
  const f = timeLeft / limit;
  return f > 0.4 ? 3 : f > 0.2 ? 2 : 1;
};

/** Every award is keyed, so nothing can be paid twice. */
export class ScoreSystem {
  private paid = new Map<string, number>();

  get total(): number {
    let t = 0;
    for (const v of this.paid.values()) t += v;
    return t;
  }

  private pay(key: string, points: number): void {
    if (!this.paid.has(key)) this.paid.set(key, points);
  }

  sheepSaved(id: number): void {
    this.pay(`sheep:${id}`, SCORE.sheep);
  }
  lambSaved(): void {
    this.pay('lamb', SCORE.lamb);
  }
  wolfChased(index: number): void {
    this.pay(`wolf:${index}`, SCORE.wolf);
  }
  finish(secondsLeft: number): void {
    this.pay('time', Math.floor(secondsLeft) * SCORE.second);
    this.pay('all', SCORE.all);
  }
}
