import Phaser from 'phaser';
import { artScale, seeded } from '../art/canvas';
import { FX } from '../art/fxArt';
import { CHAIR_SIZE, FLOWER_COLORS, GARDEN, flowerKey } from '../art/gardenArt';
import { sfx } from '../audio/Sfx';
import { GAME_WIDTH, LAWN, PANEL_TOP } from '../config/layout';
import { DEPTH, type Effects } from '../fx/Effects';
import type { BattleContext } from '../systems/BattleContext';

/** The trample map is a coarse grid over the lawn, stretched (and smoothed) over the grass. */
const CELL = 8;
const TOP = LAWN.top - 6;
const COLS = Math.ceil(GAME_WIDTH / CELL);
const ROWS = Math.ceil((PANEL_TOP - TOP) / CELL);
const TRAMPLE_KEY = 'garden-trample';

/** Seconds for fully flattened grass to stand up again, and for mud to dry out. */
const REGROW_S = 60;
const MUD_DRY_S = 80;
/** How long the trample overlay waits between redraws. */
const REDRAW_MS = 120;

/** Flowers go flat above this much trampling and stand back up below the second value. */
const FLOWER_SQUASH = 0.45;
const FLOWER_REGROW = 0.1;

const CHAIR_SCALE = 0.9;
const CHAIR_W = CHAIR_SIZE.w * CHAIR_SCALE;
/** How far a knocked-over chair may be shoved around from where it stood. */
const CHAIR_ROAM = 90;

type Mover = { x: number; y: number };

interface Flower {
  img: Phaser.GameObjects.Image;
  color: number;
  flat: boolean;
  phase: number;
}

interface Chair {
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  homeX: number;
  homeY: number;
  /** Where its feet are now (bottom centre while upright). */
  x: number;
  down: boolean;
  busy: boolean;
  nudgeMs: number;
}

/**
 * The lawn reacts to what happens on it: grass gets trodden flat (and muddy when it is wet) where the
 * dogs run, flowers get squashed, garden chairs tip over and get shoved around. It all recovers slowly,
 * and the chairs are set upright again when the next neighbor gets up.
 */
export class Garden {
  private readonly scene: Phaser.Scene;
  private readonly fx: Effects;
  private readonly wear = new Float32Array(COLS * ROWS);
  private readonly mud = new Float32Array(COLS * ROWS);
  /** Fixed per-cell variation so trodden patches look patchy rather than airbrushed. */
  private readonly grain = new Float32Array(COLS * ROWS);
  private readonly tex: Phaser.Textures.CanvasTexture;
  private readonly pixels: ImageData;
  private readonly flowers: Flower[] = [];
  private readonly chairs: Chair[] = [];
  private readonly petals: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly last = new WeakMap<object, Mover>();
  private redrawIn = 0;
  private time = 0;

  constructor(scene: Phaser.Scene, fx: Effects) {
    this.scene = scene;
    this.fx = fx;
    const rnd = seeded(23);
    for (let i = 0; i < this.grain.length; i++) this.grain[i] = 0.55 + rnd() * 0.9;

    if (scene.textures.exists(TRAMPLE_KEY)) scene.textures.remove(TRAMPLE_KEY);
    this.tex = scene.textures.createCanvas(TRAMPLE_KEY, COLS, ROWS)!;
    this.pixels = this.tex.getContext().createImageData(COLS, ROWS);
    // Just above the lawn (backdrop + 5), under the wet-lawn tint (backdrop + 5.5).
    scene.add.image(0, TOP, TRAMPLE_KEY).setOrigin(0).setDisplaySize(COLS * CELL, ROWS * CELL).setDepth(DEPTH.backdrop + 5.2);

    // Flower clumps on our side of the lawn.
    const fr = seeded(41);
    for (let i = 0; i < 34; i++) {
      const x = 18 + fr() * 760;
      const y = LAWN.top + 8 + fr() * (LAWN.bottom - LAWN.top + 4);
      const color = i % FLOWER_COLORS.length;
      const img = scene.add.image(x, y, flowerKey(color, false)).setOrigin(0.5, 1).setScale(artScale(0.62)).setDepth(y - 0.5);
      this.flowers.push({ img, color, flat: false, phase: fr() * Math.PI * 2 });
    }

    // A white plastic chair on our lawn, and his grubby green one by the barbecue.
    this.addChair(640, LAWN.top + 30, GARDEN.chairOurs, false);
    this.addChair(1458, LAWN.top + 66, GARDEN.chairHis, true);

    this.petals = scene.add.particles(0, 0, FX.confetti, {
      emitting: false,
      speed: { min: 40, max: 130 },
      angle: { min: 210, max: 330 },
      gravityY: 260,
      lifespan: { min: 450, max: 800 },
      scale: { start: 0.5, end: 0.2 },
      rotate: { start: 0, end: 360 },
    }).setDepth(DEPTH.groundFx + 2);
  }

  private addChair(x: number, y: number, key: string, facingRight: boolean): void {
    const img = this.scene.add.image(x, y, key).setOrigin(0.5, 1).setScale(artScale(CHAIR_SCALE) * (facingRight ? -1 : 1), artScale(CHAIR_SCALE)).setDepth(y);
    const shadow = this.scene.add.ellipse(x, y, CHAIR_W * 1.05, 10, 0x000000, 0.22).setDepth(DEPTH.backdrop + 5.3);
    this.chairs.push({ img, shadow, homeX: x, homeY: y, x, down: false, busy: false, nudgeMs: 0 });
  }

  /** Something heavy hit the ground: flatten the grass around it and knock over chairs in reach. */
  impact(x: number, y: number, radius: number): void {
    this.stamp(x, y, radius * 0.45, 0.7);
    for (const c of this.chairs) {
      if (Math.abs(c.x - x) < radius && Math.abs(c.homeY - y) < radius * 0.5) this.topple(c, c.x >= x ? 1 : -1);
    }
  }

  /** A new neighbor gets up: the chairs are put back where they belong. */
  tidy(): void {
    for (const c of this.chairs) {
      if (!c.down || c.busy) continue;
      c.busy = true;
      this.scene.tweens.add({
        targets: c.img,
        alpha: 0,
        duration: 220,
        onComplete: () => {
          c.img.setOrigin(0.5, 1).setRotation(0).setPosition(c.homeX, c.homeY).setScale(c.img.scaleX, 0).setAlpha(1);
          c.x = c.homeX;
          c.down = false;
          this.scene.tweens.add({
            targets: c.img,
            scaleY: artScale(CHAIR_SCALE),
            duration: 320,
            ease: 'Back.easeOut',
            onComplete: () => (c.busy = false),
          });
        },
      });
    }
  }

  update(dtMs: number, ctx: BattleContext): void {
    const s = dtMs / 1000;
    this.time += s;
    const world = ctx.world;

    // ---- who is walking where ----
    for (const dog of ctx.dogs) {
      if (!dog.active || dog.isHidden) continue;
      const v = this.track(dog, dog.x, dog.y);
      if (!v) continue;
      const r = 8 + 10 * dog.breed.scale;
      this.tread(dog.x, dog.y, r, v.dist * 0.015 * (0.6 + dog.breed.scale * 0.5), world.wetness);
      this.bump(dog.x, dog.y, v.vx, 22, 13);
    }
    const n = ctx.neighbor;
    if (n) {
      const v = this.track(n, n.x, n.y);
      if (v) {
        this.tread(n.x, n.y, 30, v.dist * 0.02, world.wetness);
        this.bump(n.x, n.y, v.vx, 55, 22);
      }
    }
    const cat = ctx.cat;
    if (cat) {
      const v = this.track(cat, cat.x, cat.y);
      if (v) {
        this.tread(cat.x, cat.y, 12, v.dist * 0.005, world.wetness);
        this.bump(cat.x, cat.y, v.vx, 22, 12);
      }
    }

    // ---- regrowing and drying ----
    const grow = s / REGROW_S;
    const dry = (s / MUD_DRY_S) * (1 - world.wetness * 0.8);
    for (let i = 0; i < this.wear.length; i++) {
      if (this.wear[i] > 0) this.wear[i] = Math.max(0, this.wear[i] - grow);
      if (this.mud[i] > 0) this.mud[i] = Math.max(0, this.mud[i] - dry);
    }
    this.redrawIn -= dtMs;
    if (this.redrawIn <= 0) {
      this.redrawIn = REDRAW_MS;
      this.redraw();
    }

    this.updateFlowers(world.wind);
    this.updateChairs(dtMs, world.wind);
  }

  // ---------- trampling ----------

  /** Returns how far a mover went since the last frame, or null if it stood still (or is new). */
  private track(who: object, x: number, y: number): { dist: number; vx: number } | null {
    const prev = this.last.get(who);
    if (!prev) {
      this.last.set(who, { x, y });
      return null;
    }
    const dx = x - prev.x;
    const dy = y - prev.y;
    prev.x = x;
    prev.y = y;
    const dist = Math.hypot(dx, dy);
    // Ignore jitter, and teleports (a dog popping out of its kennel).
    if (dist < 0.3 || dist > 60) return null;
    return { dist, vx: dx };
  }

  private tread(x: number, y: number, r: number, amount: number, wetness: number): void {
    this.stamp(x, y, r, amount);
    if (wetness > 0.25) this.stampMud(x, y, r * 0.8, amount * (wetness - 0.2) * 1.4);
  }

  private stamp(x: number, y: number, r: number, amount: number): void {
    this.paint(this.wear, x, y, r, amount);
  }

  private stampMud(x: number, y: number, r: number, amount: number): void {
    this.paint(this.mud, x, y, r, amount);
  }

  private paint(grid: Float32Array, x: number, y: number, r: number, amount: number): void {
    if (y < TOP - r || y > PANEL_TOP + r) return;
    const c0 = Math.max(0, Math.floor((x - r) / CELL));
    const c1 = Math.min(COLS - 1, Math.floor((x + r) / CELL));
    // The lawn is seen at an angle: footprints are flatter than they are wide.
    const ry = r * 0.55;
    const r0 = Math.max(0, Math.floor((y - ry - TOP) / CELL));
    const r1 = Math.min(ROWS - 1, Math.floor((y + ry - TOP) / CELL));
    for (let row = r0; row <= r1; row++) {
      const cy = TOP + (row + 0.5) * CELL;
      for (let col = c0; col <= c1; col++) {
        const cx = (col + 0.5) * CELL;
        const d = Math.hypot((cx - x) / r, (cy - y) / ry);
        if (d >= 1) continue;
        const i = row * COLS + col;
        grid[i] = Math.min(1, grid[i] + amount * (1 - d));
      }
    }
  }

  private wearAt(x: number, y: number): number {
    const col = Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL)));
    const row = Math.max(0, Math.min(ROWS - 1, Math.floor((y - TOP) / CELL)));
    return this.wear[row * COLS + col];
  }

  private redraw(): void {
    const px = this.pixels.data;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const i = row * COLS + col;
        const w = this.wear[i] * this.grain[i];
        const m = this.mud[i] * this.grain[i];
        // Our lush grass goes pale and strawy when trodden; his dead lawn goes dusty brown.
        const dead = Math.max(0, Math.min(1, (col * CELL - 900) / 300));
        let r = 214 - dead * 50, g = 204 - dead * 70, b = 112 - dead * 40;
        const aFlat = Math.min(0.7, w * 0.75);
        const aMud = Math.min(0.85, m * 0.9);
        const a = Math.min(0.88, aFlat + aMud);
        if (a > 0) {
          const k = aMud / a;
          r += (88 - r) * k;
          g += (58 - g) * k;
          b += (32 - b) * k;
        }
        const o = i * 4;
        px[o] = r;
        px[o + 1] = g;
        px[o + 2] = b;
        px[o + 3] = a * 255;
      }
    }
    this.tex.getContext().putImageData(this.pixels, 0, 0);
    this.tex.refresh();
  }

  // ---------- flowers ----------

  private updateFlowers(wind: number): void {
    const calm = Math.abs(wind);
    for (const f of this.flowers) {
      const w = this.wearAt(f.img.x, f.img.y - 2);
      if (!f.flat && w > FLOWER_SQUASH) this.squash(f);
      else if (f.flat && w < FLOWER_REGROW) this.regrow(f);
      if (!f.flat) {
        // Lean with the wind and sway, harder in a gust.
        const sway = Math.sin(this.time * (2.2 + calm * 2.5) + f.phase) * (0.04 + calm * 0.16);
        f.img.rotation = -wind * 0.3 + sway;
      }
    }
  }

  private squash(f: Flower): void {
    f.flat = true;
    this.scene.tweens.killTweensOf(f.img);
    f.img.setTexture(flowerKey(f.color, true)).setRotation(0).setScale(artScale(0.62));
    this.petals.setParticleTint(Phaser.Display.Color.HexStringToColor(FLOWER_COLORS[f.color]).color);
    this.petals.explode(5, f.img.x, f.img.y - 8);
    sfx.flowerSquash(f.img.x);
  }

  private regrow(f: Flower): void {
    f.flat = false;
    f.img.setTexture(flowerKey(f.color, false)).setScale(artScale(0.62), 0);
    this.scene.tweens.add({ targets: f.img, scaleY: artScale(0.62), duration: 900, ease: 'Back.easeOut' });
  }

  // ---------- chairs ----------

  /** Something moving at (x, y) runs into a chair. */
  private bump(x: number, y: number, vx: number, reachX: number, reachY: number): void {
    for (const c of this.chairs) {
      if (c.busy || Math.abs(c.homeY - y) > reachY || Math.abs(c.x - x) > reachX + CHAIR_W / 2) continue;
      const dir = Math.abs(vx) > 0.2 ? Math.sign(vx) : x < c.x ? 1 : -1;
      if (!c.down) this.topple(c, dir);
      else if (c.nudgeMs <= 0) this.nudge(c, dir);
    }
  }

  private topple(c: Chair, dir: number): void {
    if (c.down || c.busy) return;
    c.down = true;
    c.busy = true;
    const img = c.img;
    // Tip over the front or back legs on the side it falls towards.
    img.setOrigin(img.scaleX > 0 === dir > 0 ? 1 : 0, 1);
    img.x = c.x + (dir * CHAIR_W) / 2;
    c.x = img.x;
    this.scene.tweens.chain({
      targets: img,
      tweens: [
        { rotation: dir * 1.5, duration: 280, ease: 'Quad.easeIn' },
        {
          rotation: dir * 1.36,
          duration: 90,
          yoyo: true,
          ease: 'Sine.easeOut',
          onStart: () => {
            sfx.chairTopple(c.x);
            this.fx.dust(c.x + dir * 30, c.homeY, 6);
            if (Math.random() < 0.5) this.fx.floatText(c.x + dir * 30, c.homeY - 60, 'KLETTER!', '#ffffff', 20);
          },
        },
      ],
      onComplete: () => (c.busy = false),
    });
  }

  /** A dog runs into a chair that is already down and shoves it along. */
  private nudge(c: Chair, dir: number): void {
    const to = Phaser.Math.Clamp(c.x + dir * Phaser.Math.Between(8, 16), c.homeX - CHAIR_ROAM, c.homeX + CHAIR_ROAM);
    if (to === c.x) return;
    c.nudgeMs = 350;
    c.x = to;
    this.scene.tweens.add({ targets: c.img, x: to, duration: 160, ease: 'Quad.easeOut' });
    this.scene.tweens.add({ targets: c.img, rotation: c.img.rotation + dir * 0.05, duration: 80, yoyo: true });
  }

  private updateChairs(dtMs: number, wind: number): void {
    for (const c of this.chairs) {
      if (c.nudgeMs > 0) c.nudgeMs -= dtMs;
      // Keep the shadow under the chair, wider while it lies on its side.
      const b = c.img.getBounds();
      c.shadow.setPosition(b.centerX, c.homeY).setScale(b.width / CHAIR_W, 1);
      // Storm gusts blow standing chairs over.
      if (!c.down && Math.abs(wind) > 0.6 && Math.random() < (dtMs / 1000) * 0.06) this.topple(c, Math.sign(wind));
    }
  }
}
