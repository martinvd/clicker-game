import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { FX } from '../art/fxArt';
import { createNeighborTextures, destroyNeighborTextures, HOSE_NOZZLE_KEY, NEIGHBOR_PARTS, neighborKey, projectileKey } from '../art/neighborArt';
import { YARD } from '../art/yardArt';
import { LAWN, MELEE_LINE_X } from '../config/layout';
import { neighborLook, neighborStats, type NeighborLook, type NeighborStats } from '../config/neighbor';
import type { BattleContext } from '../systems/BattleContext';
import type { Dog } from './Dog';
import { PizzaDelivery } from './PizzaDelivery';

type NeighborState = 'rising' | 'idle' | 'throwing' | 'slamming' | 'roaring' | 'hosing' | 'healing' | 'grilling' | 'pizza' | 'shedTrip' | 'batting' | 'raging' | 'dying' | 'gone';

/** Rig anchor points, in logical pixels relative to his feet. */
const RIG = {
  hipY: -112,
  legX: 28,
  shoulderFront: { x: -66, y: -238 },
  shoulderBack: { x: 64, y: -236 },
  neck: { x: -6, y: -250 },
  hand: 128, // shoulder -> fist distance
  mouth: { x: -52, y: -292 },
};

/** Roar timing: the breath in, then the roar itself. */
const ROAR_MS = 1100;
const ROAR_RELEASE = 0.32;
/** Fire hose: grab the hose, spray, put it away. */
const HOSE_WINDUP_MS = 450;
const HOSE_RECOVER_MS = 350;
/** Picking up the first-aid kit his wife threw, and eating a sausage off the barbecue. */
const PICKUP_MS = 1300;
const GRILL_MS = 2600;
const PIZZA_EAT_MS = 1900;
const KIT_FLIGHT_MS = 700;
const DECOY_FLIGHT_MS = 800;
/** A dog this close to the kit for this long snatches it. */
const STEAL_RANGE = { x: 60, y: 45 };
const STEAL_MS = 450;
/** Where plasters end up on his face, relative to his neck (x, y, rotation). */
const PLASTER_SPOTS = [[-44, -52, 0.5], [-14, -88, -0.4], [-58, -24, 0.15], [10, -40, -0.7]] as const;

interface Kit {
  img: Phaser.GameObjects.Image;
  from: Phaser.Math.Vector2;
  to: Phaser.Math.Vector2;
  t: number;
  state: 'flying' | 'lying' | 'held';
  stealMs: number;
}

interface Decoy {
  img: Phaser.GameObjects.Image;
  from: Phaser.Math.Vector2;
  to: Phaser.Math.Vector2;
  t: number;
  msLeft: number;
}

/** Walking speed on his way to and from the shed. */
const WALK_SPEED = 230;
/** Half-width of the area a two-handed bat slam hits around the impact point. */
const BAT_SLAM_RADIUS = 230;

/** Stream is drawn above the actors (450..620) but below floating text. */
const STREAM_DEPTH = 1900;
/** The jet splashes down onto the lawn here at the latest. */
const GROUND_Y = 640;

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
  private roarTimer: number;
  private hoseTimer: number;
  private wifeTimer: number;
  private bbqTimer: number;
  private kit: Kit | null = null;
  private decoys: Decoy[] = [];
  private plasters = 0;
  private grillFlared = false;
  private grillHealed = 0;
  private pizzaTimer: number;
  private pizza: PizzaDelivery | null = null;
  private pizzaEatTimer = 0;
  private pizzaHealed = 0;
  private pizzaGrabbed = false;
  /** Set when a dog steals from him: he stamps as soon as he is free. */
  private stampQueued = false;
  private hasBat = false;
  private batTimer: number;
  private batAttacksLeft = 0;
  private batAttackTimer = 0;
  private batMove: 'swing' | 'slam' | 'whirl' = 'swing';
  private whirlTick = 0;
  private smearFrom = 0;
  private tripPhase: 'walkOut' | 'inside' | 'walkBack' = 'walkOut';
  private tripReturning = false;
  private tripMs = 0;
  /** 1 facing left (towards the dogs), -1 facing right; in between while spinning. */
  private turn = 1;
  private readonly homeX: number;
  private readonly homeY: number;
  private hoseMs = 0;
  private hoseTarget: Dog | null = null;
  /** Current spray direction (arm rotation), eased towards the target. */
  private hoseAim = 0;
  private splashTimer = 0;
  private readonly stream: Phaser.GameObjects.Graphics;
  private readonly hoseTube: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, x: number, y: number, level: number) {
    super(scene, x, y);
    this.stats = neighborStats(level);
    this.look = neighborLook(level);
    this.hp = this.stats.maxHp;
    this.throwTimer = 1400;
    this.slamTimer = this.stats.slamIntervalMs;
    // The first special attacks come a bit sooner so every level shows them off.
    this.roarTimer = this.stats.roarIntervalMs * 0.6;
    this.hoseTimer = this.stats.hoseIntervalMs * 0.75;
    this.wifeTimer = this.stats.wifeIntervalMs * 0.3;
    this.bbqTimer = this.stats.bbqIntervalMs * 0.4;
    this.batTimer = this.stats.batIntervalMs * 0.5;
    this.pizzaTimer = this.stats.pizzaIntervalMs * 0.5;
    this.homeX = x;
    this.homeY = y;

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

    this.hoseTube = scene.add.graphics().setVisible(false);
    this.stream = scene.add.graphics().setDepth(STREAM_DEPTH).setVisible(false);
    this.rig = scene.add.container(0, 0, [this.rageGlow, this.armBack, legBack, legFront, this.hoseTube, this.torso, this.head, this.held, this.armFront]);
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
    return this.alive && this.mode !== 'rising' && !(this.mode === 'shedTrip' && this.tripPhase === 'inside');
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
    this.stampQueued = false;
    this.rage = 0;
    this.head.setScale(artScale());
    this.yellMs = 99_999;
    this.armFront.rotation = this.armBack.rotation = 0;
    this.armFront.scaleY = artScale();
    this.legs[0].rotation = this.legs[1].rotation = 0;
    this.endHose();
    this.clearYardProps();
    this.hasBat = false;
    this.hideBat();
    this.turn = 1;
    this.stream.clear();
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

    if (this.mode === 'idle' && !ctx.intermission) {
      if (this.rage >= 1) this.startRage(ctx);
      else if (this.stampQueued) this.startStamp();
      else if (this.kit?.state === 'lying') this.startPickup();
      else if (this.pizza?.ready && this.pizzaEatTimer <= 0 && !this.hasBat) this.startPizzaSlice();
      else this.think(dtMs, ctx);
    }
    if (this.mode === 'throwing') this.updateThrow(dtMs, ctx);
    if (this.mode === 'slamming') this.updateSlam(dtMs, ctx);
    if (this.mode === 'roaring') this.updateRoar(dtMs, ctx);
    if (this.mode === 'hosing') this.updateHose(dtMs, ctx);
    if (this.mode === 'healing') this.updatePickup(dtMs, ctx);
    if (this.mode === 'grilling') this.updateGrill(dtMs, ctx);
    if (this.mode === 'pizza') this.updatePizzaSlice(dtMs, ctx);
    if (this.mode === 'shedTrip') this.updateShedTrip(dtMs, ctx);
    if (this.mode === 'batting') this.updateBatting(dtMs, ctx);
    if (this.alive) {
      this.updateKit(dtMs, ctx);
      this.updateDecoys(dtMs);
      this.updatePizza(dtMs, ctx);
    }
    if (this.mode === 'raging') this.updateRage(dtMs, ctx);
    this.reportRage(ctx);

    this.animate(dt, ctx);
  }

  private think(dtMs: number, ctx: BattleContext): void {
    this.throwTimer -= dtMs;
    this.slamTimer -= dtMs;
    this.roarTimer -= dtMs;
    this.hoseTimer -= dtMs;
    this.wifeTimer -= dtMs;
    this.bbqTimer -= dtMs;
    this.pizzaTimer -= dtMs;
    const health = this.hp / this.stats.maxHp;
    // The pizza courier also comes by without interrupting him.
    if (this.pizzaTimer <= 0 && health < this.stats.pizzaHpThreshold && !this.pizza) {
      this.pizzaTimer = this.stats.pizzaIntervalMs;
      const spot = new Phaser.Math.Vector2(this.homeX - 170 * this.stats.scale, this.homeY + 14);
      this.pizza = new PizzaDelivery(this.scene, spot, this.stats.pizzaSlices);
      this.pizzaEatTimer = 0;
    }
    // His wife helps without interrupting him.
    if (this.wifeTimer <= 0 && health < this.stats.wifeHpThreshold && !this.kit && ctx.yard.wifeAvailable) {
      this.wifeTimer = this.stats.wifeIntervalMs;
      ctx.yard.callWife((x, y) => this.catchKitThrow(x, y));
    }
    if (this.bbqTimer <= 0 && health < this.stats.bbqHpThreshold && !this.hasBat) {
      this.bbqTimer = this.stats.bbqIntervalMs;
      this.mode = 'grilling';
      this.actionT = 0;
      this.released = false;
      this.grillFlared = false;
      this.grillHealed = 0;
      return;
    }
    const near = ctx.dogs.filter((d) => d.alive && Math.hypot(d.x - this.x, d.y - this.y) < this.stats.roarRadius).length;
    if (this.roarTimer <= 0 && near >= 2) {
      this.mode = 'roaring';
      this.actionT = 0;
      this.released = false;
      this.roarTimer = this.stats.roarIntervalMs;
      return;
    }
    // With the bat in hand he only fights with the bat.
    if (this.hasBat) {
      this.batAttackTimer -= dtMs;
      if (this.batAttackTimer <= 0 && this.dogsInBatRange(ctx).length > 0) this.startBatMove(ctx);
      return;
    }
    this.batTimer -= dtMs;
    if (this.batTimer <= 0) {
      this.batTimer = this.stats.batIntervalMs;
      this.startShedTrip(false);
      return;
    }
    const target = this.hoseTimer <= 0 ? pickHoseTarget(ctx.dogs, this.x) : null;
    if (target) {
      this.startHose(target, ctx);
      return;
    }
    const biters = ctx.dogs.filter((d) => d.alive && d.isEngaged).length;
    if (this.slamTimer <= 0 && biters >= 3) {
      this.startStamp();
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
      if (this.hasBat) this.showBat();
      ctx.fx.dust(this.x, this.y, 16);
    }
  }

  /** Brul: inhale, then a roar so loud that every dog nearby is dazed for a moment. */
  private updateRoar(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / ROAR_MS);
    if (t < ROAR_RELEASE) {
      // Deep breath: lean back, chest up, arms pulled back.
      const k = Phaser.Math.Easing.Quadratic.Out(t / ROAR_RELEASE);
      this.rig.rotation = k * 0.1;
      this.torso.scaleY = artScale(1 + k * 0.06);
      this.head.setScale(artScale(1 - k * 0.04));
      this.armFront.rotation = -k * 0.5;
      this.armBack.rotation = k * 0.5;
    } else {
      // The roar: lunge forward, arms flung wide, head swollen.
      const k = Math.min(1, (t - ROAR_RELEASE) / 0.12);
      const fade = t > 0.85 ? Math.max(0, (1 - t) / 0.15) : 1;
      this.rig.rotation = (0.1 - k * 0.22) * fade;
      this.torso.scaleY = artScale(1 + 0.06 * fade);
      this.head.setScale(artScale(1 + (0.32 + Math.sin(this.time * 40) * 0.03) * k * fade));
      this.armFront.rotation = (1.3 + Math.sin(this.time * 30) * 0.08) * k * fade;
      this.armBack.rotation = -1.1 * k * fade;
    }

    if (!this.released && t >= ROAR_RELEASE) {
      this.released = true;
      const mx = this.x + RIG.mouth.x * this.scaleX;
      const my = this.y + RIG.mouth.y * this.scaleY;
      ctx.fx.roarBlast(mx, my, this.stats.roarRadius);
      ctx.fx.ring(this.x - 60, this.y, 0xfff0c0, 0.3, (this.stats.roarRadius / 64) * 1.1, 700, 0.3);
      ctx.fx.dust(this.x - 120, this.y, 14);
      ctx.fx.floatText(mx - 40, my - 50, 'BRUUUUL!!', '#fff3b0', 46, true);
      this.scene.cameras.main.shake(520, 0.013);
      for (const dog of ctx.dogs) {
        if (!dog.alive || Math.hypot(dog.x - this.x, dog.y - this.y) > this.stats.roarRadius) continue;
        dog.stun(this.stats.roarStunMs);
        ctx.fx.sparkle(dog.x, dog.y - 60, 0xffe066, 3);
      }
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.rig.setRotation(0);
      this.head.setScale(artScale());
      this.torso.scaleY = artScale();
      this.armFront.rotation = this.armBack.rotation = 0;
    }
  }

  private startHose(target: Dog, ctx: BattleContext): void {
    this.mode = 'hosing';
    this.hoseMs = 0;
    this.hoseTarget = target;
    this.hoseAim = 0;
    this.hoseTimer = this.stats.hoseIntervalMs;
    this.held.setTexture(HOSE_NOZZLE_KEY).setScale(artScale(1.15)).setVisible(true);
    this.hoseTube.setVisible(true);
    this.yellMs = 400;
    ctx.fx.floatText(this.x - 120 * this.scaleX, this.y - 330 * this.scaleY, 'KOUD WATER!', '#9fdcff', 32, true);
  }

  /** Brandslang: aim at a dog and sweep a jet of water over that part of the lawn. */
  private updateHose(dtMs: number, ctx: BattleContext): void {
    this.hoseMs += dtMs;
    const dt = dtMs / 1000;
    const sprayEnd = HOSE_WINDUP_MS + this.stats.hoseDurationMs;
    const spraying = this.hoseMs >= HOSE_WINDUP_MS && this.hoseMs < sprayEnd;

    // Keep aiming at whichever dog is at the front right now (the aim itself eases over).
    this.hoseTarget = pickHoseTarget(ctx.dogs, this.x) ?? this.hoseTarget;
    const sx = this.x + RIG.shoulderFront.x * this.scaleX;
    const sy = this.y + RIG.shoulderFront.y * this.scaleY;
    let desired = this.hoseAim;
    if (this.hoseTarget) desired = Math.atan2(-(this.hoseTarget.x - sx), this.hoseTarget.y - 30 - sy);
    // A slow sweep around the target makes it a proper area attack.
    if (spraying) desired += Math.sin((this.hoseMs - HOSE_WINDUP_MS) / 260) * 0.16;
    this.hoseAim += (desired - this.hoseAim) * Math.min(1, dt * (spraying ? 6 : 10));

    const out = this.hoseMs < HOSE_WINDUP_MS ? Phaser.Math.Easing.Back.Out(this.hoseMs / HOSE_WINDUP_MS) : 1;
    const back = this.hoseMs > sprayEnd ? Math.min(1, (this.hoseMs - sprayEnd) / HOSE_RECOVER_MS) : 0;
    this.armFront.rotation = this.hoseAim * out * (1 - back) + (spraying ? (Math.random() - 0.5) * 0.04 : 0);
    this.armBack.rotation = -0.5 * out * (1 - back);
    // Braced against the kick of the hose.
    this.rig.rotation = (spraying ? 0.07 : 0.03 * out) * (1 - back);
    this.drawHoseTube();

    this.stream.clear();
    this.stream.setVisible(spraying);
    if (spraying) this.sprayWater(dtMs, ctx);

    if (this.hoseMs >= sprayEnd + HOSE_RECOVER_MS) {
      this.endHose();
      this.mode = 'idle';
      this.rig.setRotation(0);
      this.armFront.rotation = this.armBack.rotation = 0;
      this.throwTimer = Math.max(this.throwTimer, 700);
    }
  }

  /** Draw the jet from the nozzle and soak every dog inside the spray cone. */
  private sprayWater(dtMs: number, ctx: BattleContext): void {
    const a = this.armFront.rotation;
    const dirX = -Math.sin(a);
    const dirY = Math.cos(a);
    const tip = this.handWorld(RIG.hand + 58);
    // Length until it hits the lawn or runs out of pressure.
    let len = this.stats.hoseRange;
    if (dirY > 0.01) len = Math.min(len, (GROUND_Y - tip.y) / dirY);
    len = Math.max(80, len);
    const spread = Math.tan(this.stats.hoseConeHalfAngle);

    const g = this.stream;
    const nx = -dirY;
    const ny = dirX;
    const now = this.time;
    const SEG = 10;
    const band = (widthAt: (k: number) => number, wobble: number) => {
      const left: Phaser.Math.Vector2[] = [];
      const right: Phaser.Math.Vector2[] = [];
      for (let i = 0; i <= SEG; i++) {
        const k = i / SEG;
        const w = widthAt(k);
        const off = Math.sin(now * 28 - k * 9) * wobble * k;
        const cx = tip.x + dirX * len * k + nx * off;
        const cy = tip.y + dirY * len * k + ny * off;
        left.push(new Phaser.Math.Vector2(cx + nx * w, cy + ny * w));
        right.push(new Phaser.Math.Vector2(cx - nx * w, cy - ny * w));
      }
      return left.concat(right.reverse());
    };
    g.fillStyle(0x4dabf7, 0.35);
    g.fillPoints(band((k) => 7 + spread * len * k * 0.85, 10), true);
    g.fillStyle(0x9fdcff, 0.6);
    g.fillPoints(band((k) => 5 + spread * len * k * 0.45, 7), true);
    g.fillStyle(0xffffff, 0.75);
    g.fillPoints(band((k) => 2.5 + 6 * k, 4), true);

    const endX = tip.x + dirX * len;
    const endY = tip.y + dirY * len;
    const angleDeg = Phaser.Math.RadToDeg(Math.atan2(dirY, dirX));
    this.splashTimer -= dtMs;
    const splashNow = this.splashTimer <= 0;
    if (splashNow) {
      this.splashTimer = 45;
      ctx.fx.waterSplash(endX, endY, angleDeg, 4);
    }

    const dt = dtMs / 1000;
    for (const dog of ctx.dogs) {
      if (!dog.alive) continue;
      const dx = dog.x - tip.x;
      const dy = dog.y - 30 - tip.y;
      const along = dx * dirX + dy * dirY;
      if (along <= 0 || along > len + 60) continue;
      const across = Math.abs(dx * nx + dy * ny);
      if (across > 30 + spread * along) continue;
      // Closer to the nozzle means more pressure.
      const pressure = 1 - (along / this.stats.hoseRange) * 0.45;
      dog.soak(this.stats.hoseDps * dt, this.stats.hosePushSpeed * pressure, ctx);
      if (splashNow) ctx.fx.waterSplash(dog.x + 10, dog.y - 30, angleDeg, 3);
    }
  }

  /** The garden hose runs from his fist back to a tap behind him. */
  private drawHoseTube(): void {
    const a = this.armFront.rotation;
    const hx = RIG.shoulderFront.x - Math.sin(a) * (RIG.hand - 4);
    const hy = RIG.shoulderFront.y + Math.cos(a) * (RIG.hand - 4);
    const g = this.hoseTube;
    g.clear();
    const curve = new Phaser.Curves.CubicBezier(
      new Phaser.Math.Vector2(hx, hy),
      new Phaser.Math.Vector2(hx + 40, hy + 120),
      new Phaser.Math.Vector2(150, -20),
      new Phaser.Math.Vector2(190, 0),
    );
    g.lineStyle(13, 0x1e3a14, 1);
    curve.draw(g, 24);
    g.lineStyle(8, 0x3fae3a, 1);
    curve.draw(g, 24);
    g.lineStyle(2, 0xa6f08a, 0.8);
    curve.draw(g, 24);
  }

  private endHose(): void {
    this.held.setTexture(projectileKey(this.stats.projectile)).setScale(artScale(1.1)).setVisible(false);
    this.hoseTube.clear().setVisible(false);
    this.stream.clear().setVisible(false);
    this.hoseTarget = null;
  }

  // ---------- the baseball bat ----------

  private showBat(): void {
    this.held.setTexture(YARD.bat).setOrigin(0.5, 0.08).setScale(artScale(1.25)).setVisible(true);
  }

  private hideBat(): void {
    this.held.setTexture(projectileKey(this.stats.projectile)).setOrigin(0.5).setScale(artScale(1.1)).setVisible(false);
  }

  /** Off to the shed: to fetch the bat, or (returning) to put it back. */
  private startShedTrip(returning: boolean): void {
    this.mode = 'shedTrip';
    this.tripPhase = 'walkOut';
    this.tripReturning = returning;
    this.tripMs = 0;
  }

  private updateShedTrip(dtMs: number, ctx: BattleContext): void {
    const dt = dtMs / 1000;
    const door = ctx.yard.shedDoorway;
    if (this.tripPhase === 'walkOut' || this.tripPhase === 'walkBack') {
      const out = this.tripPhase === 'walkOut';
      const tx = out ? door.x : this.homeX;
      const ty = out ? door.y : this.homeY;
      const dx = tx - this.x;
      const step = WALK_SPEED * dt;
      this.turn = dx > 0 ? -1 : 1;
      this.x += Math.sign(dx) * Math.min(Math.abs(dx), step);
      this.y += (ty - this.y) * Math.min(1, dt * 4);
      this.setDepth(this.y + 5);
      // A stomping walk: legs swing, body bobs, arms pump.
      const w = this.time * 11;
      this.legs[0].rotation = Math.sin(w) * 0.32;
      this.legs[1].rotation = -Math.sin(w) * 0.32;
      this.rig.y = -Math.abs(Math.sin(w)) * 8;
      this.armBack.rotation = Math.sin(w) * 0.35;
      if (!this.hasBat) this.armFront.rotation = -Math.sin(w) * 0.35;
      if (Math.abs(dx) < 2) {
        this.rig.y = 0;
        this.legs[0].rotation = this.legs[1].rotation = 0;
        if (out) {
          this.tripPhase = 'inside';
          this.tripMs = this.tripReturning ? 600 : 1500;
          ctx.yard.openShed();
          this.scene.tweens.add({ targets: this, alpha: 0, duration: 220 });
          if (!this.tripReturning) ctx.yard.rattleShed(1300);
        } else {
          this.turn = 1;
          this.mode = 'idle';
          this.armFront.rotation = this.armBack.rotation = 0;
          this.throwTimer = Math.max(this.throwTimer, 500);
        }
      }
      return;
    }
    // Inside the shed.
    this.tripMs -= dtMs;
    if (this.tripMs <= 0) {
      if (this.tripReturning) {
        this.hasBat = false;
        this.hideBat();
      } else {
        this.hasBat = true;
        this.showBat();
        this.batAttacksLeft = this.stats.batAttacks;
        this.batAttackTimer = 500;
        ctx.fx.floatText(door.x - 40, door.y - 300 * this.stats.scale, 'HAHA, MIJN KNUPPEL!', '#ffb02e', 28, true);
        this.yellMs = 700;
      }
      this.scene.tweens.add({ targets: this, alpha: 1, duration: 200 });
      this.scene.time.delayedCall(350, () => ctx.yard.closeShed());
      this.tripPhase = 'walkBack';
    }
  }

  /** Dogs close enough to be reached with the bat. */
  private dogsInBatRange(ctx: BattleContext): Dog[] {
    const reach = this.stats.batReach * this.stats.scale;
    return ctx.dogs.filter((d) => d.alive && !d.isLured && d.x > this.x - reach && d.x < this.x + 60);
  }

  private startBatMove(ctx: BattleContext): void {
    const inRange = this.dogsInBatRange(ctx);
    // A dog in range might snatch the bat right out of his hands before he swings.
    if (Math.random() < this.stats.batStealChance) {
      this.loseBat(inRange.sort((a, b) => b.x - a.x)[0], ctx);
      return;
    }
    const near = inRange.length;
    const r = Math.random();
    this.batMove = near >= 4 && r < 0.35 ? 'whirl' : near >= 2 && r < 0.7 ? 'slam' : 'swing';
    this.mode = 'batting';
    this.actionT = 0;
    this.released = false;
    this.whirlTick = 0;
    this.smearFrom = this.armFront.rotation;
    if (this.batMove === 'whirl') ctx.fx.floatText(this.x - 60, this.y - 360 * this.stats.scale, 'WOEOESJ!', '#ffe066', 30, true);
  }

  private updateBatting(dtMs: number, ctx: BattleContext): void {
    if (this.batMove === 'swing') this.updateBatSwing(dtMs, ctx);
    else if (this.batMove === 'slam') this.updateBatSlam(dtMs, ctx);
    else this.updateWhirlwind(dtMs, ctx);
    if (this.actionT >= 1) this.finishBatMove();
  }

  /** A full baseball swing: load up behind the shoulder, rotate through, follow through. */
  private updateBatSwing(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 950);
    const WIND = 0.42, HIT = 0.56;
    let a: number;
    if (t < WIND) {
      const k = Phaser.Math.Easing.Cubic.Out(t / WIND);
      a = -2.35 * k;
      this.rig.rotation = 0.12 * k;
      this.armBack.rotation = 0.5 * k;
      this.legs[0].rotation = -0.1 * k;
    } else if (t < HIT) {
      const k = Phaser.Math.Easing.Cubic.In((t - WIND) / (HIT - WIND));
      a = -2.35 + 4.45 * k;
      this.rig.rotation = 0.12 - 0.28 * k;
      this.armBack.rotation = 0.5 - 1.6 * k;
      this.legs[0].rotation = -0.1 - 0.15 * k;
    } else {
      const k = (t - HIT) / (1 - HIT);
      a = k < 0.3 ? 2.1 + 0.4 * (k / 0.3) : 2.5 * (1 - Phaser.Math.Easing.Quadratic.InOut((k - 0.3) / 0.7));
      this.rig.rotation = -0.16 * (1 - k);
      this.armBack.rotation = -1.1 * (1 - k);
      this.legs[0].rotation = -0.25 * (1 - k);
    }
    this.armFront.rotation = a;
    if (t >= WIND && t < HIT + 0.04) this.drawSmear(this.smearFrom, a);
    else this.stream.clear().setVisible(false);
    this.smearFrom = a;
    if (t > WIND - 0.08 && t < WIND) this.yellMs = Math.max(this.yellMs, 80);

    if (!this.released && a >= 0.9) {
      this.released = true;
      const reach = this.stats.batReach * this.stats.scale;
      let hit = 0;
      for (const dog of ctx.dogs) {
        if (!dog.alive || dog.x < this.x - reach || dog.x > this.x + 60) continue;
        hit++;
        dog.takeDamage(this.stats.batSwingDamage, ctx, 620 + Math.random() * 200, 1 + Math.random() * 0.3);
        ctx.fx.biteImpact(dog.x + 10, dog.y - 40, true, false);
      }
      if (hit) {
        ctx.fx.floatText(this.x - reach * 0.6, this.y - 220, 'BONK!', '#ffffff', 40, true);
        this.scene.cameras.main.shake(200, 0.011);
      } else {
        this.scene.cameras.main.shake(80, 0.003);
      }
    }
  }

  /** Both hands on the bat, high over his head, and down into the lawn. */
  private updateBatSlam(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 1250);
    const UP = 0.46, DOWN = 0.56;
    if (t < UP) {
      const k = Phaser.Math.Easing.Cubic.Out(t / UP);
      this.armFront.rotation = -2.95 * k;
      this.armBack.rotation = 2.95 * k;
      this.rig.rotation = 0.08 * k;
      this.rig.y = -10 * k;
      this.yellMs = Math.max(this.yellMs, t > UP - 0.1 ? 80 : 0);
    } else if (t < DOWN) {
      const k = Phaser.Math.Easing.Cubic.In((t - UP) / (DOWN - UP));
      const a = -2.95 + 3.75 * k;
      this.drawSmear(this.armFront.rotation, a);
      this.armFront.rotation = a;
      this.armBack.rotation = 2.95 - 2.2 * k;
      this.rig.rotation = 0.08 - 0.3 * k;
      this.rig.y = -10 + 22 * k;
    } else {
      this.stream.clear().setVisible(false);
      const k = Math.max(0, (t - 0.8) / 0.2);
      this.armFront.rotation = 0.8 * (1 - k);
      this.armBack.rotation = 0.75 * (1 - k);
      this.rig.rotation = -0.22 * (1 - k);
      this.rig.y = 12 * (1 - k);
    }

    if (!this.released && t >= DOWN) {
      this.released = true;
      const tip = this.handWorld(RIG.hand + 150);
      const ix = tip.x;
      const iy = this.y;
      ctx.fx.shockwave(ix, iy, 0xffd23f);
      ctx.fx.ring(ix, iy, 0xffffff, 0.2, 3.4, 420, 0.3);
      ctx.fx.dust(ix, iy, 24);
      ctx.fx.floatText(ix, iy - 140, 'KRAK!', '#ffe066', 46, true);
      this.scene.cameras.main.shake(340, 0.018);
      for (const dog of ctx.dogs) {
        if (!dog.alive) continue;
        if (Math.abs(dog.x - ix) > BAT_SLAM_RADIUS || Math.abs(dog.y - iy) > 110) continue;
        dog.takeDamage(this.stats.batSlamDamage, ctx, 340 + Math.random() * 160, 1.8 + Math.random() * 0.4);
      }
    }
  }

  /** Spinning on the spot with the bat held out: everything in reach gets swatted, again and again. */
  private updateWhirlwind(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 1900);
    const spin = Phaser.Math.Easing.Sine.InOut(Math.min(1, t)) * Math.PI * 2 * 4;
    this.turn = Math.cos(spin);
    const k = Math.min(1, t / 0.12, (1 - t) / 0.12);
    this.armFront.rotation = 1.6 * k;
    this.armBack.rotation = -1.4 * k;
    this.rig.y = -Math.abs(Math.sin(spin * 2)) * 10 * k;
    this.legs[0].rotation = Math.sin(spin * 2) * 0.25 * k;
    this.legs[1].rotation = -Math.sin(spin * 2) * 0.25 * k;
    this.yellMs = Math.max(this.yellMs, 60);
    if (Math.random() < dtMs / 50) ctx.fx.dust(this.x + Phaser.Math.Between(-120, 120), this.y, 1);

    this.whirlTick -= dtMs;
    if (t > 0.1 && t < 0.92 && this.whirlTick <= 0) {
      this.whirlTick = 220;
      const reach = this.stats.batReach * this.stats.scale;
      ctx.fx.ring(this.x, this.y - 10, 0xfff0c0, 0.4, (reach / 64) * 1.2, 260, 0.3);
      for (const dog of ctx.dogs) {
        if (!dog.alive || Math.abs(dog.x - this.x) > reach || Math.abs(dog.y - this.y) > 120) continue;
        dog.takeDamage(this.stats.batWhirlDamage, ctx, 480 + Math.random() * 160, 0.9);
        ctx.fx.biteImpact(dog.x + 10, dog.y - 40, false, false);
      }
    }
  }

  /** A motion smear behind the bat during the fast part of a swing. */
  private drawSmear(fromA: number, toA: number): void {
    const g = this.stream;
    g.clear().setVisible(true);
    const sx = this.x + RIG.shoulderFront.x * this.scaleX;
    const sy = this.y + (this.rig.y + RIG.shoulderFront.y) * this.scaleY;
    const inner = (RIG.hand + 20) * this.stats.scale;
    const outer = (RIG.hand + 165) * this.stats.scale;
    const steps = 8;
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = fromA + ((toA - fromA) * i) / steps;
      pts.push(new Phaser.Math.Vector2(sx - Math.sin(a) * outer * this.turn, sy + Math.cos(a) * outer));
    }
    for (let i = steps; i >= 0; i--) {
      const a = fromA + ((toA - fromA) * i) / steps;
      pts.push(new Phaser.Math.Vector2(sx - Math.sin(a) * inner * this.turn, sy + Math.cos(a) * inner));
    }
    g.fillStyle(0xffffff, 0.35);
    g.fillPoints(pts, true);
  }

  private finishBatMove(): void {
    this.mode = 'idle';
    this.turn = 1;
    this.stream.clear().setVisible(false);
    this.rig.setRotation(0).setY(0);
    this.armFront.rotation = this.armBack.rotation = 0;
    this.legs[0].rotation = this.legs[1].rotation = 0;
    this.batAttacksLeft--;
    this.batAttackTimer = this.stats.batAttackIntervalMs;
    if (this.batAttacksLeft <= 0) this.startShedTrip(true);
  }

  /** A dog snatches the bat and runs home with it. That makes him furious. */
  private loseBat(thief: Dog, ctx: BattleContext): void {
    const hand = this.handWorld(RIG.hand + 60);
    this.hasBat = false;
    this.hideBat();
    this.batTimer = this.stats.batIntervalMs;
    const bat = this.scene.add.image(hand.x, hand.y, YARD.bat).setScale(artScale(0.9));
    const door = ctx.kennelDoorNear(thief.y);
    thief.runHome(door.x, door.y, bat);
    bat.setRotation(-1.45);
    ctx.fx.floatText(thief.x, thief.y - 90, 'GEJAT!', '#ffe066', 32, true);
    ctx.fx.floatText(this.x - 110 * this.stats.scale, this.y - 330 * this.stats.scale, 'MIJN KNUPPEL!!', '#ff4040', 30, true);
    ctx.fx.sparkle(thief.x, thief.y - 40, 0xffe066, 10);
    this.yellMs = 900;
    this.rage = Math.min(1, this.rage + this.stats.batStealRage);
    this.stampQueued = true;
    this.flashMs = 120;
  }

  // ---------- getting health back ----------

  heal(amount: number, ctx: BattleContext, showFx = true): void {
    if (!this.alive) return;
    const healed = Math.min(amount, this.stats.maxHp - this.hp);
    this.hp += healed;
    ctx.state.events.emit('neighbor:damaged', { hp: this.hp, maxHp: this.stats.maxHp, amount: 0, crit: false });
    if (showFx) ctx.fx.healBurst(this.x - 30 * this.scaleX, this.y - 330 * this.scaleY, Math.max(1, Math.round(amount)));
  }

  /** His wife throws the first-aid kit; it lands on the lawn in front of him. */
  private catchKitThrow(x: number, y: number): void {
    if (!this.alive || this.kit) return;
    const img = this.scene.add.image(x, y, YARD.kit).setScale(artScale(0.9)).setDepth(1800);
    const to = new Phaser.Math.Vector2(this.x - 130 * this.scaleX + Phaser.Math.Between(-15, 15), this.y + 8);
    this.kit = { img, from: new Phaser.Math.Vector2(x, y), to, t: 0, state: 'flying', stealMs: 0 };
  }

  private updateKit(dtMs: number, ctx: BattleContext): void {
    const kit = this.kit;
    if (!kit) return;
    if (kit.state === 'flying') {
      kit.t = Math.min(1, kit.t + dtMs / KIT_FLIGHT_MS);
      const k = kit.t;
      kit.img.setPosition(Phaser.Math.Linear(kit.from.x, kit.to.x, k), Phaser.Math.Linear(kit.from.y, kit.to.y, k) - Math.sin(k * Math.PI) * 130);
      kit.img.rotation = k * Math.PI * 3;
      if (k >= 1) {
        kit.state = 'lying';
        kit.img.setRotation(0.1).setDepth(kit.to.y);
        ctx.fx.dust(kit.to.x, kit.to.y, 6);
        ctx.fx.sparkle(kit.to.x, kit.to.y - 14, 0xff6b6b, 4);
      }
      return;
    }
    if (kit.state === 'lying') {
      // A gentle pulse so the player spots it.
      kit.img.setScale(artScale(0.9 + Math.sin(this.time * 10) * 0.05));
      const thief = ctx.dogs.find((d) => d.alive && !d.isLured && Math.abs(d.x - kit.to.x) < STEAL_RANGE.x && Math.abs(d.y - kit.to.y) < STEAL_RANGE.y);
      kit.stealMs = thief ? kit.stealMs + dtMs : Math.max(0, kit.stealMs - dtMs);
      if (thief && kit.stealMs >= STEAL_MS) {
        this.kit = null;
        ctx.fx.floatText(kit.to.x, kit.to.y - 60, 'GEJAT!', '#ffe066', 30, true);
        ctx.fx.sparkle(kit.to.x, kit.to.y - 14, 0xffe066, 8);
        thief.lureTo(Phaser.Math.Between(240, 420), thief.y, 900, kit.img.setScale(artScale(0.75)));
        this.yellMs = 700;
        ctx.fx.floatText(this.x - 110 * this.scaleX, this.y - 330 * this.scaleY, 'HÉ! DAT IS VAN MIJ!', '#ff6b6b', 24, true);
      }
      return;
    }
    // Held: in his fist.
    const hand = this.handWorld(RIG.hand + 10);
    kit.img.setPosition(hand.x, hand.y).setDepth(this.depth + 1).setRotation(0);
  }

  private startPickup(): void {
    this.mode = 'healing';
    this.actionT = 0;
  }

  /** Bend over, grab the kit, slap a plaster on. */
  private updatePickup(dtMs: number, ctx: BattleContext): void {
    const kitBefore = this.kit;
    const t = (this.actionT += dtMs / PICKUP_MS);
    // Snatched away before he got to it: straighten up again.
    if (!kitBefore && t < 0.5) this.actionT = 1 - t;
    const k = Math.sin(Math.min(1, this.actionT) * Math.PI);
    this.rig.rotation = -0.32 * k;
    this.armFront.rotation = 0.55 * k;
    this.armBack.rotation = -0.2 * k;
    const kit = this.kit;
    if (kit && kit.state === 'lying' && this.actionT >= 0.45) kit.state = 'held';
    if (kit && kit.state === 'held' && this.actionT >= 0.8) {
      this.kit = null;
      ctx.fx.sparkle(kit.img.x, kit.img.y, 0xffffff, 6);
      kit.img.destroy();
      this.heal(this.stats.maxHp * this.stats.wifeHealFrac, ctx);
      this.addPlaster();
    }
    if (this.actionT >= 1) {
      this.mode = 'idle';
      this.rig.setRotation(0);
      this.armFront.rotation = this.armBack.rotation = 0;
    }
  }

  private addPlaster(): void {
    if (this.plasters >= PLASTER_SPOTS.length) return;
    const [ox, oy, r] = PLASTER_SPOTS[this.plasters++];
    const p = this.scene.add.image(RIG.neck.x + ox, RIG.neck.y + oy, YARD.plaster).setScale(artScale(1.1)).setRotation(r);
    this.rig.addAt(p, this.rig.getIndex(this.head) + 1);
    this.scene.tweens.add({ targets: p, scale: { from: artScale(2), to: artScale(1.1) }, duration: 220, ease: 'Back.easeOut' });
  }

  /** Barbecue: grab a sausage, lob a spare one onto the lawn to distract the dogs, and eat. */
  private updateGrill(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / GRILL_MS);
    const TURN = 0.18, LIFT = 0.32, EAT_END = 0.92;
    /** Arm angle that brings the (shortened) arm's fist up to his mouth. */
    const EAT_ARM = 2.6;
    if (!this.grillFlared && t >= 0.08) {
      this.grillFlared = true;
      ctx.yard.flareGrill();
      ctx.fx.floatText(ctx.yard.bbqGrill.x, ctx.yard.bbqGrill.y - 60, 'SSSSSS...', '#ffb02e', 22);
    }
    if (t < TURN) {
      // Reach back to the grill behind him.
      const k = Phaser.Math.Easing.Quadratic.Out(t / TURN);
      this.armBack.rotation = -1.4 * k;
      this.rig.rotation = 0.06 * k;
    } else if (t < LIFT) {
      const k = (t - TURN) / (LIFT - TURN);
      this.armBack.rotation = -1.4 * (1 - k);
      this.armFront.rotation = EAT_ARM * Phaser.Math.Easing.Quadratic.Out(k);
      // Foreshortening the arm reads as bending the elbow to bring the sausage to his mouth.
      this.armFront.scaleY = artScale(1 - 0.5 * k);
      this.rig.rotation = 0.06 * (1 - k);
    } else if (t < EAT_END) {
      // Chomp chomp.
      this.armFront.rotation = EAT_ARM + Math.sin(this.time * 18) * 0.06;
      this.armFront.scaleY = artScale(0.5);
      this.yellMs = Math.sin(this.time * 18) > 0 ? 40 : 0;
      const share = dtMs / GRILL_MS / (EAT_END - LIFT);
      const portion = this.stats.maxHp * this.stats.bbqHealFrac * share;
      this.grillHealed += portion;
      this.heal(portion, ctx, false);
      this.held.scaleX = artScale(2.2 * Math.max(0.25, 1 - (t - LIFT) / (EAT_END - LIFT)));
      if (Math.random() < dtMs / 120) ctx.fx.dust(this.x + RIG.mouth.x * this.scaleX, this.y + RIG.mouth.y * this.scaleY + 10, 1);
    } else {
      const k = Math.max(0, 1 - (t - EAT_END) / (1 - EAT_END));
      this.armFront.rotation = EAT_ARM * k;
      this.armFront.scaleY = artScale(1 - 0.5 * k);
      this.held.setVisible(false);
    }

    if (!this.released && t >= TURN) {
      this.released = true;
      this.held.setTexture(YARD.sausage).setScale(artScale(2.2)).setVisible(true);
      this.throwDecoy(ctx);
    }
    if (t >= EAT_END && this.grillHealed > 0) {
      ctx.fx.healBurst(this.x - 30 * this.scaleX, this.y - 330 * this.scaleY, Math.max(1, Math.round(this.grillHealed)));
      ctx.fx.floatText(this.x - 120 * this.scaleX, this.y - 380 * this.scaleY, 'MMMM, LEKKER!', '#ffb02e', 24, true);
      this.grillHealed = 0;
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.held.setTexture(projectileKey(this.stats.projectile)).setScale(artScale(1.1)).setVisible(false);
      this.rig.setRotation(0);
      this.armFront.rotation = this.armBack.rotation = 0;
      this.armFront.scaleY = artScale();
    }
  }

  /** A spare sausage flies over his head onto our lawn, and some of the dogs go after it. */
  private throwDecoy(ctx: BattleContext): void {
    const from = new Phaser.Math.Vector2(ctx.yard.bbqGrill.x, ctx.yard.bbqGrill.y);
    const to = new Phaser.Math.Vector2(Phaser.Math.Between(560, 840), Phaser.Math.Between(LAWN.top + 40, LAWN.bottom - 20));
    const img = this.scene.add.image(from.x, from.y, YARD.sausage).setScale(artScale(1.3)).setDepth(1800);
    this.decoys.push({ img, from, to, t: 0, msLeft: DECOY_FLIGHT_MS + this.stats.bbqMunchMs + 3000 });

    const candidates = ctx.dogs.filter((d) => d.alive && !d.isLured).sort((a, b) => b.x - a.x);
    const count = Math.ceil(candidates.length * this.stats.bbqLureShare);
    for (const dog of candidates.slice(0, count)) {
      dog.lureTo(to.x + Phaser.Math.Between(-45, 45), to.y + Phaser.Math.Between(-18, 18), this.stats.bbqMunchMs);
    }
    if (count > 0) ctx.fx.floatText(to.x, to.y - 90, 'WORSTJE!', '#ffb02e', 28, true);
  }

  private updateDecoys(dtMs: number): void {
    for (const d of this.decoys) {
      d.msLeft -= dtMs;
      if (d.t < 1) {
        d.t = Math.min(1, d.t + dtMs / DECOY_FLIGHT_MS);
        d.img.setPosition(Phaser.Math.Linear(d.from.x, d.to.x, d.t), Phaser.Math.Linear(d.from.y, d.to.y, d.t) - Math.sin(d.t * Math.PI) * 260);
        d.img.rotation = d.t * Math.PI * 4;
        if (d.t >= 1) d.img.setRotation(0.2).setDepth(d.to.y - 2);
      } else if (d.msLeft < 400) {
        d.img.setAlpha(Math.max(0, d.msLeft / 400));
      }
    }
    if (this.decoys.some((d) => d.msLeft <= 0)) {
      for (const d of this.decoys) if (d.msLeft <= 0) d.img.destroy();
      this.decoys = this.decoys.filter((d) => d.msLeft > 0);
    }
  }

  // ---------- pizza ----------

  private updatePizza(dtMs: number, ctx: BattleContext): void {
    this.pizzaEatTimer -= dtMs;
    const pizza = this.pizza;
    if (!pizza) return;
    const thief = pizza.update(dtMs, ctx, this.stats.pizzaMunchMs);
    if (thief) {
      this.yellMs = 800;
      ctx.fx.floatText(this.x - 110 * this.scaleX, this.y - 330 * this.scaleY, 'MIJN PIZZA!!', '#ff4040', 28, true);
      this.stampQueued = true;
      // Mid-bite he drops what he is doing and stamps straight away.
      if (this.mode === 'pizza') {
        this.endPizzaSlice();
        this.startStamp();
      }
    }
    if (pizza.done) {
      pizza.destroy();
      this.pizza = null;
    }
  }

  private startPizzaSlice(): void {
    this.mode = 'pizza';
    this.actionT = 0;
    this.pizzaHealed = 0;
    this.pizzaGrabbed = false;
  }

  /** Bend down to the box, grab a slice, and wolf it down. */
  private updatePizzaSlice(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / PIZZA_EAT_MS);
    const BEND = 0.28, LIFT = 0.45, EAT_END = 0.9;
    const EAT_ARM = 2.6;
    if (!this.pizzaGrabbed && t >= BEND) {
      this.pizzaGrabbed = true;
      const slice = this.pizza?.takeSlice();
      if (slice) {
        slice.destroy();
        this.held.setTexture(YARD.slice).setScale(artScale(2.4)).setRotation(Math.PI).setVisible(true);
      } else {
        // The dogs got the last one first: straighten up again.
        this.actionT = 1 - t;
      }
    }
    const got = this.held.visible && this.held.texture.key === YARD.slice;
    if (t < BEND || !got) {
      const k = Math.sin(Math.min(1, this.actionT) * Math.PI);
      this.rig.rotation = -0.32 * k;
      this.armFront.rotation = 0.55 * k;
    } else if (t < LIFT) {
      const k = (t - BEND) / (LIFT - BEND);
      this.rig.rotation = -0.32 * (1 - k);
      this.armFront.rotation = 0.55 + (EAT_ARM - 0.55) * Phaser.Math.Easing.Quadratic.Out(k);
      this.armFront.scaleY = artScale(1 - 0.5 * k);
    } else if (t < EAT_END) {
      this.rig.rotation = 0;
      this.armFront.rotation = EAT_ARM + Math.sin(this.time * 18) * 0.06;
      this.armFront.scaleY = artScale(0.5);
      this.yellMs = Math.sin(this.time * 18) > 0 ? 40 : 0;
      const share = dtMs / PIZZA_EAT_MS / (EAT_END - LIFT);
      const portion = this.stats.maxHp * this.stats.pizzaSliceHealFrac * share;
      this.pizzaHealed += portion;
      this.heal(portion, ctx, false);
      this.held.scaleX = artScale(2.4 * Math.max(0.25, 1 - (t - LIFT) / (EAT_END - LIFT)));
      if (Math.random() < dtMs / 120) ctx.fx.dust(this.x + RIG.mouth.x * this.scaleX, this.y + RIG.mouth.y * this.scaleY + 10, 1);
    } else {
      const k = Math.max(0, 1 - (t - EAT_END) / (1 - EAT_END));
      this.armFront.rotation = EAT_ARM * k;
      this.armFront.scaleY = artScale(1 - 0.5 * k);
      this.held.setVisible(false);
    }
    if (t >= EAT_END && this.pizzaHealed > 0) {
      ctx.fx.healBurst(this.x - 30 * this.scaleX, this.y - 330 * this.scaleY, Math.max(1, Math.round(this.pizzaHealed)));
      ctx.fx.floatText(this.x - 120 * this.scaleX, this.y - 380 * this.scaleY, Phaser.Utils.Array.GetRandom(PIZZA_WORDS), '#ffb02e', 24, true);
      this.pizzaHealed = 0;
    }
    if (this.actionT >= 1) this.endPizzaSlice();
  }

  private endPizzaSlice(): void {
    this.mode = 'idle';
    this.pizzaEatTimer = this.stats.pizzaEatIntervalMs;
    this.held.setTexture(projectileKey(this.stats.projectile)).setScale(artScale(1.1)).setRotation(0).setVisible(false);
    this.rig.setRotation(0);
    this.armFront.rotation = this.armBack.rotation = 0;
    this.armFront.scaleY = artScale();
  }

  /** The stamp: jump and slam the ground. Also what he does right after a dog steals from him. */
  private startStamp(): void {
    this.stampQueued = false;
    this.mode = 'slamming';
    this.actionT = 0;
    this.released = false;
    this.slamTimer = this.stats.slamIntervalMs;
  }

  private clearYardProps(): void {
    this.pizza?.destroy();
    this.pizza = null;
    this.kit?.img.destroy();
    this.kit = null;
    for (const d of this.decoys) d.img.destroy();
    this.decoys = [];
  }

  override destroy(fromScene?: boolean): void {
    this.clearYardProps();
    this.stream?.destroy();
    super.destroy(fromScene);
  }

  private reportRage(ctx: BattleContext): void {
    const value = Math.round(this.rage * 200) / 200;
    if (value === this.reportedRage) return;
    this.reportedRage = value;
    ctx.state.events.emit('neighbor:rage', { value: this.rage, raging: this.mode === 'raging' });
  }

  /** Wind up over the shoulder, whip forward, release, recover. */
  private updateThrow(dtMs: number, ctx: BattleContext): void {
    if (this.stats.projectile === 'brick') {
      this.updateHardThrow(dtMs, ctx);
      return;
    }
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

  /**
   * Bricks get a fastball: he leans back with the brick high behind his head, eyes on one dog,
   * then steps in and whips it flat and hard straight at it.
   */
  private updateHardThrow(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 640);
    const WIND = 0.42, SWING = 0.56;
    let angle: number;
    let lean: number;
    if (t < WIND) {
      const k = Phaser.Math.Easing.Cubic.Out(t / WIND);
      angle = k * -3.05;
      lean = k * 0.1;
    } else if (t < SWING) {
      const k = Phaser.Math.Easing.Cubic.In((t - WIND) / (SWING - WIND));
      angle = -3.05 + k * 4.55;
      lean = 0.1 - k * 0.26;
    } else {
      const k = Phaser.Math.Easing.Cubic.Out((t - SWING) / (1 - SWING));
      angle = 1.5 * (1 - k);
      lean = -0.16 * (1 - k);
    }
    this.armFront.rotation = angle;
    this.armBack.rotation = -angle * 0.25;
    this.rig.rotation = lean;
    // Step into the throw with the front leg.
    this.legs[0].rotation = t > WIND ? -0.22 * Math.sin(Math.min(1, (t - WIND) / (1 - WIND)) * Math.PI) : 0;
    if (t > WIND - 0.1 && t < WIND) this.yellMs = Math.max(this.yellMs, 80);

    if (!this.released && t >= SWING - 0.02) {
      this.released = true;
      this.held.setVisible(false);
      this.yellMs = 300;
      const hand = this.handWorld();
      ctx.fx.ring(hand.x, hand.y, 0xffffff, 0.15, 0.9, 180);
      this.scene.cameras.main.shake(90, 0.004);
      const targets = pickTargets(ctx.dogs, this.stats.throwsPerVolley);
      for (const target of targets) ctx.throwAt(hand.x, hand.y, target);
      if (Math.random() < this.stats.quickThrowChance) this.throwTimer = this.stats.throwIntervalMs * 0.5;
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.armFront.rotation = this.armBack.rotation = 0;
      this.rig.setRotation(0);
      this.legs[0].rotation = 0;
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
        // A dog running off with his stuff is already out of reach.
        if (dog.alive && !dog.isLured && dog.x > MELEE_LINE_X - 180) dog.takeDamage(this.stats.slamDamage, ctx, 240 + Math.random() * 160);
      }
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.rig.setScale(1).setY(0);
      this.armFront.rotation = this.armBack.rotation = 0;
    }
  }

  private handWorld(reach: number = RIG.hand): Phaser.Math.Vector2 {
    const a = this.armFront.rotation;
    const lx = RIG.shoulderFront.x - Math.sin(a) * reach;
    const ly = RIG.shoulderFront.y + Math.cos(a) * reach;
    return new Phaser.Math.Vector2(this.x + (this.rig.x + lx) * this.scaleX, this.y + (this.rig.y + ly) * this.scaleY);
  }

  private animate(dt: number, ctx: BattleContext): void {
    if (this.alive) this.scaleX = this.stats.scale * this.turn;
    const t = this.time;
    const rage = this.look.rage;
    const raging = this.mode === 'raging';
    const busy = this.mode !== 'idle' && this.mode !== 'rising' && this.alive;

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
      const armLen = this.armFront.scaleY / artScale();
      const reach = (this.mode === 'hosing' ? RIG.hand + 22 : this.hasBat ? RIG.hand - 6 : RIG.hand + 6) * armLen;
      this.held.setPosition(RIG.shoulderFront.x - Math.sin(a) * reach, RIG.shoulderFront.y + Math.cos(a) * reach);
      this.held.rotation = a;
      if (this.mode === 'grilling') {
        // Held level, poking from his fist into his mouth.
        this.held.x += 26;
        this.held.rotation = 0.1;
      }
    }
    // Legs plant firmly; a little stance shift while busy.
    const steppingIn = (this.mode === 'throwing' && this.stats.projectile === 'brick') || this.mode === 'shedTrip' || this.mode === 'batting';
    if (!raging && !steppingIn) {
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
    const screaming = raging || (this.mode === 'roaring' && this.actionT >= ROAR_RELEASE);
    const headKey = neighborKey(this.stats.level, screaming ? 'headScream' : this.yellMs > 0 ? 'headYell' : 'head');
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

/** What he says after a slice of pizza. */
const PIZZA_WORDS = ['MMMM, PIZZA!', 'NOG EEN PUNTJE!', 'SMULLEN!'];

/** What he screams during a fit of rage (woede). Kept family friendly. */
const SHOUTS = ['GRAAAAH!', 'WEG!!', 'MIJN GAZON!', 'AAARGH!', 'FOEI!', 'STOUTE HONDEN!', 'GRRRR!'];

/** Aim the hose at the front line: the dog closest to him, within reach. */
function pickHoseTarget(dogs: readonly Dog[], fromX: number): Dog | null {
  let best: Dog | null = null;
  for (const d of dogs) {
    if (d.alive && d.x > fromX - 760 && (!best || d.x > best.x)) best = d;
  }
  return best;
}

/** Prefer dogs closest to him, with some randomness so throws spread over the pack. */
function pickTargets(dogs: readonly Dog[], count: number): Dog[] {
  const alive = dogs.filter((d) => d.alive);
  alive.sort((a, b) => b.x - a.x + (Math.random() - 0.5) * 300);
  return alive.slice(0, count);
}
