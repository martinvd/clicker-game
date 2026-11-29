import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { sfx } from '../audio/Sfx';
import { bodySize, DOG_PARTS, dogKey } from '../art/dogArt';
import { FX } from '../art/fxArt';
import type { DogBreed } from '../config/breeds';
import { LAWN, MELEE_LINE_X } from '../config/layout';
import type { BattleContext } from '../systems/BattleContext';
import type { ShedCat } from './ShedCat';
import { approach, hump, moveToward, Spring, wobble } from '../fx/motion';
import { type IdleKind, type Personality, rollIdle, rollName, rollPersonality } from '../config/personalities';
import { BODY_FONT } from '../ui/theme';

type DogState = 'spawning' | 'running' | 'attacking' | 'cheering' | 'dying';

const BITE_MS = 240;
const HP_BAR_W = 46;
/** At most this many name tags on screen at once, so a big pack doesn't turn into a wall of text. */
const MAX_TAGS = 4;
const PLAY_BOW_MS = 650;
const IDLE_MS: Record<IdleKind, [number, number]> = {
  scratch: [1200, 2000],
  sniff: [1800, 3200],
  play: [2600, 4000],
  nap: [3000, 6000],
  shake: [650, 650],
};

/** Something to do while there is nothing to bite. */
interface IdleAct {
  kind: IdleKind;
  ms: number;
  total: number;
  t: number;
  /** The other dog in a game of tag, and the spot they run circles around. */
  partner: Dog | null;
  cx: number;
  cy: number;
  angle: number;
  /** Where a sniffing dog is ambling to. */
  tx: number;
  ty: number;
  emoteMs: number;
}

/**
 * A dog is a rig of part images inside a container. All motion (run cycle, bites, wagging,
 * knockback hops, death tumble) is procedural, driven from update() rather than baked frames.
 */
export class Dog extends Phaser.GameObjects.Container {
  readonly breed: DogBreed;
  readonly dogName: string;
  readonly personality: Personality;
  hp: number;
  maxHp: number;
  private mode: DogState = 'spawning';

  private readonly rig: Phaser.GameObjects.Container;
  private readonly head: Phaser.GameObjects.Image;
  private readonly tail: Phaser.GameObjects.Image;
  private readonly legs: Phaser.GameObjects.Image[];
  private readonly parts: Phaser.GameObjects.Image[];
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly aura: Phaser.GameObjects.Image;
  private readonly hpBack: Phaser.GameObjects.Rectangle;
  private readonly hpFill: Phaser.GameObjects.Rectangle;
  private readonly hpTrail: Phaser.GameObjects.Rectangle;
  /** Little stars circling the head while stunned. Created on first stun. */
  private dizzyStars: Phaser.GameObjects.Image[] | null = null;
  private stunMs = 0;
  /** Lured away from the fight: run to a spot, then munch (a sausage) or shake (a stolen first-aid kit). */
  private lure: { x: number; y: number; munchMs: number; carried: Phaser.GameObjects.Image | null; home: boolean; inside: boolean; barkAtX: number | null } | null = null;

  /** Piling onto the cat from his shed instead of fighting him. */
  private chasing = false;
  /** Where around the cat this dog likes to grab it. */
  private readonly catAngle = Math.random() * Math.PI * 2;

  private readonly laneY: number;
  private readonly stopX: number;
  private phase = Math.random() * Math.PI * 2;
  private attackTimer = Math.random() * 400;
  private biteT = -1;
  private bitLanded = false;
  private flashMs = 0;
  private hop = { y: 0, vy: 0, vx: 0 };
  private trailTimer = 0;
  private trailShown = 1;
  private lastHpMod = 1;
  private readonly bodyY: number;
  private readonly bodyW: number;

  // ---- animation state (pure presentation; the simulation never reads it) ----
  /** Which way the dog wants to face, and the shown value that turns through 0 for a quick flip. */
  private facing = 1;
  private facingShown = 1;
  /** Blend weights, so poses ease into each other instead of popping. */
  private wRun = 0;
  private wCheer = 0;
  private wStun = 0;
  private wFight = 0;
  /** Squash (negative) and stretch (positive) that wobbles back after landings, lunges and hits. */
  private readonly squash = new Spring(380, 15);
  /** Recoil from being hit: the head snaps back and the body rocks. */
  private readonly recoil = new Spring(240, 13);
  /** Tail and ears trail behind the body's bounce. */
  private tailLag = 0;
  private lastRigY = 0;
  private lastBiteT = -1;
  /** Time in the air after a knockback, its expected length, and a backflip for the big ones. */
  private air = { t: 0, total: 0, flip: 0 };
  private landSpeed = 0;
  private dustOnLanding = false;

  // ---- character: idle antics, name tag ----
  private idle: IdleAct | null = null;
  /** Pause before the next idle antic. */
  private idleGapMs = 300 + Math.random() * 900;
  /** True on frames where this dog had nothing to do, so another dog may invite it to play. */
  private idleOk = false;
  private idleMoving = false;
  /** Time spent at the line with nobody in reach. */
  private waitMs = 0;
  /** Happy hopping left after a win. */
  private cheerMs = 0;
  /** A snuffelaar stopping for a quick sniff on the way to the fight. */
  private sniffMs = 0;
  /** An angsthaas trembling after a fright. */
  private trembleMs = 0;
  private frightCry = false;
  private wSit = 0;
  private wSniff = 0;
  private wNap = 0;
  private wBow = 0;
  private tag: Phaser.GameObjects.Text | null = null;
  private tagMs = 0;
  private tagWanted = 1800;
  private readonly tagY: number;

  constructor(scene: Phaser.Scene, x: number, y: number, breed: DogBreed, hpMod: number, takenNames: Iterable<string> = []) {
    super(scene, x, y);
    this.breed = breed;
    this.personality = rollPersonality();
    this.dogName = rollName(new Set(takenNames));
    this.maxHp = breed.hp * hpMod * this.personality.hp;
    this.hp = this.maxHp;
    this.lastHpMod = hpMod;
    this.laneY = Phaser.Math.Between(LAWN.top + 26, LAWN.bottom - 4);
    this.stopX = MELEE_LINE_X - Phaser.Math.Between(0, 70) + (this.laneY - LAWN.top) * 0.25;

    const t = breed.tier;
    const { w: bw, h: bh } = bodySize(breed.look);
    this.bodyW = bw;
    this.bodyY = -40 - bh * 0.15;
    const hipY = this.bodyY + bh * 0.2;
    const img = (key: string, x: number, y: number, ox: number, oy: number, w: number, h: number) =>
      scene.add.image(x, y, key).setOrigin(ox / w, oy / h).setScale(artScale());

    const L = DOG_PARTS;
    this.shadow = scene.add.ellipse(0, 0, bw * 1.1, 14, 0x000000, 0.3);
    this.aura = scene.add.image(0, this.bodyY, FX.glow).setBlendMode(Phaser.BlendModes.ADD).setTint(0xff3d1a).setScale(1.3, 0.9).setAlpha(0);
    const leg = (x: number) => img(dogKey(t, 'leg'), x, hipY, L.leg.ox, L.leg.oy, L.leg.w, L.leg.h);
    const farBack = leg(-bw * 0.28 + 5).setTint(0x9a8f8f);
    const farFront = leg(bw * 0.3 + 5).setTint(0x9a8f8f);
    this.tail = img(dogKey(t, 'tail'), -bw * 0.46, this.bodyY - bh * 0.2, L.tail.ox, L.tail.oy, L.tail.w, L.tail.h);
    const body = img(dogKey(t, 'body'), 0, this.bodyY, L.body.ox, L.body.oy, L.body.w, L.body.h);
    const nearBack = leg(-bw * 0.28);
    const nearFront = leg(bw * 0.3);
    this.head = img(dogKey(t, 'head'), bw * 0.36, this.bodyY - bh * 0.22, L.head.ox, L.head.oy, L.head.w, L.head.h);
    this.legs = [nearFront, farBack, farFront, nearBack];
    this.parts = [farBack, farFront, this.tail, body, nearBack, nearFront, this.head];

    this.rig = scene.add.container(0, 0, [this.aura, ...this.parts]);
    const barY = this.bodyY - bh * 0.5 - 52;
    this.tagY = barY - 15;
    this.hpBack = scene.add.rectangle(-HP_BAR_W / 2, barY, HP_BAR_W, 7, 0x1a0a10, 0.85).setOrigin(0, 0.5).setStrokeStyle(1.5, 0x000000, 0.9);
    this.hpTrail = scene.add.rectangle(-HP_BAR_W / 2 + 1, barY, HP_BAR_W - 2, 4, 0xffffff, 0.9).setOrigin(0, 0.5);
    this.hpFill = scene.add.rectangle(-HP_BAR_W / 2 + 1, barY, HP_BAR_W - 2, 4, 0x3ddc84).setOrigin(0, 0.5);
    this.add([this.shadow, this.rig, this.hpBack, this.hpTrail, this.hpFill]);

    // Pop out of the kennel door with a little hop.
    this.setScale(0.1 * breed.scale);
    this.hop.vy = -260;
    this.squash.kick(4);
    scene.tweens.add({
      targets: this,
      scale: breed.scale,
      duration: 260,
      ease: 'Back.easeOut',
      onComplete: () => {
        if (this.mode === 'spawning') this.mode = 'running';
      },
    });
    scene.add.existing(this);
  }

  get alive(): boolean {
    return this.mode !== 'dying';
  }

  get isEngaged(): boolean {
    // A lured dog borrows the 'attacking' pose while munching or inside its kennel, but isn't biting him.
    // Stunned dogs aren't biting either.
    return this.mode === 'attacking' && !this.lure && !this.chasing && this.stunMs <= 0;
  }

  /** Dazed by a roar. */
  get isStunned(): boolean {
    return this.stunMs > 0;
  }

  /** Inside its kennel, out of sight: nothing can target or hurt it until it comes back out. */
  get isHidden(): boolean {
    return this.lure?.inside === true;
  }

  /** Where bites land and where floating numbers start. */
  get mouthX(): number {
    return this.x + (this.bodyW * 0.36 + 34) * this.scaleX;
  }

  get mouthY(): number {
    return this.y + (this.bodyY - 10) * this.scaleY + this.hop.y;
  }

  /** `lift` scales how high a knockback launches the dog. */
  takeDamage(amount: number, ctx: BattleContext, knockback = 0, lift = 1): void {
    if (!this.alive || this.isHidden) return;
    this.endIdle();
    knockback *= this.personality.knockback;
    if (this.personality.id === 'angsthaas') this.fright();
    this.hp -= amount;
    this.flashMs = 90;
    this.recoil.kick(-7 - Math.min(8, knockback / 80));
    this.squash.kick(-2.5);
    if (knockback > 0) {
      if (this.hp > 0) sfx.yelp(this.x, this.breed.tier);
      this.hop.vy = (-320 - Math.random() * 120) * lift;
      this.hop.vx = -knockback;
      // Launched: stretch, and the big ones turn a backflip on the way.
      this.air = { t: 0, total: (2 * -this.hop.vy) / 1400, flip: lift >= 1.4 ? -Math.PI * 2 : 0 };
      this.squash.kick(5);
      // Knocked out of a bite: drop it, so the dog doesn't slide back frozen mid-lunge and land it later.
      this.biteT = -1;
      if (this.mode === 'attacking') this.mode = 'running';
    }
    if (this.hp <= 0 && !this.patchedUp && Math.random() < ctx.state.stats.extra.vetChance) {
      // The vet's work: once per life, a dog shrugs off a hit that should have floored it.
      this.patchedUp = true;
      this.hp = this.maxHp * 0.35;
      ctx.fx.floatText(this.x, this.y - 70, 'TAAI!', '#7ad7ff', 18);
      ctx.fx.sparkle(this.x, this.y - 30, 0x7ad7ff, 6);
      return;
    }
    if (this.hp <= 0) this.die(ctx);
  }

  /** Already saved once by the vet. */
  private patchedUp = false;

  /** Dazed by the neighbor's roar: no running or biting for a moment. */
  stun(ms: number): void {
    if (!this.alive || this.isHidden) return;
    this.endIdle();
    if (this.personality.id === 'angsthaas') this.fright();
    this.stunMs = Math.max(this.stunMs, ms);
    this.biteT = -1;
    if (!this.dizzyStars) {
      this.dizzyStars = [0, 1, 2].map(() =>
        this.scene.add.image(0, 0, FX.star).setTint(0xffe066).setScale(0.45).setBlendMode(Phaser.BlendModes.ADD),
      );
      this.add(this.dizzyStars);
    }
    for (const s of this.dizzyStars) s.setVisible(true);
  }

  /**
   * Distracted: run to (x, y), then spend `munchMs` there before rejoining the fight.
   * A `carried` prop (taken over by the dog) is held in its mouth and destroyed when it is done.
   */
  lureTo(x: number, y: number, munchMs: number, carried: Phaser.GameObjects.Image | null = null): void {
    if (!this.alive) {
      carried?.destroy();
      return;
    }
    this.dropCarried();
    this.endIdle();
    this.lure = { x, y, munchMs, carried, home: false, inside: false, barkAtX: null };
    this.biteT = -1;
    if (carried) {
      carried.setPosition(this.bodyW * 0.36 + 30, this.bodyY - 4).setRotation(0).setScale(carried.scaleX / this.scaleX);
      this.rig.add(carried);
    }
  }

  /**
   * Run home with a trophy: into the kennel at (doorX, doorY), and come back out a moment later
   * as a fresh dog at full health.
   */
  runHome(doorX: number, doorY: number, carried: Phaser.GameObjects.Image): void {
    this.lureTo(doorX, doorY, 700, carried);
    if (this.lure) this.lure.home = true;
  }

  /** Distracted by someone on the street: run to the fence at (x, y) and bark at `atX` for `ms`. */
  barkAt(x: number, y: number, ms: number, atX: number): void {
    this.lureTo(x, y, ms);
    if (this.lure) this.lure.barkAtX = atX;
  }

  /** Free to be distracted: out on the lawn and not already busy with something else. */
  get distractible(): boolean {
    return this.alive && this.mode !== 'spawning' && !this.lure && !this.chasing && this.stunMs <= 0;
  }

  /** Called off a lure that has lost its point (the pizza box it was sent to is empty). */
  cancelLure(ctx: BattleContext): void {
    if (this.lure && !this.lure.home && !this.lure.carried) this.endLure(ctx);
  }

  get isChasingCat(): boolean {
    return this.chasing;
  }

  get isLured(): boolean {
    return this.lure !== null;
  }

  private dropCarried(): void {
    if (!this.lure?.carried) return;
    this.lure.carried.destroy();
    this.lure.carried = null;
  }

  /** Returns true while the lure is in charge of this dog's movement. */
  private updateLure(dtMs: number, ctx: BattleContext): boolean {
    const lure = this.lure;
    if (!lure) return false;
    if (ctx.intermission) {
      // Cut short while inside the kennel: come back out visible and at full size.
      if (lure.inside) {
        this.scene.tweens.killTweensOf(this);
        this.setAlpha(1).setScale(this.breed.scale);
      }
      this.endLure(ctx);
      return false;
    }
    const dt = dtMs / 1000;
    const dx = lure.x - this.x;
    if (Math.abs(dx) > 10) {
      const speed = this.breed.speed * 1.15 * ctx.state.stats.mods.speed;
      this.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
      this.y += (lure.y - this.y) * Math.min(1, dt * 3);
      this.phase += dt * (speed / 9);
      this.facing = dx < 0 ? -1 : 1;
      this.mode = 'running';
      this.biteT = -1;
    } else if (lure.home) {
      // Into the kennel; out again shortly as a fresh dog.
      if (!lure.inside) {
        lure.inside = true;
        this.mode = 'attacking';
        this.scene.tweens.add({ targets: this, alpha: 0, scale: this.scaleX * 0.6, duration: 220 });
        ctx.fx.sparkle(this.x, this.y - 30, 0xffe066, 10);
        ctx.fx.floatText(this.x, this.y - 90, 'BINNEN!', '#ffe066', 26, true);
      }
      lure.munchMs -= dtMs;
      if (lure.munchMs <= 0) {
        this.dropCarried();
        this.hp = this.maxHp;
        this.trailShown = 1;
        this.scene.tweens.killTweensOf(this);
        const size = this.breed.scale;
        this.setAlpha(0).setScale(size * 0.6);
        this.scene.tweens.add({ targets: this, alpha: 1, scale: size, duration: 260, ease: 'Back.easeOut' });
        ctx.fx.dust(this.x, this.y, 8);
        this.endLure(ctx);
      }
    } else if (lure.barkAtX !== null) {
      // At the fence: hop up and down and bark at whoever is out there.
      this.mode = 'cheering';
      this.biteT = -1;
      this.phase += dt * 10;
      this.facing = lure.barkAtX < this.x ? -1 : 1;
      lure.munchMs -= dtMs;
      if (Math.random() < dt * 0.9) {
        sfx.bark(this.x, this.breed.tier);
        if (Math.random() < 0.5) ctx.fx.floatText(this.x, this.y - 80 * this.scaleY, 'WAF!', '#ffffff', 18);
      }
      if (lure.munchMs <= 0) this.endLure(ctx);
    } else {
      // Arrived: munch away.
      this.mode = 'attacking';
      lure.munchMs -= dtMs;
      if (this.biteT < 0) this.biteT = 0;
      this.biteT += dtMs / 380;
      if (this.biteT >= 1) this.biteT = 0;
      if (Math.random() < dt * 2.5) ctx.fx.hearts1(this.x, this.y - 70 * this.scaleY);
      if (lure.carried) lure.carried.rotation = Math.sin(this.scene.time.now / 50) * 0.5;
      if (lure.munchMs <= 0) this.endLure(ctx);
    }
    return true;
  }

  private endLure(ctx: BattleContext): void {
    if (this.lure?.carried) ctx.fx.sparkle(this.x + 20, this.y - 30, 0xffffff, 6);
    this.dropCarried();
    this.lure = null;
    this.facing = 1;
    this.biteT = -1;
    this.mode = 'running';
  }

  /** Blasted by the hose: a little damage and a slide backwards along the ground. */
  soak(amount: number, pushSpeed: number, ctx: BattleContext): void {
    if (!this.alive || this.isHidden) return;
    this.endIdle();
    pushSpeed *= this.personality.knockback;
    if (amount > 0) {
      this.hp -= amount;
      if (this.flashMs <= 0) this.flashMs = 40;
    }
    if (pushSpeed > 0 && Math.random() < 0.02) sfx.whimper(this.x);
    // Leaning into the jet, legs scrabbling.
    if (pushSpeed > 0) this.recoil.value = Math.min(this.recoil.value, -0.6);
    this.hop.vx = Math.min(this.hop.vx, -pushSpeed);
    this.biteT = -1;
    if (this.mode === 'attacking') this.mode = 'running';
    if (this.hp <= 0) this.die(ctx);
  }

  update(dtMs: number, ctx: BattleContext): void {
    const dt = dtMs / 1000;
    const frenzy = ctx.frenzyActive && this.alive;
    const mods = ctx.state.stats.mods;
    const speedMul = mods.speed * (frenzy ? ctx.state.stats.frenzy.speed : 1);

    // Keep max HP in step with Thick Fur upgrades bought while this dog is out.
    if (mods.hp !== this.lastHpMod) {
      const ratio = mods.hp / this.lastHpMod;
      this.maxHp *= ratio;
      this.hp *= ratio;
      this.lastHpMod = mods.hp;
    }

    this.idleOk = false;
    this.idleMoving = false;
    if (this.tagWanted > 0 && this.alive) {
      this.showTag(ctx, this.tagWanted);
      this.tagWanted = 0;
    }
    this.updateTag(dtMs);
    if (this.trembleMs > 0) this.trembleMs -= dtMs;
    if (this.frightCry) {
      this.frightCry = false;
      if (this.alive) ctx.fx.emote(this.x + 20, this.y - 80 * this.scaleY, Math.random() < 0.5 ? '!!' : 'jiepie!', '#bfe6ff');
    }

    this.updateHop(dt);
    if (this.dustOnLanding) {
      this.dustOnLanding = false;
      ctx.fx.dust(this.x, this.y, 4);
    }

    if (this.mode === 'dying') {
      // The death tweens own the rig now.
      this.setDepth(this.y);
      return;
    }

    if (this.stunMs > 0 && this.alive) {
      this.endIdle();
      this.stunMs -= dtMs;
      this.updateDizzy();
      this.animate(dt, false);
      this.updateHealthBar(dt);
      this.setDepth(this.y);
      return;
    }

    if (this.alive && this.lure) this.endIdle();
    if (this.alive && this.updateLure(dtMs, ctx)) {
      this.animate(dt, frenzy);
      this.updateHealthBar(dt);
      this.setDepth(this.y);
      return;
    }

    const cat = ctx.cat;
    if (this.alive && this.mode !== 'spawning' && cat?.catchable) {
      this.endIdle();
      this.sniffMs = 0;
      this.updateChase(dtMs, ctx, cat, frenzy);
      this.animate(dt, frenzy);
      this.updateHealthBar(dt);
      this.setDepth(this.y);
      return;
    }
    if (this.chasing) {
      this.chasing = false;
      this.facing = 1;
      this.biteT = -1;
      this.mode = 'running';
    }

    const pers = this.personality;
    let idled = false;
    switch (this.mode) {
      case 'spawning':
        break;
      case 'running': {
        if (ctx.intermission) {
          this.startCheering();
          break;
        }
        // A snuffelaar can't pass a good smell, even on the way to a fight.
        if (this.sniffMs > 0) {
          this.sniffMs -= dtMs;
          this.y += (this.laneY - this.y) * Math.min(1, dt * 2.2);
          break;
        }
        if (pers.sniffOnTheWay > 0 && !frenzy && this.x < this.stopX - 220 && this.hop.y === 0 && this.hop.vx === 0 && Math.random() < dt * pers.sniffOnTheWay) {
          this.sniffMs = 450 + Math.random() * 350;
          ctx.fx.emote(this.x + 30, this.y - 70 * this.scaleY, 'snuf');
          break;
        }
        const speed = this.breed.speed * speedMul * pers.speed;
        this.x += speed * dt;
        this.y += (this.laneY - this.y) * Math.min(1, dt * 2.2);
        this.phase += dt * (speed / 9);
        if (this.x >= this.stopX && this.hop.y === 0 && this.hop.vx === 0) {
          this.x = Math.min(this.x, this.stopX + 6);
          this.mode = 'attacking';
          // A bulldozer doesn't stop at the line, it plows into it.
          if (pers.id === 'bulldozer') {
            this.squash.kick(-4);
            ctx.fx.dust(this.x + 20, this.y, 3);
          }
        }
        this.trailTimer -= dtMs;
        if (this.trailTimer <= 0 && (this.breed.trail !== 'none' || pers.id === 'bulldozer')) {
          this.trailTimer = this.breed.trail === 'embers' ? 40 : pers.id === 'bulldozer' ? 110 : 160;
          if (this.breed.trail === 'embers') ctx.fx.embers(this.x - this.bodyW * 0.4 * this.scaleX, this.y - 20, 1);
          else ctx.fx.dust(this.x - 10, this.y, 1);
        }
        break;
      }
      case 'attacking': {
        if (ctx.intermission) {
          this.startCheering();
          break;
        }
        // Nobody in reach for a while (he went to his shed): find something else to do.
        const waiting = this.biteT < 0 && !frenzy && !ctx.neighbor?.inBiteReach;
        this.waitMs = waiting ? this.waitMs + dtMs : 0;
        if (this.waitMs > 1000) {
          this.updateIdle(dtMs, ctx, false);
          idled = true;
        } else this.updateAttack(dtMs, ctx, frenzy);
        break;
      }
      case 'cheering':
        if (!ctx.intermission) {
          this.endIdle();
          this.cheerMs = 0;
          this.facing = 1;
          this.mode = this.x >= this.stopX ? 'attacking' : 'running';
          break;
        }
        if (this.cheerMs > 0) {
          this.cheerMs -= dtMs;
          this.phase += dt * 10;
          if (Math.random() < dt * 0.6) ctx.fx.hearts1(this.x, this.y - 70 * this.scaleY);
        } else {
          this.updateIdle(dtMs, ctx, true);
          idled = true;
        }
        break;
    }
    if (!idled && this.idle) {
      this.endIdle();
      // Wandered off while waiting: back to the line.
      if (this.mode === 'attacking' && this.x < this.stopX - 4) this.mode = 'running';
    }

    this.animate(dt, frenzy);
    this.updateHealthBar(dt);
    this.setDepth(this.y);
  }

  private startCheering(): void {
    this.mode = 'cheering';
    this.biteT = -1;
    this.sniffMs = 0;
    this.cheerMs = 600 + Math.random() * 600 * (this.personality.id === 'speelvogel' ? 2 : 1);
    this.idleGapMs = Math.random() * 600;
  }

  /** Free to be asked to play right now. */
  get canPlay(): boolean {
    return this.idleOk && this.idle === null && this.alive;
  }

  /**
   * Nothing to bite: dog things. Scratching, sniffing around, a nap, a wet-dog shake, or a game of
   * tag with a pal. `roam` (between neighbors) allows wandering further and playing.
   */
  private updateIdle(dtMs: number, ctx: BattleContext, roam: boolean): void {
    const dt = dtMs / 1000;
    this.idleOk = true;
    if (!this.idle) {
      this.idleGapMs -= dtMs;
      if (this.idleGapMs <= 0) this.startIdle(ctx, roam);
      return;
    }
    const it = this.idle;
    it.ms -= dtMs;
    it.t += dtMs;
    it.emoteMs -= dtMs;
    const headX = this.x + 34 * this.facing;
    const headY = this.y - 74 * this.scaleY;
    switch (it.kind) {
      case 'sniff': {
        const dx = it.tx - this.x;
        const dy = it.ty - this.y;
        if (Math.abs(dx) > 4) {
          const step = Math.min(Math.abs(dx), 38 * dt);
          this.x += Math.sign(dx) * step;
          this.y += dy * Math.min(1, dt * 2);
          this.facing = dx < 0 ? -1 : 1;
          this.phase += dt * 5;
          this.idleMoving = true;
        } else if (Math.random() < dt * 0.8) this.pickSniffSpot(it, roam);
        if (it.emoteMs <= 0) {
          it.emoteMs = 900 + Math.random() * 900;
          ctx.fx.emote(headX, headY, Math.random() < 0.5 ? 'snuf' : 'snuf snuf');
        }
        break;
      }
      case 'scratch':
        if (it.emoteMs <= 0) {
          it.emoteMs = 99999;
          ctx.fx.emote(headX, headY, 'krab krab');
        }
        break;
      case 'nap':
        if (it.emoteMs <= 0) {
          it.emoteMs = 1100 + Math.random() * 500;
          if (it.t > 900) ctx.fx.emote(this.x + 10, headY + 10, Math.random() < 0.5 ? 'z' : 'zzz', '#cfe0ff');
        }
        break;
      case 'shake':
        if (it.emoteMs <= 0) {
          it.emoteMs = 99999;
          ctx.fx.dust(this.x, this.y - 20, 3);
          ctx.fx.emote(headX, headY, 'brrr');
        }
        break;
      case 'play': {
        const partner = it.partner;
        if (!partner || !partner.alive || partner.idle?.partner !== this) {
          this.endIdle();
          return;
        }
        if (it.t < PLAY_BOW_MS) {
          // Play bow, facing each other.
          this.facing = partner.x < this.x ? -1 : 1;
          break;
        }
        // Tag: chase each other round in circles.
        it.angle += dt * 3.4;
        const tx = it.cx + Math.cos(it.angle) * 58;
        const ty = it.cy + Math.sin(it.angle) * 16;
        const dx = tx - this.x;
        const dy = ty - this.y;
        const len = Math.hypot(dx, dy);
        const step = Math.min(len, 280 * dt);
        if (len > 0.5) {
          this.x += (dx / len) * step;
          this.y += (dy / len) * step;
        }
        this.facing = -Math.sin(it.angle) < 0 ? -1 : 1;
        this.phase += dt * 20;
        this.idleMoving = true;
        if (it.emoteMs <= 0) {
          it.emoteMs = 700 + Math.random() * 900;
          ctx.fx.hearts1(this.x, this.y - 70 * this.scaleY);
          if (Math.random() < 0.15) sfx.bark(this.x, this.breed.tier);
        }
        break;
      }
    }
    if (it.ms <= 0) this.endIdle();
  }

  private startIdle(ctx: BattleContext, roam: boolean): void {
    // Now and then, between neighbors, just another happy hop.
    if (roam && Math.random() < 0.15) {
      this.cheerMs = 600 + Math.random() * 600;
      this.idleGapMs = 400 + Math.random() * 600;
      return;
    }
    let partner: Dog | null = null;
    if (roam) {
      let best = 230;
      for (const d of ctx.dogs) {
        if (d === this || !d.canPlay) continue;
        const dist = Math.abs(d.x - this.x) + Math.abs(d.y - this.y) * 2;
        if (dist < best) {
          best = dist;
          partner = d;
        }
      }
    }
    const kind = rollIdle(this.personality, partner !== null);
    const [lo, hi] = IDLE_MS[kind];
    const total = lo + Math.random() * (hi - lo);
    const act: IdleAct = { kind, ms: total, total, t: 0, partner: null, cx: this.x, cy: this.y, angle: 0, tx: this.x, ty: this.y, emoteMs: 300 + Math.random() * 500 };
    this.idle = act;
    if (kind === 'sniff') this.pickSniffSpot(act, roam);
    if (kind === 'play' && partner) {
      const maxX = Math.min(this.stopX, partner.stopX) - 60;
      const cx = Phaser.Math.Clamp((this.x + partner.x) / 2, 240, maxX);
      const cy = Phaser.Math.Clamp((this.y + partner.y) / 2, LAWN.top + 30, LAWN.bottom - 18);
      act.partner = partner;
      act.cx = cx;
      act.cy = cy;
      act.angle = Math.atan2((this.y - cy) / 16, (this.x - cx) / 58);
      partner.idle = { ...act, partner: this, angle: act.angle + Math.PI, emoteMs: 500 + Math.random() * 500 };
      partner.showTag(ctx, 1600);
    }
    if (Math.random() < 0.45) this.showTag(ctx, 1600);
  }

  private pickSniffSpot(it: IdleAct, roam: boolean): void {
    const range = roam ? 90 : 40;
    // At the line, only amble backwards, so getting back is a short trot forward.
    const maxX = roam ? this.stopX : this.stopX - 4;
    it.tx = Phaser.Math.Clamp(this.x + Phaser.Math.Between(-range, roam ? range : 0), 220, maxX);
    it.ty = Phaser.Math.Clamp(this.y + Phaser.Math.Between(-18, 18), LAWN.top + 20, LAWN.bottom - 4);
  }

  private endIdle(): void {
    const it = this.idle;
    if (!it) return;
    this.idle = null;
    this.idleGapMs = 500 + Math.random() * 1700;
    if (it.partner?.idle?.partner === this) it.partner.endIdle();
    if (this.mode === 'attacking') this.facing = 1;
  }

  /** An angsthaas jumps out of its skin: trembling, and a little cry. */
  private fright(): void {
    if (this.trembleMs <= 0 && Math.random() < 0.5) this.frightCry = true;
    this.trembleMs = 1100;
  }

  private showTag(ctx: BattleContext, ms: number): void {
    if (this.tagMs <= 0) {
      let shown = 0;
      for (const d of ctx.dogs) if (d.tagMs > 0) shown++;
      if (shown >= MAX_TAGS) return;
    }
    if (!this.tag) {
      this.tag = this.scene.add
        .text(0, this.tagY, `${this.dogName} · ${this.personality.label}`, {
          fontFamily: BODY_FONT,
          fontStyle: 'bold',
          fontSize: '15px',
          color: '#fff7ea',
          stroke: '#1a0a14',
          strokeThickness: 4,
        })
        .setOrigin(0.5, 1)
        .setAlpha(0);
      this.add(this.tag);
    }
    this.tagMs = Math.max(this.tagMs, ms);
    this.tag.setVisible(true);
  }

  private updateTag(dtMs: number): void {
    if (this.tagMs <= 0 || !this.tag) return;
    this.tagMs -= dtMs;
    const tag = this.tag;
    tag.alpha = Math.min(1, tag.alpha + dtMs / 180, this.tagMs / 300);
    tag.setScale(1 / this.scaleX, 1 / this.scaleY);
    tag.y = this.tagY;
    if (this.tagMs <= 0) tag.setVisible(false).setAlpha(0);
  }

  private updateHop(dt: number): void {
    const airborne = this.hop.y !== 0 || this.hop.vy !== 0;
    if (!airborne && this.hop.vx === 0) return;
    this.x += this.hop.vx * dt;
    if (airborne) {
      this.hop.vy += 1400 * dt;
      this.hop.y += this.hop.vy * dt;
      this.hop.vx *= 1 - dt * 2;
      if (this.hop.y >= 0) {
        this.landSpeed = this.hop.vy;
        this.hop.y = 0;
        this.hop.vy = 0;
        this.hop.vx = 0;
      }
    } else {
      // Sliding along wet grass after a hose blast.
      this.hop.vx *= 1 - dt * 5;
      if (Math.abs(this.hop.vx) < 8) this.hop.vx = 0;
    }
  }

  private updateDizzy(): void {
    const stars = this.dizzyStars;
    if (!stars) return;
    const t = this.scene.time.now / 160;
    const headY = this.bodyY - 52;
    stars.forEach((s, i) => {
      const a = t + (i * Math.PI * 2) / stars.length;
      s.setPosition(this.bodyW * 0.3 + Math.cos(a) * 22, headY + Math.sin(a) * 7).setVisible(this.stunMs > 0);
    });
  }

  private rollBite(ctx: BattleContext, frenzy: boolean): { dmg: number; crit: boolean } {
    const stats = ctx.state.stats;
    const crit = Math.random() < stats.mods.critChance;
    let dmg = this.breed.damage * stats.mods.damage * (frenzy ? stats.frenzy.damage : 1);
    if (crit) dmg *= stats.mods.critMultiplier;
    dmg *= 0.85 + Math.random() * 0.3;
    return { dmg, crit };
  }

  /** Run at the cat and bite it, from this dog's own side of the scrum. */
  private updateChase(dtMs: number, ctx: BattleContext, cat: ShedCat, frenzy: boolean): void {
    const dt = dtMs / 1000;
    const stats = ctx.state.stats;
    if (!this.chasing) {
      this.chasing = true;
      if (Math.random() < 0.4) sfx.bark(this.x, this.breed.tier, true);
      this.biteT = -1;
      this.attackTimer = Math.random() * 300;
    }
    const tx = cat.x + Math.cos(this.catAngle) * 52;
    const ty = Phaser.Math.Clamp(cat.y + Math.sin(this.catAngle) * 18, LAWN.top + 10, LAWN.bottom);
    const dx = tx - this.x;
    const dy = ty - this.y;
    if (Math.abs(dx) > 16 || Math.abs(dy) > 12) {
      const speed = this.breed.speed * 1.3 * stats.mods.speed;
      const len = Math.hypot(dx, dy);
      this.x += (dx / len) * Math.min(len, speed * dt);
      this.y += (dy / len) * Math.min(len, speed * dt);
      this.phase += dt * (speed / 9);
      this.facing = dx < 0 ? -1 : 1;
      this.mode = 'running';
      this.biteT = -1;
      return;
    }
    this.mode = 'attacking';
    this.facing = cat.x < this.x ? -1 : 1;
    if (this.biteT >= 0) {
      this.biteT += dtMs / (frenzy ? BITE_MS * 0.6 : BITE_MS);
      if (!this.bitLanded && this.biteT >= 0.5) {
        this.bitLanded = true;
        const { dmg, crit } = this.rollBite(ctx, frenzy);
        cat.takeDamage(dmg, crit, ctx, (this.x + cat.x) / 2, cat.y - 30 + Phaser.Math.Between(-10, 10));
      }
      if (this.biteT >= 1) this.biteT = -1;
      return;
    }
    this.attackTimer -= dtMs * stats.mods.attackSpeed * (frenzy ? stats.frenzy.attackSpeed : 1);
    if (this.attackTimer <= 0) {
      this.attackTimer += this.breed.attackIntervalMs;
      this.biteT = 0;
      this.bitLanded = false;
    }
  }

  private updateAttack(dtMs: number, ctx: BattleContext, frenzy: boolean): void {
    const stats = ctx.state.stats;
    if (this.biteT >= 0) {
      this.biteT += dtMs / (frenzy ? BITE_MS * 0.6 : BITE_MS);
      if (!this.bitLanded && this.biteT >= 0.5) {
        this.bitLanded = true;
        const { dmg, crit } = this.rollBite(ctx, frenzy);
        if (ctx.neighbor?.targetable) sfx.bite(this.mouthX, crit, this.breed.tier);
        ctx.damageNeighbor(dmg, crit, this.mouthX + 10, this.mouthY + Phaser.Math.Between(-12, 12));
      }
      if (this.biteT >= 1) this.biteT = -1;
      return;
    }
    this.attackTimer -= dtMs * stats.mods.attackSpeed * (frenzy ? stats.frenzy.attackSpeed : 1);
    if (!ctx.neighbor?.inBiteReach) {
      // Out of reach: wait, without saving up bites for a burst when he is back.
      this.attackTimer = Math.max(this.attackTimer, 0);
      return;
    }
    if (this.attackTimer <= 0) {
      this.attackTimer += this.breed.attackIntervalMs;
      this.biteT = 0;
      this.bitLanded = false;
      if (Math.random() < 0.06) sfx.bark(this.x, this.breed.tier);
      else if (Math.random() < 0.03) sfx.growl(this.x, this.breed.tier, 0.5);
    }
  }

  private animate(dt: number, frenzy: boolean): void {
    if (this.stunMs <= 0 && this.dizzyStars?.[0].visible) for (const s of this.dizzyStars) s.setVisible(false);
    const stunned = this.stunMs > 0;
    const kind = stunned ? null : (this.idle?.kind ?? null);
    const running = ((this.mode === 'running' && this.sniffMs <= 0) || this.idleMoving) && !stunned;
    // Hopping after a win, or at the fence barking at someone on the street.
    const cheering = this.mode === 'cheering' && !stunned && !this.idle && (this.cheerMs > 0 || this.lure !== null);
    const fighting = this.mode === 'attacking' && !stunned && !this.idle;
    const pers = this.personality;
    const now = this.scene.time.now / 1000;
    const airborne = this.hop.y < 0 || this.hop.vy !== 0;

    // Ease between poses rather than snapping.
    this.wRun = approach(this.wRun, running ? 1 : 0, 9, dt);
    this.wCheer = approach(this.wCheer, cheering ? 1 : 0, 8, dt);
    this.wStun = approach(this.wStun, stunned ? 1 : 0, 10, dt);
    this.wFight = approach(this.wFight, fighting ? 1 : 0, 8, dt);
    this.wSit = approach(this.wSit, kind === 'scratch' ? 1 : 0, 7, dt);
    this.wSniff = approach(this.wSniff, kind === 'sniff' || (this.sniffMs > 0 && !stunned) ? 1 : 0, 7, dt);
    this.wNap = approach(this.wNap, kind === 'nap' ? 1 : 0, 3.5, dt);
    this.wBow = approach(this.wBow, kind === 'play' && (this.idle?.t ?? 0) < PLAY_BOW_MS ? 1 : 0, 10, dt);
    // A sniffing amble is a slow walk, not a gallop.
    const wRun = this.wRun * (1 - 0.6 * this.wSniff);

    // ---- gallop: front and back pairs out of step, skewed so the push is quicker than the reach ----
    const p = this.phase;
    const gait = (x: number) => Math.sin(x + 0.45 * Math.sin(x));
    const stride = 0.78 * wRun;
    const paw = this.wFight * 0.12 * Math.max(0, Math.sin(now * 7 + this.catAngle));
    let legNF = gait(p) * stride - paw;
    let legFF = gait(p - 0.55) * stride * 0.9;
    let legNB = gait(p + Math.PI) * stride;
    let legFB = gait(p + Math.PI - 0.5) * stride * 0.9;

    // Body: one bound per stride, rocking front to back, stretching out in the reach.
    let rigX = 0;
    let rigY = -(1 - Math.cos(p)) * 4.5 * wRun;
    let tilt = Math.sin(p - 0.7) * 0.085 * wRun;
    let sx = 1 + Math.sin(p + 0.9) * 0.065 * wRun;
    let sy = 1 - Math.sin(p + 0.9) * 0.05 * wRun;
    let headRot = -tilt * 0.75 + Math.sin(p - 1.3) * 0.05 * wRun;

    // Standing: breathing, weight shifts, and a forward lean while fighting.
    const still = 1 - wRun;
    const breath = Math.sin(now * (fighting ? 5.2 : 3.2) + this.phase);
    sy += breath * 0.028 * still;
    sx -= breath * 0.012 * still;
    tilt += (0.05 * this.wFight + Math.sin(now * 1.7 + this.catAngle) * 0.015) * still;
    headRot += (Math.sin(now * 2.6 + this.phase) * 0.06 - 0.04 * this.wFight) * still;

    // ---- bite: pull back, snap forward stretched, chomp, recover ----
    let mouthOpen = false;
    const b = this.biteT;
    if (b >= 0) {
      const lunge = Phaser.Math.Easing;
      let bx: number, bt: number, bh: number, bs: number;
      if (b < 0.3) {
        const k = lunge.Quadratic.Out(b / 0.3);
        bx = -9 * k;
        bt = 0.06 * k;
        bh = -0.1 * k;
        bs = -0.07 * k;
      } else if (b < 0.5) {
        const k = lunge.Quadratic.In((b - 0.3) / 0.2);
        bx = -9 + 37 * k;
        bt = 0.06 - 0.2 * k;
        bh = -0.1 - 0.24 * k;
        bs = -0.07 + 0.19 * k;
      } else {
        const k = lunge.Cubic.Out((b - 0.5) / 0.5);
        bx = 28 * (1 - k);
        bt = -0.14 * (1 - k);
        bh = -0.34 * (1 - k);
        bs = 0.12 * (1 - k);
      }
      rigX += bx;
      tilt += bt;
      headRot += bh;
      sx += bs;
      sy -= bs * 0.6;
      mouthOpen = b > 0.2 && b < 0.5;
      // Chomp: a little squash the moment the jaws close.
      if (this.lastBiteT < 0.5 && b >= 0.5) this.squash.kick(-3.2);
    }
    this.lastBiteT = b;

    // ---- cheering: proper hops with a squash on every landing ----
    if (this.wCheer > 0.001) {
      const c = (this.phase / Math.PI) % 1;
      const w = this.wCheer;
      let hy = 0;
      let hs = 0;
      if (c < 0.22) hs = -Math.sin((c / 0.22) * Math.PI) * 0.16; // crouch on the ground
      else {
        const k = (c - 0.22) / 0.78;
        hy = -4 * k * (1 - k) * (pers.id === 'speelvogel' ? 40 : 30); // a real arc
        hs = Math.abs(1 - 2 * k) * 0.1; // stretched while fast, round at the top
      }
      rigY += hy * w;
      sy += hs * w;
      sx -= hs * 0.6 * w;
      headRot += -0.3 * w;
      tilt += Math.sin(this.phase * 0.5) * 0.06 * w;
      mouthOpen = mouthOpen || (cheering && c > 0.3 && c < 0.8);
      legNF -= 0.5 * w * Math.min(1, hy / -10);
      legFF -= 0.4 * w * Math.min(1, hy / -10);
      legNB += 0.4 * w * Math.min(1, hy / -10);
      legFB += 0.3 * w * Math.min(1, hy / -10);
    }

    // ---- stunned: woozy sway, head lolling, legs wobbly ----
    if (this.wStun > 0.001) {
      const w = this.wStun;
      tilt += Math.sin(now * 5) * 0.1 * w;
      headRot += (Math.sin(now * 5 + 1) * 0.22 + 0.12) * w;
      sy -= 0.04 * w;
      sx += 0.03 * w;
      legNF += Math.sin(now * 5) * 0.15 * w;
      legNB -= Math.sin(now * 5) * 0.15 * w;
    }

    // ---- character while running: a bulldozer charges head down, an angsthaas runs with its head up ----
    if (wRun > 0.001) {
      if (pers.id === 'bulldozer') {
        tilt += 0.06 * wRun;
        headRot += 0.14 * wRun;
      } else if (pers.id === 'angsthaas') headRot -= 0.1 * wRun;
    }

    // ---- idle antics ----
    if (this.wSit > 0.001) {
      // Sit down, a back leg up to the ear, scratching away.
      const w = this.wSit;
      const scr = Math.sin(now * 38);
      tilt -= 0.42 * w;
      rigY += 5 * w;
      headRot += (0.5 + scr * 0.05) * w;
      legNF += 0.42 * w;
      legFF += 0.42 * w;
      legFB -= 0.9 * w;
      legNB = legNB * (1 - w) + (-2.3 + scr * 0.3) * w;
      rigX += scr * 0.7 * w;
    }
    if (this.wSniff > 0.001) {
      // Nose to the grass, twitching.
      const w = this.wSniff;
      tilt += 0.14 * w;
      headRot += (0.75 + Math.sin(now * 24) * 0.06) * w;
    }
    if (this.wNap > 0.001) {
      // Flop down for a nap: a big yawn first, then slow breathing.
      const w = this.wNap;
      const t = this.idle?.t ?? 9999;
      const yawn = this.idle?.kind === 'nap' ? hump(t / 900) : 0;
      rigY += 20 * w;
      tilt -= 0.03 * w;
      headRot += (0.16 - yawn * 0.55 + Math.sin(now * 1.6) * 0.03) * w;
      sy += Math.sin(now * 1.6) * 0.025 * w;
      legNF = legNF * (1 - w) - 1.35 * w;
      legFF = legFF * (1 - w) - 1.2 * w;
      legNB = legNB * (1 - w) - 1.3 * w;
      legFB = legFB * (1 - w) - 1.2 * w;
      mouthOpen = mouthOpen || yawn > 0.35;
    }
    if (this.wBow > 0.001) {
      // Play bow: chest down, bum up, tail going.
      const w = this.wBow;
      tilt += (0.26 + Math.sin(now * 9) * 0.03) * w;
      headRot -= 0.42 * w;
      legNF -= 0.85 * w;
      legFF -= 0.75 * w;
      legNB += 0.26 * w;
      legFB += 0.26 * w;
      mouthOpen = mouthOpen || Math.sin(now * 6) > 0;
    }
    if (kind === 'play' && this.wBow < 0.5) mouthOpen = mouthOpen || Math.sin(now * 5 + this.phase) > 0.2;
    if (kind === 'shake' && this.idle) {
      // Wet-dog shake: a fast twist from head to tail.
      const k = hump(this.idle.t / this.idle.total);
      const sh = Math.sin(now * 46);
      tilt += sh * 0.08 * k;
      headRot -= sh * 0.3 * k;
      sx += Math.abs(sh) * 0.06 * k;
      rigX += sh * 2 * k;
    }
    if (this.trembleMs > 0) {
      // Shaking like a leaf.
      const k = Math.min(1, this.trembleMs / 400);
      rigX += Math.sin(now * 70) * 1.3 * k;
      sy -= 0.04 * k;
      headRot += 0.08 * k;
    }

    // ---- knocked into the air: nose up on the way up, nose down coming in, backflip for big hits ----
    if (airborne) {
      this.air.t += dt;
      const k = this.air.total > 0 ? Phaser.Math.Clamp(this.air.t / this.air.total, 0, 1) : 1;
      tilt += Phaser.Math.Clamp(this.hop.vy * 0.0005, -0.4, 0.4) + this.air.flip * Phaser.Math.Easing.Sine.InOut(k);
      // Legs splay in the air.
      legNF -= 0.45;
      legFF -= 0.35;
      legNB += 0.45;
      legFB += 0.35;
    } else if (this.landSpeed !== 0) {
      // Touchdown: squash and a puff of dust.
      this.squash.kick(-Math.min(7, 1.5 + this.landSpeed / 140));
      if (this.landSpeed > 250) this.dustOnLanding = true;
      this.landSpeed = 0;
      this.air.flip = 0;
    }

    // Springs: squash and stretch, and the recoil from hits.
    const sq = this.squash.step(dt);
    sy += sq * 0.1;
    sx -= sq * 0.06;
    const rc = this.recoil.step(dt);
    headRot += rc * 0.05;
    tilt += rc * 0.012;
    rigX += rc * 0.6;

    if (frenzy) {
      rigX += wobble(now * 38, this.phase) * 2;
      rigY += wobble(now * 41, this.phase + 3) * 2;
    }

    // Turn around through a quick squeeze instead of flipping on one frame.
    this.facingShown = moveToward(this.facingShown, this.facing, 9, dt);
    const face = this.facingShown >= 0 ? 1 : -1;
    const faceMag = Math.max(0.12, Math.abs(this.facingShown));

    const y = rigY + this.hop.y / this.scaleY;
    this.rig.setPosition(rigX * face, y);
    this.rig.rotation = tilt * face;
    this.rig.setScale(face * faceMag * Math.max(0.6, sx), Math.max(0.6, sy));
    this.head.rotation = headRot;
    this.legs[0].rotation = legNF;
    this.legs[1].rotation = legFB;
    this.legs[2].rotation = legFF;
    this.legs[3].rotation = legNB;
    const headKey = dogKey(this.breed.tier, mouthOpen ? 'headBite' : 'head');
    if (this.head.texture.key !== headKey) this.head.setTexture(headKey);

    // Tail: a wag on top of a lagging follow-through of the body's bounce; up and streaming while running.
    const vy = dt > 0 ? (y - this.lastRigY) / dt : 0;
    this.lastRigY = y;
    this.tailLag = approach(this.tailLag, Phaser.Math.Clamp(vy * 0.0022, -0.5, 0.5), 10, dt);
    const happy = Math.max(this.wCheer, this.wBow, kind === 'play' ? 1 : 0);
    const wagSpeed = (10 + 8 * wRun + 16 * happy) * (1 - 0.7 * this.wNap);
    const scared = this.trembleMs > 0 ? 1 : 0;
    const wagSize = (this.breed.tier < 2 ? 0.5 : 0.25) * pers.wag * (1 - 0.5 * wRun) * (1 - 0.7 * this.wStun) * (1 - 0.6 * this.wNap) * (1 - 0.8 * scared);
    this.tail.rotation =
      Math.sin(now * wagSpeed + this.phase) * wagSize - 0.1 + 0.3 * wRun - 0.35 * this.wStun + this.tailLag + 0.25 * this.wSniff - 0.5 * scared - 0.2 * this.wNap;

    // Shadow shrinks while airborne.
    const lift = Math.min(1, -this.hop.y / 120);
    this.shadow.setScale((1 - lift * 0.5) * (1 + (sx - 1) * 0.6), 1 - lift * 0.5);

    // Hit flash, frenzy glow.
    if (this.flashMs > 0) {
      this.flashMs -= dt * 1000;
      for (const p of this.parts) p.setTintMode(Phaser.TintModes.FILL).setTint(0xffffff);
      if (this.flashMs <= 0) this.restoreTint();
    }
    const auraTarget = frenzy ? 0.55 + Math.sin(now * 14 + this.phase) * 0.2 : 0;
    this.aura.alpha += (auraTarget - this.aura.alpha) * Math.min(1, dt * 8);
  }

  private restoreTint(): void {
    for (const p of this.parts) p.setTintMode(Phaser.TintModes.MULTIPLY).clearTint();
    this.legs[1].setTint(0x9a8f8f);
    this.legs[2].setTint(0x9a8f8f);
  }

  private updateHealthBar(dt: number): void {
    const ratio = Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1);
    this.hpFill.width = (HP_BAR_W - 2) * ratio;
    this.hpFill.fillColor = ratio > 0.6 ? 0x3ddc84 : ratio > 0.3 ? 0xffd23f : 0xff4d4d;
    // The white trail drains after the real bar for a satisfying "chunk" read.
    this.trailShown += (ratio - this.trailShown) * Math.min(1, dt * 5);
    this.hpTrail.width = (HP_BAR_W - 2) * Math.max(ratio, this.trailShown);
    // Keep the bar the same size whatever the breed scale.
    const inv = 1 / this.scaleX;
    for (const r of [this.hpBack, this.hpFill, this.hpTrail]) r.setScale(inv, 1 / this.scaleY);
    this.hpBack.x = (-HP_BAR_W / 2) * inv;
    this.hpFill.x = this.hpTrail.x = (-HP_BAR_W / 2 + 1) * inv;
  }

  private die(ctx: BattleContext): void {
    this.mode = 'dying';
    sfx.dogDown(this.x, this.breed.tier);
    this.dropCarried();
    this.lure = null;
    this.chasing = false;
    this.biteT = -1;
    this.restoreTint();
    const furTint = Phaser.Display.Color.HexStringToColor(this.breed.look.fur).color;
    ctx.fx.furPoof(this.x, this.y - 30 * this.scaleY, furTint);
    this.hpBack.setVisible(false);
    this.hpFill.setVisible(false);
    this.hpTrail.setVisible(false);
    this.endIdle();
    this.tagMs = 0;
    this.tag?.setVisible(false);
    this.dizzyStars?.forEach((st) => st.setVisible(false));
    this.head.setTexture(dogKey(this.breed.tier, 'headBite'));
    // A yelp-hop up, keel over onto its back, a bounce, legs twitching in the air, then fade out.
    const r = this.rig;
    const face = this.facingShown >= 0 ? 1 : -1;
    const startY = r.y;
    r.setScale(face, 1);
    const tw = this.scene.tweens;
    tw.add({ targets: r, y: startY - 34, duration: 170, ease: 'Quad.easeOut' });
    tw.add({ targets: r, rotation: -0.8 * face, duration: 170, ease: 'Quad.easeOut' });
    tw.add({ targets: r, y: -6, delay: 170, duration: 240, ease: 'Bounce.easeOut' });
    tw.add({ targets: r, rotation: -1.72 * face, delay: 170, duration: 260, ease: 'Back.easeOut' });
    tw.add({ targets: r, scaleY: 0.82, delay: 330, duration: 90, yoyo: true, ease: 'Quad.easeOut' });
    tw.add({
      targets: this.legs,
      rotation: { getEnd: (_t: unknown, _k: string, _v: number, i: number) => (i % 2 ? 0.55 : -0.55) },
      delay: 200,
      duration: 110,
      yoyo: true,
      repeat: 2,
      ease: 'Sine.easeInOut',
    });
    tw.add({ targets: this.tail, rotation: -0.5, duration: 300, ease: 'Quad.easeOut' });
    this.scene.time.delayedCall(330, () => {
      if (this.scene) ctx.fx.dust(this.x, this.y, 5);
    });
    tw.add({
      targets: this,
      alpha: 0,
      delay: 620,
      duration: 380,
      onComplete: () => this.destroy(),
    });
  }
}
