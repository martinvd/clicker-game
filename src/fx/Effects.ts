import Phaser from 'phaser';
import { FX } from '../art/fxArt';
import { BONE_COUNTER_POS } from '../config/layout';
import { formatNumber } from '../core/format';

type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;

export const DEPTH = {
  backdrop: -1000,
  groundFx: 50,
  // Actors sort by their y (450..620).
  overlayFx: 2000,
  text: 3000,
} as const;

export const FONT = '"Arial Black", "Trebuchet MS", Impact, sans-serif';

/**
 * One place for every particle burst, floating number and screen effect in the battle.
 * Emitters are created once and reused with explode() so effects stay cheap even with many dogs.
 */
export class Effects {
  private readonly sparks: Emitter;
  private readonly stars: Emitter;
  private readonly dustE: Emitter;
  private readonly puffs: Emitter;
  private readonly smoke: Emitter;
  private readonly confettiE: Emitter;
  private readonly bonesToHud: Emitter;
  private readonly bonesFountain: Emitter;
  private readonly flames: Emitter;
  private readonly embersE: Emitter;
  private readonly shards: Emitter;
  private readonly koStars: Emitter;
  private readonly hearts: Emitter;
  private readonly streaks: Emitter;
  private readonly droplets: Emitter;
  private readonly mist: Emitter;
  private readonly breath: Emitter;
  private readonly bbqSmokeE: Emitter;
  private readonly all: Emitter[] = [];

  private readonly textPool: Phaser.GameObjects.Text[] = [];
  private activeTexts = 0;
  private lastCoinAt = 0;
  private smokeWind = 0;

  private readonly scene: Phaser.Scene;

  /** Called when something heavy hits the lawn (stomps, slams, bricks), so the garden can react. */
  onGroundImpact: ((x: number, y: number, radius: number) => void) | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const add = (texture: string, config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig, depth: number = DEPTH.overlayFx) => {
      const e = scene.add.particles(0, 0, texture, { emitting: false, ...config }).setDepth(depth);
      this.all.push(e);
      return e;
    };

    this.sparks = add(FX.spark, {
      speed: { min: 140, max: 520 },
      lifespan: { min: 220, max: 520 },
      scale: { start: 1.1, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      gravityY: 500,
    });
    this.stars = add(FX.star, {
      speed: { min: 80, max: 260 },
      lifespan: { min: 380, max: 700 },
      scale: { start: 0.9, end: 0 },
      rotate: { min: 0, max: 360 },
      blendMode: Phaser.BlendModes.ADD,
    });
    this.dustE = add(FX.puff, {
      speed: { min: 20, max: 90 },
      angle: { min: 180, max: 360 },
      lifespan: { min: 400, max: 800 },
      scale: { start: 0.35, end: 0.9 },
      alpha: { start: 0.55, end: 0 },
      tint: [0xc9b79c, 0xb9a688, 0xd8c8ad],
    }, DEPTH.groundFx);
    this.puffs = add(FX.puff, {
      speed: { min: 60, max: 200 },
      lifespan: { min: 380, max: 700 },
      scale: { start: 0.5, end: 1.1 },
      alpha: { start: 0.9, end: 0 },
    });
    this.smoke = add(FX.puff, {
      speed: { min: 40, max: 160 },
      lifespan: { min: 700, max: 1200 },
      scale: { start: 0.6, end: 1.6 },
      alpha: { start: 0.55, end: 0 },
      tint: [0x2a1a2a, 0x3a2a3a, 0x4a3a40],
      gravityY: -60,
    });
    this.confettiE = add(FX.confetti, {
      speed: { min: 250, max: 750 },
      angle: { min: 200, max: 340 },
      lifespan: { min: 1400, max: 2600 },
      gravityY: 520,
      rotate: { start: 0, end: 720 },
      scaleX: { start: 1.4, end: 0.6 },
      scaleY: { start: 1.4, end: 0.3 },
      tint: [0xff3d6e, 0xffd23f, 0x3ddc84, 0x4dabf7, 0xb197fc, 0xff922b],
    });
    this.bonesToHud = add(FX.bone, {
      lifespan: { min: 650, max: 1000 },
      scale: { start: 0.55, end: 0.35 },
      rotate: { min: -180, max: 180 },
      moveToX: BONE_COUNTER_POS.x,
      moveToY: BONE_COUNTER_POS.y,
    }, DEPTH.text + 10);
    this.bonesFountain = add(FX.bone, {
      speed: { min: 260, max: 620 },
      angle: { min: 220, max: 320 },
      lifespan: { min: 900, max: 1500 },
      gravityY: 900,
      scale: { start: 0.6, end: 0.3 },
      rotate: { start: 0, end: 540 },
    });
    this.flames = add(FX.flame, {
      speed: { min: 60, max: 280 },
      lifespan: { min: 300, max: 700 },
      scale: { start: 1.2, end: 0 },
      tint: [0xffd23a, 0xff8a1a, 0xff3d00],
      blendMode: Phaser.BlendModes.ADD,
      gravityY: -200,
    });
    this.embersE = add(FX.spark, {
      speedY: { min: -90, max: -20 },
      speedX: { min: -30, max: 30 },
      lifespan: { min: 400, max: 900 },
      scale: { start: 0.7, end: 0 },
      tint: [0xffb02e, 0xff5a1a, 0xffe08a],
      blendMode: Phaser.BlendModes.ADD,
    });
    this.shards = add(FX.shard, {
      speed: { min: 200, max: 520 },
      lifespan: { min: 400, max: 800 },
      gravityY: 900,
      rotate: { start: 0, end: 540 },
      scale: { start: 0.8, end: 0.2 },
    });
    // Knocked-out dogs get a few cartoon stars popping up.
    this.koStars = add(FX.star, {
      speedY: { min: -110, max: -60 },
      speedX: { min: -50, max: 50 },
      lifespan: 900,
      scale: { start: 0.5, end: 0.2 },
      rotate: { start: 0, end: 360 },
      alpha: { start: 1, end: 0 },
      tint: 0xffe066,
    });
    this.hearts = add(FX.heart, {
      speedY: { min: -120, max: -60 },
      speedX: { min: -40, max: 40 },
      lifespan: 900,
      scale: { start: 0.5, end: 0.1 },
      tint: [0xff5c8a, 0xff8fab],
    });
    this.streaks = add(FX.streak, {
      speed: { min: 600, max: 1100 },
      lifespan: { min: 200, max: 380 },
      scaleX: { start: 1.4, end: 0.2 },
      scaleY: { start: 1, end: 0.4 },
      // Streaks fly outwards, so keep them pointing along their direction of travel.
      rotate: { onEmit: () => 0, onUpdate: (p) => Phaser.Math.RadToDeg(Math.atan2(p.velocityY, p.velocityX)) },
      blendMode: Phaser.BlendModes.ADD,
    });
    this.droplets = add(FX.spark, {
      speed: { min: 120, max: 420 },
      lifespan: { min: 300, max: 650 },
      scale: { start: 0.9, end: 0.2 },
      alpha: { start: 0.95, end: 0 },
      gravityY: 1100,
      tint: [0x8fd8ff, 0xd8f4ff, 0x4dabf7, 0xffffff],
    });
    this.mist = add(FX.puff, {
      speed: { min: 20, max: 90 },
      lifespan: { min: 350, max: 700 },
      scale: { start: 0.3, end: 0.9 },
      alpha: { start: 0.45, end: 0 },
      tint: [0xc8ecff, 0xffffff, 0x9fdcff],
    });
    this.breath = add(FX.puff, {
      speed: { min: 30, max: 70 },
      lifespan: { min: 420, max: 700 },
      scale: { start: 0.12, end: 0.42 },
      alpha: { start: 0.4, end: 0 },
      tint: [0xffffff, 0xeef4ff],
      gravityY: -40,
    });
    // Barbecue smoke lives longer than steam so the wind can carry it across the lawn.
    this.bbqSmokeE = add(FX.puff, {
      speedY: { min: -60, max: -30 },
      speedX: { onEmit: () => this.smokeWind * 55 + (Math.random() - 0.5) * 20 },
      accelerationX: { onEmit: () => this.smokeWind * 70 },
      // Non-zero so Phaser applies acceleration at all.
      accelerationY: -6,
      lifespan: { min: 2200, max: 3400 },
      scale: { start: 0.4, end: 2.2 },
      alpha: { start: 0.85, end: 0, ease: 'Quad.easeIn' },
      tint: [0x6e6e78, 0x8a8a94, 0xa4a4ac],
    });
  }

  set timeScale(v: number) {
    for (const e of this.all) e.timeScale = v;
  }

  private hitStopMs = 0;

  /** Freeze the action for a few frames so a big hit lands with weight. */
  hitStop(ms: number): void {
    this.hitStopMs = Math.max(this.hitStopMs, ms);
  }

  /** Time scale for this frame while a hit-stop runs (1 when none is). Called once per frame by the scene. */
  hitStopFactor(realDtMs: number): number {
    if (this.hitStopMs <= 0) return 1;
    this.hitStopMs -= realDtMs;
    return 0.06;
  }

  // ---------- combat ----------

  biteImpact(x: number, y: number, crit: boolean, frenzy: boolean): void {
    this.sparks.setParticleTint(crit ? [0xffe066, 0xffffff, 0xffb000] : frenzy ? [0xff5a3a, 0xffa040] : [0xffffff, 0xfff0c0]);
    this.sparks.explode(crit ? 16 : 5, x, y);
    if (crit) {
      this.stars.setParticleTint([0xffe066, 0xffffff]);
      this.stars.explode(6, x, y);
      this.streaks.setParticleTint(0xffe066);
      this.streaks.explode(8, x, y);
      this.ring(x, y, 0xffe066, 0.25, 0.9, 260);
    }
  }

  dust(x: number, y: number, count = 3): void {
    this.dustE.explode(count, x, y);
  }

  embers(x: number, y: number, count = 1): void {
    this.embersE.explode(count, x, y);
  }

  flameBurst(x: number, y: number, count = 14): void {
    this.flames.explode(count, x, y);
  }

  furPoof(x: number, y: number, tint: number): void {
    this.puffs.setParticleTint([tint, 0xffffff]);
    this.puffs.explode(8, x, y);
    this.koStars.explode(3, x, y - 20);
  }

  hearts1(x: number, y: number): void {
    this.hearts.explode(1, x, y);
  }

  projectileImpact(x: number, y: number, fiery: boolean): void {
    if (fiery) {
      this.flameBurst(x, y, 18);
      this.ring(x, y, 0xff7a1a, 0.2, 1.1, 320);
    } else {
      this.shards.setParticleTint([0xffffff, 0xd0d0d0, 0xa0a0a0]);
      this.shards.explode(7, x, y);
      this.stars.setParticleTint(0xffffff);
      this.stars.explode(3, x, y);
    }
    this.dust(x, y + 6, 4);
  }

  /** Water spraying off whatever the hose jet hits. `angle` is the jet's direction in degrees. */
  waterSplash(x: number, y: number, angle: number, count = 3): void {
    this.droplets.setEmitterAngle({ min: angle + 140, max: angle + 220 });
    this.droplets.explode(count, x, y);
    if (Math.random() < 0.5) this.mist.explode(1, x, y);
  }

  /** A puff of breath out of a panting mouth. `angle` is the direction he faces, in degrees. */
  breathPuff(x: number, y: number, angle: number): void {
    this.breath.setEmitterAngle({ min: angle - 25, max: angle + 25 });
    this.breath.explode(2, x, y);
  }

  /** Barbecue smoke drifting up and blown along by the wind (-1..1, negative blows left). */
  bbqSmoke(x: number, y: number, count = 1, wind = 0): void {
    this.smokeWind = wind;
    this.bbqSmokeE.explode(count, x, y);
  }

  /** Green pluses and a soft ring when the neighbor gets health back. */
  healBurst(x: number, y: number, amount: number): void {
    this.ring(x, y, 0x5cff8a, 0.3, 2.6, 520);
    this.stars.setParticleTint([0x5cff8a, 0xb8ffcc, 0xffffff]);
    this.stars.explode(14, x, y);
    this.floatText(x, y - 40, `+${formatNumber(amount)}`, '#6dff9a', 34, true);
  }

  /** The roar's blast: stacked shock rings out of his mouth and a burst of streaks. */
  roarBlast(x: number, y: number, radius: number): void {
    const s = radius / 64;
    for (let i = 0; i < 4; i++) {
      this.scene.time.delayedCall(i * 110, () => this.ring(x, y, i % 2 ? 0xffffff : 0xffe9a8, 0.2, s * (1 - i * 0.12), 620, 0.75));
    }
    this.streaks.setParticleTint([0xffffff, 0xfff0c0]);
    this.streaks.explode(22, x, y);
    this.puffs.setParticleTint([0xffffff, 0xf0e6d0]);
    this.puffs.explode(10, x, y);
  }

  /** A brick slamming into the lawn: clay chips, a puff of dust and a sharp ring. */
  brickImpact(x: number, y: number): void {
    this.onGroundImpact?.(x, y + 10, 70);
    this.shards.setParticleTint([0xc2552f, 0x8f2f17, 0xd9d2c3, 0xa8431f]);
    this.shards.explode(14, x, y);
    this.stars.setParticleTint(0xffffff);
    this.stars.explode(4, x, y);
    this.ring(x, y + 10, 0xffe0c0, 0.2, 1.4, 260, 0.4);
    this.dust(x, y + 10, 10);
  }

  /** Something breaks into pieces: a smashed gnome, a knocked-away lid. */
  shatter(x: number, y: number, tints: number[], count = 12): void {
    this.shards.setParticleTint(tints);
    this.shards.explode(count, x, y);
  }

  shockwave(x: number, y: number, color: number): void {
    this.onGroundImpact?.(x, y, 150);
    this.ring(x, y, color, 0.3, 4.2, 520, 0.35);
    this.ring(x, y, 0xffffff, 0.2, 2.8, 380, 0.35);
    this.dustE.explode(26, x, y);
    this.shards.setParticleTint([0x6b4a2a, 0x8a6a3a, 0x3f8f3f]);
    this.shards.explode(16, x, y);
  }

  /** An expanding ring sprite. `squash` flattens it into a ground ellipse. */
  ring(x: number, y: number, color: number, from: number, to: number, duration: number, squash = 1): void {
    const r = this.scene.add.image(x, y, FX.ring).setTint(color).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.overlayFx);
    r.setScale(from, from * squash);
    this.scene.tweens.add({
      targets: r,
      scaleX: to,
      scaleY: to * squash,
      alpha: 0,
      duration,
      ease: 'Cubic.easeOut',
      onComplete: () => r.destroy(),
    });
  }

  // ---------- economy ----------

  /** Bones flying from the battlefield into the HUD counter. Throttled so it reads as a stream. */
  bonesFly(x: number, y: number, count = 1, force = false): void {
    const now = this.scene.time.now;
    if (!force && now - this.lastCoinAt < 70) return;
    this.lastCoinAt = now;
    this.bonesToHud.explode(count, x, y);
  }

  bonesBurst(x: number, y: number, count: number): void {
    this.bonesFountain.explode(count, x, y);
    // A few seconds later the fountain bones also "collect" towards the counter.
    for (let i = 0; i < 6; i++) {
      this.scene.time.delayedCall(500 + i * 90, () => this.bonesToHud.explode(Math.ceil(count / 8), x + Phaser.Math.Between(-80, 80), y + Phaser.Math.Between(-40, 60)));
    }
  }

  // ---------- big moments ----------

  explosion(x: number, y: number, scale = 1): void {
    this.flames.explode(Math.round(40 * scale), x, y);
    this.sparks.setParticleTint([0xffffff, 0xffe066, 0xff922b]);
    this.sparks.explode(Math.round(50 * scale), x, y);
    this.stars.setParticleTint([0xffffff, 0xffe066]);
    this.stars.explode(Math.round(14 * scale), x, y);
    this.streaks.setParticleTint([0xffffff, 0xffd23f]);
    this.streaks.explode(Math.round(24 * scale), x, y);
    this.smoke.explode(Math.round(10 * scale), x, y);
    this.ring(x, y, 0xffd23f, 0.3, 6 * scale, 700);
    this.ring(x, y, 0xffffff, 0.2, 4 * scale, 450);
    const glow = this.scene.add.image(x, y, FX.glow).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.overlayFx).setScale(0.5).setTint(0xffb050).setAlpha(0.8);
    this.scene.tweens.add({ targets: glow, scale: 3.5 * scale, alpha: 0, duration: 550, ease: 'Expo.easeOut', onComplete: () => glow.destroy() });
  }

  confetti(x: number, y: number, count = 80): void {
    this.confettiE.explode(count, x, y);
  }

  sparkle(x: number, y: number, tint: number, count = 12): void {
    this.stars.setParticleTint([tint, 0xffffff]);
    this.stars.explode(count, x, y);
    this.sparks.setParticleTint([tint, 0xffffff]);
    this.sparks.explode(count, x, y);
  }

  // ---------- floating text ----------

  damageNumber(x: number, y: number, amount: number, crit: boolean): void {
    if (!crit && (this.activeTexts > 18 || Math.random() < 0.35)) return;
    if (this.activeTexts > 34) return;
    this.floatText(x, y, crit ? `${formatNumber(amount)}!` : formatNumber(amount), crit ? '#ffe066' : '#ffffff', crit ? 34 : 20, crit);
  }

  /** A dog's little remark ("snuf", "zzz"): small and soft, and skipped when the screen is already busy with text. */
  emote(x: number, y: number, text: string, color = '#fff7ea'): void {
    if (this.activeTexts > 14) return;
    this.floatText(x, y, text, color, 17);
  }

  floatText(x: number, y: number, text: string, color: string, size: number, punch = false): void {
    const t = this.textPool.pop() ?? this.scene.add.text(0, 0, '', { fontFamily: FONT, fontStyle: 'bold' }).setOrigin(0.5).setDepth(DEPTH.text);
    this.activeTexts++;
    const drift = Phaser.Math.Between(-18, 18);
    const tilt = punch ? Phaser.Math.Between(-10, 10) : Phaser.Math.Between(-3, 3);
    t.setText(text)
      .setFontSize(size)
      .setColor(color)
      .setStroke('#1a0a14', size > 26 ? 7 : 5)
      .setShadow(0, 3, 'rgba(0,0,0,0.6)', 4, true, true)
      .setPosition(x + Phaser.Math.Between(-14, 14), y)
      .setAlpha(1)
      .setScale(punch ? 0.15 : 0.5, punch ? 0.15 : 0.5)
      .setAngle(tilt * 2.2)
      .setVisible(true)
      .setActive(true);
    // Pop in: stretch up past full size, settle with a wobble (squash and stretch on the two axes).
    const peak = punch ? 1.3 : 1.08;
    this.scene.tweens.add({ targets: t, scaleY: peak, duration: punch ? 120 : 90, ease: 'Quad.easeOut' });
    this.scene.tweens.add({ targets: t, scaleX: peak * 1.08, duration: punch ? 150 : 110, ease: 'Quad.easeOut' });
    this.scene.tweens.add({ targets: t, scaleX: punch ? 1.12 : 1, scaleY: punch ? 1.12 : 1, delay: punch ? 150 : 110, duration: punch ? 380 : 260, ease: 'Elastic.easeOut', easeParams: [1.1, 0.45] });
    this.scene.tweens.add({ targets: t, angle: tilt, duration: punch ? 420 : 300, ease: 'Back.easeOut' });
    // Float up and slow down, drifting a little, then fade while still rising.
    const rise = punch ? 100 : 66;
    this.scene.tweens.add({ targets: t, y: y - rise, x: t.x + drift, duration: punch ? 1000 : 720, ease: 'Cubic.easeOut' });
    this.scene.tweens.add({
      targets: t,
      alpha: 0,
      delay: punch ? 560 : 360,
      duration: punch ? 420 : 340,
      ease: 'Quad.easeIn',
      onComplete: () => {
        this.scene.tweens.killTweensOf(t);
        t.setVisible(false).setActive(false);
        this.activeTexts--;
        this.textPool.push(t);
      },
    });
  }
}
