import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { sfx } from '../audio/Sfx';
import { bodySize, DOG_PARTS, dogKey } from '../art/dogArt';
import { FX } from '../art/fxArt';
import type { DogBreed } from '../config/breeds';
import { LAWN, MELEE_LINE_X } from '../config/layout';
import type { BattleContext } from '../systems/BattleContext';
import type { ShedCat } from './ShedCat';

type DogState = 'spawning' | 'running' | 'attacking' | 'cheering' | 'dying';

const BITE_MS = 240;
const HP_BAR_W = 46;

/**
 * A dog is a rig of part images inside a container. All motion (run cycle, bites, wagging,
 * knockback hops, death tumble) is procedural, driven from update() rather than baked frames.
 */
export class Dog extends Phaser.GameObjects.Container {
  readonly breed: DogBreed;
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
  private lure: { x: number; y: number; munchMs: number; carried: Phaser.GameObjects.Image | null; home: boolean; inside: boolean } | null = null;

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

  constructor(scene: Phaser.Scene, x: number, y: number, breed: DogBreed, hpMod: number) {
    super(scene, x, y);
    this.breed = breed;
    this.maxHp = breed.hp * hpMod;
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
    this.hpBack = scene.add.rectangle(-HP_BAR_W / 2, barY, HP_BAR_W, 7, 0x1a0a10, 0.85).setOrigin(0, 0.5).setStrokeStyle(1.5, 0x000000, 0.9);
    this.hpTrail = scene.add.rectangle(-HP_BAR_W / 2 + 1, barY, HP_BAR_W - 2, 4, 0xffffff, 0.9).setOrigin(0, 0.5);
    this.hpFill = scene.add.rectangle(-HP_BAR_W / 2 + 1, barY, HP_BAR_W - 2, 4, 0x3ddc84).setOrigin(0, 0.5);
    this.add([this.shadow, this.rig, this.hpBack, this.hpTrail, this.hpFill]);

    // Pop out of the kennel door.
    this.setScale(0.1 * breed.scale);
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
    this.hp -= amount;
    this.flashMs = 90;
    if (knockback > 0) {
      if (this.hp > 0) sfx.yelp(this.x, this.breed.tier);
      this.hop.vy = (-320 - Math.random() * 120) * lift;
      this.hop.vx = -knockback;
      // Knocked out of a bite: drop it, so the dog doesn't slide back frozen mid-lunge and land it later.
      this.biteT = -1;
      if (this.mode === 'attacking') this.mode = 'running';
    }
    if (this.hp <= 0) this.die(ctx);
  }

  /** Dazed by the neighbor's roar: no running or biting for a moment. */
  stun(ms: number): void {
    if (!this.alive || this.isHidden) return;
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
    this.lure = { x, y, munchMs, carried, home: false, inside: false };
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
      this.rig.scaleX = dx < 0 ? -1 : 1;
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
    this.rig.scaleX = 1;
    this.biteT = -1;
    this.mode = 'running';
  }

  /** Blasted by the hose: a little damage and a slide backwards along the ground. */
  soak(amount: number, pushSpeed: number, ctx: BattleContext): void {
    if (!this.alive || this.isHidden) return;
    if (amount > 0) {
      this.hp -= amount;
      if (this.flashMs <= 0) this.flashMs = 40;
    }
    if (pushSpeed > 0 && Math.random() < 0.02) sfx.whimper(this.x);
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

    this.updateHop(dt);

    if (this.stunMs > 0 && this.alive) {
      this.stunMs -= dtMs;
      this.updateDizzy();
      this.animate(dt, false);
      this.updateHealthBar(dt);
      this.setDepth(this.y);
      return;
    }

    if (this.alive && this.updateLure(dtMs, ctx)) {
      this.animate(dt, frenzy);
      this.updateHealthBar(dt);
      this.setDepth(this.y);
      return;
    }

    const cat = ctx.cat;
    if (this.alive && this.mode !== 'spawning' && cat?.catchable) {
      this.updateChase(dtMs, ctx, cat, frenzy);
      this.animate(dt, frenzy);
      this.updateHealthBar(dt);
      this.setDepth(this.y);
      return;
    }
    if (this.chasing) {
      this.chasing = false;
      this.rig.scaleX = 1;
      this.biteT = -1;
      this.mode = 'running';
    }

    switch (this.mode) {
      case 'spawning':
        break;
      case 'running': {
        if (ctx.intermission) {
          this.mode = 'cheering';
          this.biteT = -1;
          break;
        }
        const speed = this.breed.speed * speedMul;
        this.x += speed * dt;
        this.y += (this.laneY - this.y) * Math.min(1, dt * 2.2);
        this.phase += dt * (speed / 9);
        if (this.x >= this.stopX && this.hop.y === 0 && this.hop.vx === 0) {
          this.x = Math.min(this.x, this.stopX + 6);
          this.mode = 'attacking';
        }
        this.trailTimer -= dtMs;
        if (this.trailTimer <= 0 && this.breed.trail !== 'none') {
          this.trailTimer = this.breed.trail === 'embers' ? 40 : 160;
          if (this.breed.trail === 'embers') ctx.fx.embers(this.x - this.bodyW * 0.4 * this.scaleX, this.y - 20, 1);
          else ctx.fx.dust(this.x - 10, this.y, 1);
        }
        break;
      }
      case 'attacking':
        if (ctx.intermission) {
          this.mode = 'cheering';
          this.biteT = -1;
          break;
        }
        this.updateAttack(dtMs, ctx, frenzy);
        break;
      case 'cheering':
        this.phase += dt * 10;
        if (!ctx.intermission) this.mode = this.x >= this.stopX ? 'attacking' : 'running';
        else if (Math.random() < dt * 0.6) ctx.fx.hearts1(this.x, this.y - 70 * this.scaleY);
        break;
      case 'dying':
        break;
    }

    this.animate(dt, frenzy);
    this.updateHealthBar(dt);
    this.setDepth(this.y);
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
      this.rig.scaleX = dx < 0 ? -1 : 1;
      this.mode = 'running';
      this.biteT = -1;
      return;
    }
    this.mode = 'attacking';
    this.rig.scaleX = cat.x < this.x ? -1 : 1;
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
    const running = this.mode === 'running';
    const cheering = this.mode === 'cheering';
    const now = this.scene.time.now / 1000;

    // Legs: a gallop when running, a gentle shuffle otherwise.
    const swing = stunned ? 0 : running ? 0.75 : this.mode === 'attacking' ? 0.12 : 0;
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    this.legs[0].rotation = s * swing; // near front
    this.legs[1].rotation = -s * swing * 0.9; // far back
    this.legs[2].rotation = c * swing * 0.9; // far front
    this.legs[3].rotation = -c * swing; // near back

    // Body bob, bite lunge, cheer jumps, hop offset.
    let rigX = 0;
    let rigY = running ? -Math.abs(s) * 5 : 0;
    let tilt = running ? Math.sin(this.phase * 2) * 0.04 : 0;
    let headRot = running ? Math.sin(this.phase * 2) * 0.06 : Math.sin(now * 3 + this.phase) * 0.05;
    let biting = false;
    if (this.biteT >= 0) {
      const k = Math.sin(Math.min(1, this.biteT) * Math.PI);
      rigX = k * 22;
      tilt = -k * 0.12;
      headRot = -k * 0.25;
      biting = this.biteT > 0.15 && this.biteT < 0.85;
    }
    if (cheering) {
      rigY = -Math.abs(Math.sin(this.phase)) * 26;
      headRot = -0.3;
      biting = Math.sin(this.phase * 2) > 0;
    }
    if (stunned) {
      // Woozy sway, head lolling.
      rigY = 0;
      tilt = Math.sin(now * 5) * 0.1;
      headRot = Math.sin(now * 5 + 1) * 0.22 + 0.1;
      biting = false;
    }
    if (frenzy) {
      rigX += (Math.random() - 0.5) * 3;
      rigY += (Math.random() - 0.5) * 3;
    }
    this.rig.setPosition(rigX * Math.sign(this.rig.scaleX), rigY + this.hop.y / this.scaleY);
    this.rig.rotation = tilt;
    this.head.rotation = headRot;
    const headKey = dogKey(this.breed.tier, biting ? 'headBite' : 'head');
    if (this.head.texture.key !== headKey) this.head.setTexture(headKey);
    const wagSpeed = running ? 18 : cheering ? 26 : 10;
    this.tail.rotation = Math.sin(now * wagSpeed + this.phase) * (this.breed.tier < 2 ? 0.5 : 0.25) - 0.1;

    // Shadow shrinks while airborne.
    const air = Math.min(1, -this.hop.y / 120);
    this.shadow.setScale(1 - air * 0.5);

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
    this.scene.tweens.add({
      targets: this.rig,
      angle: -100,
      y: -10,
      duration: 380,
      ease: 'Quad.easeIn',
    });
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      delay: 300,
      duration: 420,
      onComplete: () => this.destroy(),
    });
  }
}
