import type { GameState } from '../core/GameState';

/** Charges up over time once unlocked, then sends every dog berserk for a few seconds. */
export class FrenzySystem {
  private charge = 0;
  private remaining = 0;
  private lastReported = -1;
  private lastActive = false;
  private readonly state: GameState;

  constructor(state: GameState) {
    this.state = state;
  }

  get active(): boolean {
    return this.remaining > 0;
  }

  update(dtMs: number, paused: boolean): void {
    const f = this.state.stats.frenzy;
    if (!f.unlocked) return;
    const events = this.state.events;

    if (this.remaining > 0) {
      this.remaining -= dtMs;
      if (this.remaining <= 0) {
        this.remaining = 0;
        events.emit('frenzy:end', {});
      }
    } else if (!paused) {
      this.charge += dtMs;
      if (this.charge >= f.intervalMs) {
        this.charge = 0;
        this.remaining = f.durationMs;
        events.emit('frenzy:start', { durationMs: f.durationMs });
      }
    }

    const progress = this.remaining > 0 ? this.remaining / f.durationMs : this.charge / f.intervalMs;
    const rounded = Math.round(progress * 200) / 200;
    const active = this.remaining > 0;
    // Always report the start and end, even when the rounded progress stays the same.
    if (rounded !== this.lastReported || active !== this.lastActive) {
      this.lastReported = rounded;
      this.lastActive = active;
      events.emit('frenzy:charge', { progress, active: this.remaining > 0 });
    }
  }
}
