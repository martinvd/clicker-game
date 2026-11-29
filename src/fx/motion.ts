import Phaser from 'phaser';

/**
 * Small building blocks for procedural animation: springs for follow-through and wobble,
 * frame-rate independent smoothing, smooth noise instead of per-frame random jitter, and a pose
 * blender that removes the pops when a rig switches from one action to the next.
 */

/** Move `current` towards `target` exponentially; `rate` is how many "time constants" per second. */
export function approach(current: number, target: number, rate: number, dt: number): number {
  return target + (current - target) * Math.exp(-rate * dt);
}

/** Move `current` towards `target` at a fixed speed per second, without overshooting. */
export function moveToward(current: number, target: number, speed: number, dt: number): number {
  const d = target - current;
  const step = speed * dt;
  return Math.abs(d) <= step ? target : current + Math.sign(d) * step;
}

/** Smooth, organic wobble in [-1, 1]: a few detuned sines, so it never repeats visibly. */
export function wobble(t: number, seed = 0): number {
  return (Math.sin(t * 1.0 + seed) * 0.5 + Math.sin(t * 2.31 + seed * 1.7) * 0.3 + Math.sin(t * 4.07 + seed * 2.9) * 0.2);
}

export const smoothstep = (x: number): number => {
  const k = Phaser.Math.Clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
};

/** 0 -> 1 -> 0 hump, eased at both ends. */
export const hump = (x: number): number => Math.sin(Phaser.Math.Clamp(x, 0, 1) * Math.PI);

/** Wrap an angle difference into [-PI, PI]. */
export const wrapAngle = (a: number): number => Phaser.Math.Angle.Wrap(a);

/**
 * A damped spring around 0. Kick it with an impulse and it wobbles back: hit reactions,
 * landing squash, follow-through.
 */
export class Spring {
  value = 0;
  velocity = 0;

  private readonly stiffness: number;
  private readonly damping: number;

  /** `stiffness` sets the wobble speed, `damping` how quickly it settles (around 2*sqrt(stiffness) is no overshoot). */
  constructor(stiffness = 260, damping = 14) {
    this.stiffness = stiffness;
    this.damping = damping;
  }

  kick(impulse: number): void {
    this.velocity += impulse;
  }

  step(dt: number, target = 0): number {
    // Sub-step so stiff springs stay stable on long frames.
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const a = -this.stiffness * (this.value - target) - this.damping * this.velocity;
      this.velocity += a * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }

  reset(): void {
    this.value = 0;
    this.velocity = 0;
  }
}

type Channel = { get: () => number; set: (v: number) => void; angle?: boolean };

/**
 * Removes pops between actions ("inertialization"): each action keeps writing its own pose,
 * and when the action changes, the difference between the last shown pose and the new one is
 * faded out over a short time instead of jumping. Additive layers (breathing, hit reactions)
 * can ride on top.
 *
 * Per frame: begin() before any logic touches the rig, end() after everything has been posed.
 */
export class PoseBlender {
  private readonly shown: number[];
  private readonly offsets: number[];
  private readonly applied: number[];
  private blendMs = 0;
  private blendDur = 0;
  private pending = 0;
  private active = false;

  private readonly channels: Channel[];

  constructor(channels: Channel[]) {
    this.channels = channels;
    const n = channels.length;
    this.shown = new Array<number>(n).fill(0);
    this.offsets = new Array<number>(n).fill(0);
    this.applied = new Array<number>(n).fill(0);
  }

  /** Take back last frame's offsets, so the logic sees (and writes) its own pose. */
  begin(): void {
    if (!this.active) return;
    this.channels.forEach((c, i) => {
      if (this.applied[i] !== 0) c.set(c.get() - this.applied[i]);
      this.applied[i] = 0;
    });
  }

  /** Blend from the pose shown last frame into whatever is posed this frame, over `ms`. */
  transition(ms = 180): void {
    this.pending = Math.max(this.pending, ms);
  }

  /** Apply blend offsets plus optional additive values (same order as the channels). */
  end(dtMs: number, additive?: readonly number[]): void {
    const ch = this.channels;
    if (!this.active) {
      this.active = true;
      this.pending = 0;
      ch.forEach((c, i) => (this.shown[i] = c.get()));
    }
    if (this.pending > 0) {
      ch.forEach((c, i) => {
        const d = this.shown[i] - c.get();
        this.offsets[i] = c.angle ? wrapAngle(d) : d;
      });
      this.blendDur = this.pending;
      this.blendMs = 0;
      this.pending = 0;
    } else {
      this.blendMs += dtMs;
    }
    const k = this.blendDur > 0 ? 1 - smoothstep(this.blendMs / this.blendDur) : 0;
    ch.forEach((c, i) => {
      const off = this.offsets[i] * k + (additive?.[i] ?? 0);
      const base = c.get();
      if (off !== 0) c.set(base + off);
      this.applied[i] = off;
      this.shown[i] = base + off;
    });
  }

  /** Hand the rig over to something else (tweens): remove offsets and stop blending. */
  release(): void {
    this.begin();
    this.active = false;
    this.blendDur = 0;
    this.offsets.fill(0);
  }
}

/**
 * Replace the camera's random per-frame shake with a smooth one: a fast, decaying wobble
 * that feels like a thump instead of static. Same API: camera.shake(duration, intensity).
 */
export function installSmoothShake(camera: Phaser.Cameras.Scene2D.Camera): void {
  const shake = camera.shakeEffect as Phaser.Cameras.Scene2D.Effects.Shake & {
    _elapsed: number;
    _offsetX: number;
    _offsetY: number;
    effectComplete: () => void;
  };
  let seed = 0;
  const original = shake.start.bind(shake);
  shake.start = (duration, intensity, _force, callback, context) => {
    // A bigger hit takes over a smaller one that is still running; a smaller one never cuts a big one short.
    const strength = typeof intensity === 'number' ? intensity : (intensity?.x ?? 0.05);
    const current = shake.isRunning ? shake.intensity.x * (1 - shake.progress) : 0;
    if (shake.isRunning && strength < current) return camera;
    seed = Math.random() * 100;
    return original(duration, intensity, true, callback, context);
  };
  shake.update = (_time: number, delta: number) => {
    if (!shake.isRunning) return;
    shake._elapsed += delta;
    shake.progress = Phaser.Math.Clamp(shake._elapsed / shake.duration, 0, 1);
    if (shake._elapsed >= shake.duration) {
      shake.effectComplete();
      return;
    }
    // Strong at the start, easing out; the first frames kick hardest.
    const decay = (1 - shake.progress) ** 2;
    const t = shake._elapsed / 1000;
    const freq = 38;
    const amp = camera.width * shake.intensity.x * camera.zoom * decay * 0.8;
    const ampY = camera.height * shake.intensity.y * camera.zoom * decay * 0.8;
    shake._offsetX = wobble(t * freq, seed) * amp;
    shake._offsetY = wobble(t * freq * 1.13, seed + 5) * ampY;
  };
}
