import Phaser from 'phaser';
import { FX } from '../art/fxArt';
import { SCENERY } from '../art/sceneryArt';
import { SKY } from '../art/skyArt';
import { sfx } from '../audio/Sfx';
import { GAME_WIDTH, LAWN, PANEL_TOP } from '../config/layout';
import { ramp, type WorldClock } from '../systems/WorldClock';
import { DEPTH } from './Effects';

/** Where the neighbor's house is drawn; the lamp overlays use the same spot. */
export const HOUSE_POS = { x: 1160, y: LAWN.top - 312 } as const;

/** Color the whole battlefield is multiplied by, through the day. [hour, color] */
const LIGHT: ReadonlyArray<[number, number]> = [
  [0, 0x7a88c4],
  [4.5, 0x7a88c4],
  [6, 0xb08ab0],
  [7, 0xffc8a8],
  [9, 0xffffff],
  [16.5, 0xffffff],
  [18, 0xffd8a8],
  [19.5, 0xe8928a],
  [21, 0x8478b8],
  [22.5, 0x7a88c4],
  [24, 0x7a88c4],
];

/** Gray the light drifts toward under heavy cloud. */
const OVERCAST = 0x8a929e;

/** When each lamp in the house goes on in the evening and off in the morning. */
const LAMPS: ReadonlyArray<{ key: string; on: number; off: number; halo: { x: number; y: number; scale: number } }> = [
  { key: SKY.lampAttic, on: 18.6, off: 6.2, halo: { x: 205, y: 86, scale: 0.9 } },
  { key: SKY.lampBoards, on: 19.1, off: 7.0, halo: { x: 338, y: 204, scale: 1.4 } },
  { key: SKY.lampPorch, on: 19.6, off: 6.6, halo: { x: 232, y: 216, scale: 1.1 } },
];

function lerpColor(a: number, b: number, t: number): number {
  const ca = Phaser.Display.Color.IntegerToColor(a);
  const cb = Phaser.Display.Color.IntegerToColor(b);
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(ca, cb, 1, Math.max(0, Math.min(1, t)));
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
}

function lightAt(hour: number): number {
  for (let i = 1; i < LIGHT.length; i++) {
    const [h1, c1] = LIGHT[i];
    if (hour <= h1) {
      const [h0, c0] = LIGHT[i - 1];
      return lerpColor(c0, c1, (hour - h0) / (h1 - h0));
    }
  }
  return LIGHT[0][1];
}

/** True when `hour` falls in the stretch from `on` in the evening to `off` the next morning. */
const isLampTime = (hour: number, on: number, off: number) => hour >= on || hour < off;

interface Lamp {
  window: Phaser.GameObjects.Image;
  halo: Phaser.GameObjects.Image;
  on: boolean;
  def: (typeof LAMPS)[number];
}

/**
 * Draws the WorldClock: the sky moving from morning to night, the sun, lamps in the house,
 * rain, a wet lawn and lightning. The night sky (SCENERY.sky) stays underneath everything.
 */
export class Atmosphere {
  private readonly dusk: Phaser.GameObjects.Image;
  private readonly day: Phaser.GameObjects.Image;
  private readonly sun: Phaser.GameObjects.Image;
  private readonly horizon: Phaser.GameObjects.Image;
  private readonly overcast: Phaser.GameObjects.Rectangle;
  private readonly stormClouds: Phaser.GameObjects.Image[] = [];
  private readonly wetLawn: Phaser.GameObjects.Rectangle;
  private readonly light: Phaser.GameObjects.Rectangle;
  private readonly flash: Phaser.GameObjects.Rectangle;
  private readonly bolt: Phaser.GameObjects.Graphics;
  private readonly rain: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly splashes: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly lamps: Lamp[] = [];
  private lightningIn = 4000;
  private lastLight = -1;

  private readonly scene: Phaser.Scene;
  private readonly world: WorldClock;
  private readonly clouds: Phaser.GameObjects.Image[];

  constructor(scene: Phaser.Scene, world: WorldClock, clouds: Phaser.GameObjects.Image[]) {
    this.scene = scene;
    this.world = world;
    this.clouds = clouds;
    const base = DEPTH.backdrop;
    const skyBottom = LAWN.top + 10;
    // Between the night sky (base) and the rage overlay (base + 1).
    this.dusk = scene.add.image(0, 0, SKY.dusk).setOrigin(0).setDepth(base + 0.2);
    this.day = scene.add.image(0, 0, SKY.day).setOrigin(0).setDepth(base + 0.4);
    this.sun = scene.add.image(0, 0, SKY.sun).setDepth(base + 0.5);
    this.horizon = scene.add.image(0, 0, SKY.horizon).setOrigin(0).setDepth(base + 0.6);
    this.overcast = scene.add.rectangle(0, 0, GAME_WIDTH, skyBottom, 0x5c6470, 1).setOrigin(0).setDepth(base + 0.8).setAlpha(0);
    this.bolt = scene.add.graphics().setDepth(base + 1.5).setBlendMode(Phaser.BlendModes.ADD);
    // Heavy gray clouds that roll in with the rain, in front of the light ones.
    for (let i = 0; i < 7; i++) {
      const c = scene.add
        .image((i / 7) * (GAME_WIDTH + 300) - 150, 70 + (i % 3) * 50, SCENERY.cloud)
        .setScale(1.6 + (i % 3) * 0.4, 1.3 + (i % 2) * 0.3)
        .setTint(0x6e7684)
        .setAlpha(0)
        .setDepth(base + 2.5);
      c.setData('speed', 10 + (i % 4) * 6);
      this.stormClouds.push(c);
    }

    for (const def of LAMPS) {
      const window = scene.add.image(HOUSE_POS.x, HOUSE_POS.y, def.key).setOrigin(0).setDepth(base + 3.5).setAlpha(0);
      const halo = scene.add
        .image(HOUSE_POS.x + def.halo.x, HOUSE_POS.y + def.halo.y, SCENERY.windowGlow)
        .setScale(def.halo.scale)
        .setTint(0xffc060)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(DEPTH.overlayFx - 5)
        .setAlpha(0);
      const on = isLampTime(world.hour, def.on, def.off);
      if (on) {
        window.setAlpha(1);
        halo.setAlpha(0.45);
      }
      this.lamps.push({ window, halo, on, def });
    }

    // The lawn darkens and turns a little blue while it is soaked.
    this.wetLawn = scene.add.rectangle(0, LAWN.top - 4, GAME_WIDTH, PANEL_TOP - LAWN.top + 4, 0x1c2c50, 1).setOrigin(0).setDepth(base + 5.5).setAlpha(0);
    this.splashes = scene.add
      .particles(0, 0, FX.spark, {
        x: { min: 0, max: GAME_WIDTH },
        y: { min: LAWN.top - 10, max: PANEL_TOP },
        lifespan: { min: 160, max: 260 },
        speedX: { min: -50, max: 50 },
        speedY: { min: -90, max: -30 },
        gravityY: 500,
        scale: { start: 0.35, end: 0 },
        alpha: 0.7,
        tint: 0xcfe4ff,
        frequency: 30,
        quantity: 0,
      })
      .setDepth(DEPTH.groundFx + 1);
    this.rain = scene.add
      .particles(0, 0, SKY.rain, {
        x: { min: 0, max: GAME_WIDTH + 300 },
        y: { min: -60, max: -10 },
        lifespan: { min: 300, max: 430 },
        speedX: { min: -280, max: -240 },
        speedY: { min: 1550, max: 1750 },
        rotate: 9,
        scaleY: { min: 0.7, max: 1.2 },
        alpha: { start: 0.4, end: 0.25 },
        tint: 0xd8e6ff,
        frequency: 16,
        quantity: 0,
      })
      .setDepth(DEPTH.overlayFx - 7);

    // Everything below the UI is multiplied by the light of the hour.
    this.light = scene.add.rectangle(0, 0, GAME_WIDTH, PANEL_TOP, 0xffffff, 1).setOrigin(0).setDepth(DEPTH.overlayFx - 6).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.flash = scene.add.rectangle(0, 0, GAME_WIDTH, PANEL_TOP, 0xe8e4ff, 1).setOrigin(0).setDepth(DEPTH.overlayFx - 4).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);

    this.update(0);
  }

  /** 0..1: how much the fireflies should show. */
  get fireflies(): number {
    return this.world.night * (1 - this.world.rain);
  }

  update(realMs: number): void {
    const w = this.world;
    const h = w.hour;
    const s = realMs / 1000;

    // ---- sky ----
    const day = h < 12 ? ramp(h, 5.5, 8.5) : 1 - ramp(h, 17, 20);
    const dusk = h < 12 ? ramp(h, 4.8, 6.4) * (1 - ramp(h, 7.6, 9.2)) : ramp(h, 16.4, 18) * (1 - ramp(h, 19.6, 21.6));
    this.day.setAlpha(day);
    this.dusk.setAlpha(Math.max(dusk, day));
    this.horizon.setAlpha(Math.max(day, dusk * 0.95));
    this.horizon.setTint(lerpColor(0xb07888, 0xffffff, day));

    // The sun arcs from left to right between 5:30 and 20:30, sinking behind the hills.
    const p = (h - 5.5) / 15;
    const sunUp = p > 0 && p < 1;
    this.sun.setVisible(sunUp);
    if (sunUp) {
      this.sun.setPosition(60 + p * (GAME_WIDTH - 120), 370 - Math.sin(p * Math.PI) * 240);
      const low = 1 - Math.sin(p * Math.PI);
      this.sun.setTint(lerpColor(0xffffff, 0xff9050, low * low));
      this.sun.setAlpha(Math.max(day, dusk) * (1 - 0.85 * w.cloud));
    }

    this.overcast.setAlpha((w.cloud * 0.25 + w.rain * 0.25 + w.storm * 0.15) * (0.3 + 0.7 * Math.max(day, dusk)));
    for (const c of this.stormClouds) {
      c.x += (c.getData('speed') as number) * (1 + w.storm) * s;
      if (c.x > GAME_WIDTH + 300) c.x = -300;
      c.setAlpha(Math.min(0.95, w.cloud * 0.6 + w.rain * 0.35));
    }
    const cloudTint = lerpColor(lerpColor(0xffd0e0, 0xffffff, day), 0x9aa2b0, w.rain);
    for (const c of this.clouds) c.setTint(cloudTint);

    // ---- light of the hour, grayed by the weather ----
    const gray = Math.min(0.75, w.cloud * 0.3 + w.rain * 0.3 + w.storm * 0.2);
    const color = lerpColor(lightAt(h), OVERCAST, gray * (0.4 + 0.6 * day));
    if (color !== this.lastLight) {
      this.light.setFillStyle(color, 1);
      this.lastLight = color;
    }
    this.wetLawn.setAlpha(w.wetness * 0.28);

    // ---- lamps ----
    for (const lamp of this.lamps) {
      const want = isLampTime(h, lamp.def.on, lamp.def.off);
      if (want !== lamp.on) {
        lamp.on = want;
        this.switchLamp(lamp, want);
      }
      if (lamp.on) lamp.halo.alpha = 0.4 + Math.sin(this.scene.time.now / 700 + lamp.def.on) * 0.04;
    }

    // ---- rain ----
    this.rain.quantity = Math.round(w.rain * 7);
    this.splashes.quantity = Math.round(w.rain * 4);
    if (w.rain > 0.03) sfx.rain(w.rain);

    // ---- lightning ----
    if (w.storm > 0.5) {
      this.lightningIn -= realMs;
      if (this.lightningIn <= 0) {
        this.lightningIn = Phaser.Math.Between(4500, 11000);
        this.strike();
      }
    } else {
      this.lightningIn = Math.max(this.lightningIn, 2500);
    }
  }

  private switchLamp(lamp: Lamp, on: boolean): void {
    this.scene.tweens.killTweensOf([lamp.window, lamp.halo]);
    if (on) {
      // A quick flicker as the switch goes.
      this.scene.tweens.chain({
        targets: lamp.window,
        tweens: [
          { alpha: 0.7, duration: 50 },
          { alpha: 0.1, duration: 60 },
          { alpha: 1, duration: 90 },
        ],
      });
      this.scene.tweens.add({ targets: lamp.halo, alpha: 0.45, delay: 110, duration: 200 });
    } else {
      this.scene.tweens.add({ targets: [lamp.window, lamp.halo], alpha: 0, duration: 250 });
    }
  }

  /** A bolt somewhere over the street, a flash over the whole yard and, a moment later, thunder. */
  strike(): void {
    const x = Phaser.Math.Between(80, GAME_WIDTH - 80);
    const near = Math.random();
    this.drawBolt(x, 340 - near * 40);
    this.flash.setAlpha(0);
    this.scene.tweens.killTweensOf(this.flash);
    const peak = 0.25 + near * 0.35;
    this.scene.tweens.chain({
      targets: this.flash,
      tweens: [
        { alpha: peak, duration: 30 },
        { alpha: peak * 0.15, duration: 80 },
        { alpha: peak * 0.8, duration: 40 },
        { alpha: 0, duration: 420, ease: 'Quad.easeOut' },
      ],
    });
    this.scene.time.delayedCall(260, () => this.bolt.clear());
    // Sound is slower than light: far strikes rumble in later.
    this.scene.time.delayedCall(150 + (1 - near) * 1800, () => {
      sfx.thunder(x, near);
      if (near > 0.6) this.scene.cameras.main.shake(260, 0.004 * near);
    });
  }

  private drawBolt(x: number, bottom: number): void {
    const g = this.bolt;
    g.clear();
    const path = (x0: number, y0: number, y1: number, jag: number): Phaser.Math.Vector2[] => {
      const pts = [new Phaser.Math.Vector2(x0, y0)];
      let px = x0;
      const steps = 10;
      for (let i = 1; i <= steps; i++) {
        px += Phaser.Math.Between(-jag, jag);
        pts.push(new Phaser.Math.Vector2(px, y0 + ((y1 - y0) * i) / steps));
      }
      return pts;
    };
    const main = path(x, 0, bottom, 26);
    const branches = [3, 6].map((i) => path(main[i].x, main[i].y, main[i].y + Phaser.Math.Between(60, 120), 18));
    for (const [width, color, alpha] of [[9, 0x9b8cff, 0.35], [3.5, 0xffffff, 1]] as const) {
      g.lineStyle(width, color, alpha);
      g.strokePoints(main);
      g.lineStyle(width * 0.6, color, alpha * 0.8);
      for (const b of branches) g.strokePoints(b);
    }
  }
}
