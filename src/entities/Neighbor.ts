import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { FX } from '../art/fxArt';
import { createNeighborTextures, destroyNeighborTextures, NEIGHBOR_PARTS, neighborKey, projectileKey } from '../art/neighborArt';
import { MELEE_LINE_X } from '../config/layout';
import { neighborLook, neighborStats, type NeighborLook, type NeighborStats } from '../config/neighbor';
import type { BattleContext } from '../systems/BattleContext';
import type { Dog } from './Dog';

type NeighborState = 'rising' | 'idle' | 'throwing' | 'slamming' | 'raging' | 'dying' | 'gone';

/** Rig anchor points, in logical pixels relative to his feet. */
const RIG = {
  hipY: -112,
  legX: 28,
  shoulderFront: { x: -66, y: -238 },
  shoulderBack: { x: 64, y: -236 },
  neck: { x: -6, y: -250 },
  hand: 128, // shoulder -> fist distance
};

/**
 * The bad neighbor. He throws junk at the dogs, stomps the ones biting his ankles,
 * flinches when bitten, and gets visibly more unhinged every level.
 */
export class Neighbor extends Phaser.GameObjects.Container {
  readonly stats: NeighborStats;
  readonly look: NeighborLook;
  hp: number;
  private mode: NeighborState = 'rising';

  private readonly rig: Phaser.GameObjects.Container;
  private readonly torso: Phaser.GameObjects.Image;
  private readonly head: Phaser.GameObjects.Image;
  private readonly armFront: Phaser.GameObjects.Image;
  private readonly armBack: Phaser.GameObjects.Image;
  private readonly legs: Phaser.GameObjects.Image[];
  private readonly parts: Phaser.GameObjects.Image[];
  private readonly held: Phaser.GameObjects.Image;
  private readonly rageGlow: Phaser.GameObjects.Image;

  private throwTimer: number;
  private slamTimer: number;
  private actionT = 0;
  private released = false;
  private flashMs = 0;
  private yellMs = 0;
  private squash = 0;
  private steamTimer = 0;
  private time = 0;
  /** Rage meter, 0..1. Fills from damage and time; when full he goes berserk. */
  private rage = 0;
  private rageMsLeft = 0;
  private swingTimer = 0;
  private reportedRage = -1;
  private shoutTimer = 0;
  private lastFlashAt = -1;

  constructor(scene: Phaser.Scene, x: number, y: number, level: number) {
    super(scene, x, y);
    this.stats = neighborStats(level);
    this.look = neighborLook(level);
    this.hp = this.stats.maxHp;
    this.throwTimer = 1400;
    this.slamTimer = this.stats.slamIntervalMs;

    createNeighborTextures(scene, level, this.look);
    const P = NEIGHBOR_PARTS;
    const img = (part: Parameters<typeof neighborKey>[1], px: number, py: number, o: { w: number; h: number; ox: number; oy: number }) =>
      scene.add.image(px, py, neighborKey(level, part)).setOrigin(o.ox / o.w, o.oy / o.h).setScale(artScale());

    const shadow = scene.add.ellipse(0, 0, 220, 34, 0x000000, 0.35);
    this.rageGlow = scene.add.image(0, -170, FX.glow).setBlendMode(Phaser.BlendModes.ADD).setScale(4.2, 5).setTint(this.look.outfit >= 5 ? 0xff4a00 : 0xff2050).setAlpha(0.12 + this.look.rage * 0.3);
    this.armBack = img('arm', RIG.shoulderBack.x, RIG.shoulderBack.y, P.arm).setTint(0xb0a0a0);
    const legBack = img('leg', RIG.legX, RIG.hipY, P.leg).setTint(0xc8bcbc);
    const legFront = img('leg', -RIG.legX, RIG.hipY, P.leg);
    this.torso = img('torso', 0, RIG.hipY + 8, P.torso);
    this.head = img('head', RIG.neck.x, RIG.neck.y, P.head);
    this.armFront = img('arm', RIG.shoulderFront.x, RIG.shoulderFront.y, P.arm);
    this.held = scene.add.image(0, 0, projectileKey(this.stats.projectile)).setScale(artScale(1.1)).setVisible(false);
    this.legs = [legFront, legBack];
    this.parts = [this.armBack, legBack, legFront, this.torso, this.head, this.armFront];

    this.rig = scene.add.container(0, 0, [this.rageGlow, this.armBack, legBack, legFront, this.torso, this.head, this.held, this.armFront]);
    this.add([shadow, this.rig]);
    this.setScale(this.stats.scale);
    this.setDepth(y + 5);
    scene.add.existing(this);
  }

  get alive(): boolean {
    return this.mode !== 'dying' && this.mode !== 'gone';
  }

  /** Dogs may only bite once he is on his feet. */
  get targetable(): boolean {
    return this.alive && this.mode !== 'rising';
  }

  get isGone(): boolean {
    return this.mode === 'gone';
  }

  get centerY(): number {
    return this.y - 170 * this.scaleY;
  }

  /** Stand up from the ground: the new, angrier version of him. */
  rise(ctx: BattleContext, onReady: () => void): void {
    this.mode = 'rising';
    this.rig.setAngle(84).setY(20);
    this.setAlpha(0);
    this.scene.tweens.add({ targets: this, alpha: 1, duration: 300 });
    this.scene.tweens.add({
      targets: this.rig,
      angle: 0,
      y: 0,
      delay: 350,
      duration: 900,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.yellMs = 900;
        ctx.fx.shockwave(this.x, this.y, 0xff3d3d);
        this.scene.cameras.main.shake(380, 0.012);
        this.mode = 'idle';
        onReady();
      },
    });
    ctx.fx.dust(this.x, this.y, 20);
  }

  takeDamage(amount: number): boolean {
    if (!this.targetable) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.mode !== 'raging') this.rage = Math.min(1, this.rage + (amount / this.stats.maxHp) * this.stats.rageFromDamage);
    if (this.time - this.lastFlashAt > 0.14) {
      this.lastFlashAt = this.time;
      this.flashMs = 45;
    }
    this.squash = Math.min(1, this.squash + 0.25);
    if (Math.random() < 0.04) this.yellMs = 350;
    return this.hp <= 0;
  }

  /** Fall over and blow up. Calls back once he has left the stage. */
  die(ctx: BattleContext, onGone: () => void): void {
    this.mode = 'dying';
    this.rage = 0;
    this.head.setScale(artScale());
    this.yellMs = 99_999;
    this.armFront.rotation = this.armBack.rotation = 0;
    this.legs[0].rotation = this.legs[1].rotation = 0;
    this.held.setVisible(false);
    const flicker = this.scene.time.addEvent({
      delay: 70,
      repeat: 12,
      callback: () => {
        const on = flicker.getRepeatCount() % 2 === 0;
        for (const p of this.parts) {
          if (on) p.setTintMode(Phaser.TintModes.FILL).setTint(0xffffff);
          else p.setTintMode(Phaser.TintModes.MULTIPLY).clearTint();
        }
        ctx.fx.sparkle(this.x + Phaser.Math.Between(-90, 90), this.y - Phaser.Math.Between(40, 300) * this.scaleY, 0xffe066, 4);
      },
    });
    this.scene.tweens.add({
      targets: this.rig,
      angle: 78,
      y: 10,
      duration: 900,
      ease: 'Bounce.easeOut',
    });
    this.scene.time.delayedCall(950, () => {
      ctx.fx.explosion(this.x + 40, this.y - 90, 1.4);
      ctx.fx.confetti(this.x, this.y - 150, 120);
      this.scene.tweens.add({
        targets: this,
        alpha: 0,
        duration: 260,
        onComplete: () => {
          this.mode = 'gone';
          destroyNeighborTextures(this.scene, this.stats.level);
          onGone();
          this.destroy();
        },
      });
    });
  }

  update(dtMs: number, ctx: BattleContext): void {
    const dt = dtMs / 1000;
    this.time += dt;

    if (this.alive && this.mode !== 'rising' && this.mode !== 'raging' && !ctx.intermission) {
      this.rage = Math.min(1, this.rage + this.stats.ragePerSecond * dt);
    }
    if (this.mode === 'idle' && !ctx.intermission) {
      if (this.rage >= 1) this.startRage(ctx);
      else this.think(dtMs, ctx);
    }
    if (this.mode === 'throwing') this.updateThrow(dtMs, ctx);
    if (this.mode === 'slamming') this.updateSlam(dtMs, ctx);
    if (this.mode === 'raging') this.updateRage(dtMs, ctx);
    this.reportRage(ctx);

    this.animate(dt, ctx);
  }

  private think(dtMs: number, ctx: BattleContext): void {
    this.throwTimer -= dtMs;
    this.slamTimer -= dtMs;
    const biters = ctx.dogs.filter((d) => d.alive && d.isEngaged).length;
    if (this.slamTimer <= 0 && biters >= 3) {
      this.mode = 'slamming';
      this.actionT = 0;
      this.released = false;
      this.slamTimer = this.stats.slamIntervalMs;
      return;
    }
    if (this.throwTimer <= 0 && ctx.dogs.some((d) => d.alive)) {
      this.mode = 'throwing';
      this.actionT = 0;
      this.released = false;
      this.throwTimer = this.stats.throwIntervalMs;
      this.held.setVisible(true);
    }
  }

  /** The meter is full: he snaps. */
  private startRage(ctx: BattleContext): void {
    this.mode = 'raging';
    this.rageMsLeft = this.stats.rageDurationMs;
    this.swingTimer = 250;
    this.held.setVisible(false);
    this.yellMs = this.stats.rageDurationMs;
    this.scene.cameras.main.shake(400, 0.014);
    this.scene.cameras.main.flash(160, 255, 40, 40);
    ctx.fx.shockwave(this.x, this.y, 0xff1a1a);
    ctx.fx.flameBurst(this.x, this.centerY, 30);
    ctx.state.events.emit('banner', { title: 'WOEDE!!!', subtitle: `${this.stats.name} ontploft`, color: 0xff2a2a });
  }

  /** Arms windmilling, hopping and spinning, swatting away every dog in reach. */
  private updateRage(dtMs: number, ctx: BattleContext): void {
    this.rageMsLeft -= dtMs;
    this.rage = Math.max(0, this.rageMsLeft / this.stats.rageDurationMs);
    const t = this.time;
    this.armFront.rotation = t * 15;
    this.armBack.rotation = -t * 13 + Math.PI;
    this.rig.y = -Math.abs(Math.sin(t * 9)) * 26;
    this.rig.rotation = Math.sin(t * 7) * 0.16;
    this.legs[0].rotation = Math.sin(t * 18) * 0.35;
    this.legs[1].rotation = -Math.sin(t * 18) * 0.35;

    // His head swells while he screams.
    this.head.setScale(artScale(1.18 + Math.sin(t * 30) * 0.04));
    this.shoutTimer -= dtMs;
    if (this.shoutTimer <= 0) {
      this.shoutTimer = 650;
      const shout = SHOUTS[Math.floor(Math.random() * SHOUTS.length)];
      ctx.fx.floatText(this.x - 110 * this.scaleX, this.y - 300 * this.scaleY, shout, '#ff3030', 30, true);
    }

    this.swingTimer -= dtMs;
    if (this.swingTimer <= 0) {
      this.swingTimer = this.stats.rageSwingIntervalMs;
      const reachX = this.x - 300 * this.scaleX;
      const hitX = this.x - Phaser.Math.Between(120, 220) * this.scaleX;
      const hitY = this.y - Phaser.Math.Between(20, 120);
      ctx.fx.ring(hitX, hitY, 0xff3d1a, 0.2, 1.6, 260);
      ctx.fx.sparkle(hitX, hitY, 0xffb02e, 6);
      ctx.fx.dust(hitX, this.y, 6);
      this.scene.cameras.main.shake(120, 0.006);
      for (const dog of ctx.dogs) {
        if (!dog.alive || dog.x < reachX) continue;
        // Dogs get swatted across the lawn: further and higher than a ground slam.
        dog.takeDamage(this.stats.rageSwingDamage, ctx, 520 + Math.random() * 380, 1.5 + Math.random() * 0.6);
        ctx.fx.biteImpact(dog.x, dog.y - 30, true, true);
      }
    }
    if (Math.random() < dtMs / 60) ctx.fx.flameBurst(this.x + Phaser.Math.Between(-80, 80), this.y - Phaser.Math.Between(60, 280) * this.scaleY, 2);

    if (this.rageMsLeft <= 0) {
      this.rage = 0;
      this.mode = 'idle';
      this.yellMs = 0;
      this.head.setScale(artScale());
      this.rig.setY(0).setRotation(0);
      this.armFront.rotation = this.armBack.rotation = 0;
      this.throwTimer = 900;
      ctx.fx.dust(this.x, this.y, 16);
    }
  }

  private reportRage(ctx: BattleContext): void {
    const value = Math.round(this.rage * 200) / 200;
    if (value === this.reportedRage) return;
    this.reportedRage = value;
    ctx.state.events.emit('neighbor:rage', { value: this.rage, raging: this.mode === 'raging' });
  }

  /** Wind up over the shoulder, whip forward, release, recover. */
  private updateThrow(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 720);
    const WIND = 0.45, SWING = 0.62;
    let angle: number;
    if (t < WIND) angle = Phaser.Math.Easing.Cubic.Out(t / WIND) * -2.7;
    else if (t < SWING) angle = -2.7 + Phaser.Math.Easing.Quadratic.In((t - WIND) / (SWING - WIND)) * 3.9;
    else angle = 1.2 * (1 - Phaser.Math.Easing.Cubic.Out((t - SWING) / (1 - SWING)));
    this.armFront.rotation = angle;
    this.rig.rotation = Math.sin(Math.min(1, t) * Math.PI) * -0.06;

    if (!this.released && t >= SWING - 0.04) {
      this.released = true;
      this.held.setVisible(false);
      this.yellMs = 250;
      const hand = this.handWorld();
      const targets = pickTargets(ctx.dogs, this.stats.throwsPerVolley);
      for (const target of targets) ctx.throwAt(hand.x, hand.y, target);
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.armFront.rotation = 0;
    }
  }

  /** Crouch, jump, and slam the ground to send biting dogs flying. */
  private updateSlam(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 900);
    let y = 0;
    let sq = 0;
    if (t < 0.25) sq = Phaser.Math.Easing.Quadratic.Out(t / 0.25) * 0.12;
    else if (t < 0.55) y = -Math.sin(((t - 0.25) / 0.3) * Math.PI * 0.5) * 70;
    else if (t < 0.65) y = -70 * (1 - (t - 0.55) / 0.1);
    else sq = (1 - (t - 0.65) / 0.35) * 0.1;
    this.rig.y = y;
    this.rig.scaleY = 1 - sq;
    this.rig.scaleX = 1 + sq * 0.6;
    this.armFront.rotation = t > 0.25 && t < 0.65 ? -2.6 : 0;
    this.armBack.rotation = t > 0.25 && t < 0.65 ? 2.4 : 0;
    this.yellMs = Math.max(this.yellMs, t > 0.25 ? 100 : 0);

    if (!this.released && t >= 0.65) {
      this.released = true;
      ctx.fx.shockwave(this.x - 80, this.y, this.look.outfit >= 5 ? 0xff6a00 : 0xffd23f);
      this.scene.cameras.main.shake(260, 0.01);
      for (const dog of ctx.dogs) {
        if (dog.alive && dog.x > MELEE_LINE_X - 180) dog.takeDamage(this.stats.slamDamage, ctx, 240 + Math.random() * 160);
      }
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.rig.setScale(1).setY(0);
      this.armFront.rotation = this.armBack.rotation = 0;
    }
  }

  private handWorld(): Phaser.Math.Vector2 {
    const a = this.armFront.rotation;
    const lx = RIG.shoulderFront.x - Math.sin(a) * RIG.hand;
    const ly = RIG.shoulderFront.y + Math.cos(a) * RIG.hand;
    return new Phaser.Math.Vector2(this.x + lx * this.scaleX, this.y + ly * this.scaleY);
  }

  private animate(dt: number, ctx: BattleContext): void {
    const t = this.time;
    const rage = this.look.rage;
    const raging = this.mode === 'raging';
    const busy = this.mode === 'throwing' || this.mode === 'slamming' || raging;

    if (this.mode === 'idle' || this.mode === 'rising') {
      // Breathing, an angry bob, arms swinging, and rage-shakes that grow with his level.
      this.torso.scaleY = artScale(1 + Math.sin(t * 2.4) * 0.018);
      this.armFront.rotation = Math.sin(t * 1.7) * 0.08 + (ctx.intermission ? -2.4 : 0);
      this.armBack.rotation = -Math.sin(t * 1.7) * 0.08;
      if (this.mode === 'idle') this.rig.rotation = Math.sin(t * 1.2) * 0.02;
    }
    if (this.alive) {
      const shake = (1 + rage * 5) * (busy ? 1.5 : 1) * (raging ? 3 : 1) + this.rage * 3;
      this.rig.x = (Math.random() - 0.5) * shake;
      this.head.rotation = Math.sin(t * 3.1) * 0.05 + (Math.random() - 0.5) * rage * 0.08;
    }
    // Hand follows the arm so the held junk sits in his fist.
    if (this.held.visible) {
      const a = this.armFront.rotation;
      this.held.setPosition(RIG.shoulderFront.x - Math.sin(a) * (RIG.hand + 6), RIG.shoulderFront.y + Math.cos(a) * (RIG.hand + 6));
      this.held.rotation = a;
    }
    // Legs plant firmly; a little stance shift while busy.
    if (!raging) {
      this.legs[0].rotation = busy ? -0.08 : 0;
      this.legs[1].rotation = busy ? 0.06 : 0;
    }

    // Squash when bitten.
    if (this.squash > 0 && this.mode !== 'slamming') {
      this.squash = Math.max(0, this.squash - dt * 4);
      this.rig.scaleX = 1 + this.squash * 0.05;
      this.rig.scaleY = 1 - this.squash * 0.04;
    }

    if (this.yellMs > 0) this.yellMs -= dt * 1000;
    const headKey = neighborKey(this.stats.level, raging ? 'headScream' : this.yellMs > 0 ? 'headYell' : 'head');
    if (this.head.texture.key !== headKey) this.head.setTexture(headKey);

    if (this.mode !== 'dying') {
      if (this.flashMs > 0) {
        this.flashMs -= dt * 1000;
        for (const p of this.parts) p.setTintMode(Phaser.TintModes.FILL).setTint(0xffffff);
      } else {
        for (const p of this.parts) p.setTintMode(Phaser.TintModes.MULTIPLY).setTint(raging ? 0xff9a8a : 0xffffff);
        this.armBack.setTint(raging ? 0xb07070 : 0xb0a0a0);
        this.legs[1].setTint(raging ? 0xc08888 : 0xc8bcbc);
      }
    }

    // The aura swells as the meter fills, and blazes while he is raging.
    this.rageGlow.alpha = raging ? 0.75 + Math.sin(t * 20) * 0.2 : 0.1 + rage * 0.28 + Math.sin(t * 5) * 0.05 * rage + this.rage * 0.25;
    this.rageGlow.setTint(raging ? 0xff1a00 : this.look.outfit >= 5 ? 0xff4a00 : 0xff2050);

    // Steam from his ears, and flames off his hair at the top tier.
    if (this.alive && rage > 0.2) {
      this.steamTimer -= dt * 1000;
      if (this.steamTimer <= 0) {
        this.steamTimer = this.look.hairStyle === 'flames' ? 30 : 220 - rage * 140;
        const hx = this.x + (RIG.neck.x + 30) * this.scaleX;
        const hy = this.y + (RIG.neck.y - 90) * this.scaleY;
        if (this.look.hairStyle === 'flames') ctx.fx.flameBurst(hx - 30 + Math.random() * 50, hy - 20, 1);
        else ctx.fx.dust(hx + 10, hy + 40, 1);
      }
    }
  }
}

/** What he screams during a fit of rage (woede). Kept family friendly. */
const SHOUTS = ['GRAAAAH!', 'WEG!!', 'MIJN GAZON!', 'AAARGH!', 'FOEI!', 'STOUTE HONDEN!', 'GRRRR!'];

/** Prefer dogs closest to him, with some randomness so throws spread over the pack. */
function pickTargets(dogs: readonly Dog[], count: number): Dog[] {
  const alive = dogs.filter((d) => d.alive);
  alive.sort((a, b) => b.x - a.x + (Math.random() - 0.5) * 300);
  return alive.slice(0, count);
}
