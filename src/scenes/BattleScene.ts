import Phaser from 'phaser';
import { createDogTextures, dogKey } from '../art/dogArt';
import { artScale } from '../art/canvas';
import { sfx } from '../audio/Sfx';
import { FX } from '../art/fxArt';
import { projectileKey } from '../art/neighborArt';
import { SCENERY } from '../art/sceneryArt';
import { BREEDS } from '../config/breeds';
import { encounterOf } from '../config/encounters';
import { BOX_BONUS, MOVE_FROM_LEVEL } from '../config/moving';
import { GAME_HEIGHT, GAME_WIDTH, KENNEL_SLOTS, LAWN, NEIGHBOR_POS, PANEL_TOP } from '../config/layout';
import { UPGRADE_BY_ID, type UpgradeId } from '../config/upgrades';
import { formatNumber } from '../core/format';
import type { GameState } from '../core/GameState';
import { Dog } from '../entities/Dog';
import { Garden } from '../entities/Garden';
import { Kennel } from '../entities/Kennel';
import { Neighbor } from '../entities/Neighbor';
import { NeighborYard } from '../entities/NeighborYard';
import { Projectile } from '../entities/Projectile';
import { ShedCat } from '../entities/ShedCat';
import { StreetLife } from '../entities/StreetLife';
import { DEBUG, exposeForDev } from '../debug';
import { Atmosphere, HOUSE_POS } from '../fx/Atmosphere';
import { DEPTH, Effects } from '../fx/Effects';
import { installSmoothShake } from '../fx/motion';
import type { BattleContext } from '../systems/BattleContext';
import { EncounterSystem } from '../systems/EncounterSystem';
import { FrenzySystem } from '../systems/FrenzySystem';
import { WorldClock } from '../systems/WorldClock';

/** How long a thrown brick keeps lying on the lawn. */
const BRICK_LINGER_MS = 6000;

/** Bones earned per point of damage dealt, before Bone Hoarder. */
const BONES_PER_DAMAGE = 0.25;

/** How long a kennel lasts from new before it collapses, if it is never fixed up. Varies a little per slot. */
const KENNEL_LIFETIME_MS = 300_000;

/**
 * The battlefield: kennels on the left, the neighbor on the right, dogs in between.
 * Owns the simulation loop and implements BattleContext for the entities.
 */
export class BattleScene extends Phaser.Scene implements BattleContext {
  state!: GameState;
  fx!: Effects;
  dogs: Dog[] = [];
  neighbor: Neighbor | null = null;
  yard!: NeighborYard;
  cat: ShedCat | null = null;
  intermission = false;
  world!: WorldClock;
  garden!: Garden;
  private street!: StreetLife;

  private kennels: Kennel[] = [];
  private projectiles: Projectile[] = [];
  private frenzy!: FrenzySystem;
  private encounter!: EncounterSystem;
  private rageOverlay!: Phaser.GameObjects.Rectangle;
  private frenzyOverlay!: Phaser.GameObjects.Image;
  private rageEdges!: Phaser.GameObjects.Image;
  private neighborRaging = false;
  private windowGlow!: Phaser.GameObjects.Image;
  private clouds: Phaser.GameObjects.Image[] = [];
  private atmosphere!: Atmosphere;
  private lastDogCount = -1;
  private slowmo = { factor: 1, realMsLeft: 0 };

  constructor() {
    super('Battle');
  }

  get frenzyActive(): boolean {
    return this.frenzy.active;
  }

  create(): void {
    this.state = this.registry.get('state') as GameState;
    this.dogs = [];
    this.kennels = [];
    this.projectiles = [];
    this.cat = null;
    this.fx = new Effects(this);
    this.frenzy = new FrenzySystem(this.state);
    this.encounter = new EncounterSystem(this, this);
    this.world = new WorldClock(this.state.events);

    this.buildBackdrop();
    this.yard = new NeighborYard(this, this.fx);
    this.garden = new Garden(this, this.fx);
    this.fx.onGroundImpact = (x, y, r) => this.garden.impact(x, y, r);
    this.street = new StreetLife(this, this);
    this.ensureBreedTextures(this.state.levels.breed);
    this.syncKennels(false);
    this.spawnNeighbor();
    this.setupCamera();
    this.bindEvents();

    this.time.addEvent({ delay: 10_000, loop: true, callback: () => this.state.save() });
    if (this.state.justMoved) {
      this.time.delayedCall(2600, () => {
        const s = this.state;
        s.events.emit('banner', {
          title: 'NIEUW HUIS!',
          subtitle: `${s.boxes} verhuisdozen · +${Math.round(BOX_BONUS * 100 * s.boxes)}% bijtkracht, leven en botten`,
          color: 0x8cff7a,
        });
        sfx.boxDrop(GAME_WIDTH / 2);
        s.settleIn();
      });
    }
    exposeForDev('battle', this);
    exposeForDev('Dog', Dog);
    exposeForDev('BREEDS', BREEDS);
  }

  // ---------- BattleContext ----------

  damageNeighbor(amount: number, crit: boolean, x: number, y: number): void {
    const factor = this.encounter.dogDamageFactor;
    if (factor < 1) this.encounter.onDogBite(x, y);
    this.applyDamage(amount * factor, crit, x, y);
  }

  strikeNeighbor(amount: number, x: number, y: number): void {
    this.applyDamage(amount, true, x, y);
  }

  private applyDamage(amount: number, crit: boolean, x: number, y: number): void {
    const n = this.neighbor;
    if (!n || !n.targetable) return;
    const dealt = Math.min(amount, n.hp);
    const killed = n.takeDamage(amount);
    const bones = dealt * BONES_PER_DAMAGE * this.state.stats.boneMultiplier;
    this.state.addBones(bones);
    this.fx.biteImpact(x, y, crit, this.frenzyActive);
    this.fx.damageNumber(x, y - 20, amount, crit);
    this.fx.bonesFly(x, y, crit ? 3 : 1, crit);
    if (crit) this.cameras.main.shake(80, 0.003);
    this.state.events.emit('neighbor:damaged', { hp: n.hp, maxHp: n.stats.maxHp, amount, crit });
    if (killed) this.onNeighborDefeated(n);
  }

  kennelDoorNear(y: number): { x: number; y: number } {
    let best = this.kennels[0];
    for (const k of this.kennels) if (Math.abs(k.doorY - y) < Math.abs(best.doorY - y)) best = k;
    return { x: best.doorX, y: best.doorY };
  }

  releaseCat(x: number, y: number, hp: number): void {
    if (this.cat || this.intermission) return;
    this.cat = new ShedCat(this, x, y, hp);
  }

  throwAt(fromX: number, fromY: number, target: Dog): void {
    const n = this.neighbor;
    if (!n) return;
    // Bricks are aimed: no scatter, and only a small lead because they fly so fast.
    const brick = n.stats.projectile === 'brick';
    const lead = target.isEngaged ? 0 : brick ? 20 : 40;
    const scatter = brick ? 0 : Phaser.Math.Between(-10, 10);
    const to = new Phaser.Math.Vector2(target.x + lead + scatter, target.y - 16);
    sfx.throwThing(fromX, n.stats.projectile);
    this.projectiles.push(new Projectile(this, new Phaser.Math.Vector2(fromX, fromY), to, n.stats.projectile, n.stats.projectileDamage));
  }

  // ---------- loop ----------

  update(_time: number, deltaMs: number): void {
    const realDt = Math.min(deltaMs, 50);
    const freeze = this.updateSlowmo(realDt);
    const dt = realDt * this.slowmo.factor * DEBUG.speed * freeze;
    const stats = this.state.stats;

    this.frenzy.update(dt, this.intermission);

    // Kennels release litters on their cooldown, up to the dog cap.
    const alive = this.dogs.length;
    for (const k of [...this.kennels]) {
      if (k.tick(dt, stats.releaseCooldownMs, !this.intermission && alive < stats.maxDogs)) this.releaseLitter(k);
      if (!this.intermission && k.wearOut(dt, KENNEL_LIFETIME_MS * (0.85 + 0.08 * k.slot) * stats.extra.kennelLife)) this.collapseKennel(k);
    }
    this.kennels.forEach((k, i) => (this.state.kennelWear[i] = k.wear));

    // Dogs destroy themselves when their death animation ends; drop them before updating.
    this.cat?.update(dt, this);
    if (this.cat?.done) this.cat = null;
    this.dogs = this.dogs.filter((d) => d.active);
    for (const dog of this.dogs) dog.update(dt, this);

    this.yard.update(dt, this.world.wind);
    this.street.update(dt);
    this.neighbor?.update(dt, this);
    this.encounter.update(dt);
    this.garden.update(dt, this);
    this.updateProjectiles(dt);
    this.world.update(realDt);
    this.atmosphere.update(realDt);
    this.updateAmbience(realDt);

    const aliveCount = this.dogs.filter((d) => d.alive).length;
    if (aliveCount !== this.lastDogCount) {
      this.lastDogCount = aliveCount;
      this.state.events.emit('dogs:count', { alive: aliveCount, max: stats.maxDogs });
    }
  }

  /** Returns the hit-stop factor for this frame (1 when no hit-stop is running). */
  private updateSlowmo(realDt: number): number {
    if (this.slowmo.realMsLeft > 0) {
      this.slowmo.realMsLeft -= realDt;
      if (this.slowmo.realMsLeft <= 0) this.slowmo.factor = 1;
    }
    const freeze = this.fx.hitStopFactor(realDt);
    const f = this.slowmo.factor * DEBUG.speed * freeze;
    this.tweens.timeScale = f;
    this.time.timeScale = f;
    this.fx.timeScale = f;
    return freeze;
  }

  private updateProjectiles(dt: number): void {
    const s = dt / 1000;
    this.projectiles = this.projectiles.filter((p) => {
      if (!p.step(s)) return true;
      const fiery = p.kind === 'fireball';
      const brick = p.kind === 'brick';
      const radius = fiery ? 80 : 52;
      for (const dog of this.dogs) {
        if (!dog.alive) continue;
        const dx = dog.x - p.to.x;
        const dy = (dog.y - p.to.y - 16) * 1.8;
        if (dx * dx + dy * dy < radius * radius) {
          if (brick) dog.takeDamage(p.damage, this, 180, 0.6);
          else dog.takeDamage(p.damage, this);
        }
      }
      if (brick) {
        sfx.brickImpact(p.x);
        this.fx.brickImpact(p.x, p.y);
        this.cameras.main.shake(110, 0.005);
        this.dropBrick(p.x, p.y + 16, p.rotation);
      } else {
        sfx.impact(p.x, p.kind);
        this.fx.projectileImpact(p.x, p.y, fiery);
      }
      p.destroy();
      return false;
    });
  }

  /** A thrown brick stays on the lawn for a while after it lands, then fades away. */
  private dropBrick(x: number, y: number, rotation: number): void {
    const flat = Math.round(rotation / Math.PI) * Math.PI + Phaser.Math.FloatBetween(-0.25, 0.25);
    const brick = this.add.image(x, y, projectileKey('brick')).setScale(artScale(1.1)).setOrigin(0.5, 0.8).setRotation(flat).setDepth(y - 1);
    // A short bounce and roll before it settles.
    this.tweens.add({ targets: brick, y: y - 14, x: x - 14, duration: 110, yoyo: true, ease: 'Quad.easeOut' });
    this.tweens.add({ targets: brick, alpha: 0, delay: BRICK_LINGER_MS, duration: 600, onComplete: () => brick.destroy() });
  }

  private releaseLitter(kennel: Kennel): void {
    const stats = this.state.stats;
    const room = stats.maxDogs - this.dogs.length;
    const twins = Math.random() < stats.extra.twinChance;
    const bonusPup = Math.random() < stats.extraDogChance ? 1 : 0;
    const count = Math.min(stats.dogsPerRelease * (twins ? 2 : 1) + bonusPup, room);
    if (twins && count > stats.dogsPerRelease) this.fx.floatText(kennel.doorX, kennel.doorY - 110, 'TWEELING!', '#9be36d', 20);
    else if (bonusPup && count > stats.dogsPerRelease) this.fx.floatText(kennel.doorX, kennel.doorY - 110, 'EXTRA PUP!', '#c9a6ff', 18);
    if (count <= 0) return;
    kennel.playRelease();
    sfx.release(kennel.doorX, this.state.stats.breed.tier);
    this.fx.dust(kennel.doorX, kennel.doorY, 5);
    for (let i = 0; i < count; i++) {
      this.time.delayedCall(i * 90, () => {
        const breed = this.state.stats.breed;
        this.ensureBreedTextures(breed.tier);
        const dog = new Dog(this, kennel.doorX + Phaser.Math.Between(-6, 6), kennel.doorY + Phaser.Math.Between(-2, 4), breed, this.state.stats.mods.hp, this.dogs.filter((d) => d.alive).map((d) => d.dogName));
        this.dogs.push(dog);
        if (breed.trail === 'embers') this.fx.flameBurst(dog.x, dog.y - 20, 6);
      });
    }
  }

  // ---------- the neighbor ----------

  private spawnNeighbor(): void {
    const n = new Neighbor(this, NEIGHBOR_POS.x, NEIGHBOR_POS.y, this.state.neighborLevel);
    this.neighbor = n;
    n.rageGain = this.state.stats.extra.rageGain;
    this.intermission = true;
    this.garden.tidy();
    this.encounter.start(n);
    this.state.events.emit('neighbor:spawned', { level: n.stats.level });
    this.state.events.emit('neighbor:damaged', { hp: n.hp, maxHp: n.stats.maxHp, amount: 0, crit: false });
    n.rise(this, () => {
      this.intermission = false;
    });
    const enc = encounterOf(n.stats.level);
    this.time.delayedCall(700, () => {
      if (enc.boss) {
        const secs = Math.round(enc.boss.timeLimitMs / 1000);
        this.state.events.emit('banner', {
          title: 'EINDBAAS!',
          subtitle: `NIV ${n.stats.level} · ${n.stats.name} · Zet hem binnen ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} uit`,
          color: 0xffb000,
        });
        sfx.bossIntro();
        this.cameras.main.shake(500, 0.012);
        return;
      }
      this.state.events.emit('banner', {
        title: n.stats.level === 1 ? 'DE BUURMAN' : 'HIJ STAAT WEER OP!',
        subtitle: enc.trait ? `NIV ${n.stats.level} · ${n.stats.name} · ${enc.trait.name}: ${enc.trait.blurb}` : `NIV ${n.stats.level} · ${n.stats.name}`,
        color: enc.trait?.color ?? 0xff3d6e,
      });
    });
    this.rageOverlay.setAlpha(Math.min(0.5, n.look.rage * 0.45));
  }

  private onNeighborDefeated(n: Neighbor): void {
    this.intermission = true;
    this.encounter.stop();
    const bounty = n.stats.bounty * this.state.stats.boneMultiplier * this.state.stats.bountyMultiplier;
    this.state.addBones(bounty);
    this.state.events.emit('neighbor:defeated', { level: n.stats.level, bounty });
    this.neighborRaging = false;
    this.state.events.emit('neighbor:rage', { value: 0, raging: false });

    // Hit-stop into slow motion, then the big payoff.
    this.slowmo = { factor: 0.22, realMsLeft: 900 };
    sfx.defeated(n.x);
    this.cameras.main.flash(180, 255, 255, 255);
    this.cameras.main.shake(600, 0.02);
    this.fx.bonesBurst(n.x, n.centerY, 40);
    this.state.events.emit('banner', { title: 'UITGEZET!', subtitle: `+${formatNumber(bounty)} botten`, color: 0xffd23f });
    for (const p of this.projectiles) p.destroy();
    this.projectiles = [];

    n.die(this, () => {
      this.neighbor = null;
      this.state.advanceNeighbor();
      if (this.state.neighborLevel === MOVE_FROM_LEVEL) {
        this.time.delayedCall(3200, () =>
          this.state.events.emit('banner', { title: 'VERHUIZEN KAN!', subtitle: `Klik linksboven op VERHUIZEN: +${this.state.boxesForMove} verhuisdozen`, color: 0x8cff7a }),
        );
      }
      this.time.delayedCall(1100, () => this.spawnNeighbor());
    });
  }

  // ---------- kennels and upgrades ----------

  /**
   * Make the yard match what was bought: one kennel plus one per "Nieuw Hok" level.
   * Builds every kennel that is missing, so the count on screen and on the card never drift apart.
   */
  private syncKennels(animated: boolean): void {
    while (this.kennels.length < this.state.stats.kennels) {
      if (!this.addKennel(animated)) break;
    }
  }

  private addKennel(animated: boolean): boolean {
    const free = (i: number) => i >= 0 && i < KENNEL_SLOTS.length && !this.kennels.some((k) => k.slot === i);
    const index = this.kennels.length;
    // On load, put the kennel back on the slot it stood on; otherwise take the first free one.
    const saved = animated ? -1 : (this.state.kennelSlots[index] ?? -1);
    const slotIndex = free(saved) ? saved : KENNEL_SLOTS.findIndex((_, i) => free(i));
    const slot = KENNEL_SLOTS[slotIndex];
    if (!slot) return false;
    const wear = animated ? 0 : (this.state.kennelWear[index] ?? 0);
    const k = new Kennel(this, slot.x, slot.y, index, slotIndex, wear);
    k.setRepairCost((w) => this.state.repairCost(w));
    k.onClick((kennel) => this.repairKennel(kennel));
    k.on('creak', (word: string) => {
      sfx.creak(k.x);
      this.fx.floatText(k.x, k.y - 150, word, '#ff8a2a', 22);
      this.fx.dust(k.x + Phaser.Math.Between(-40, 40), k.y - 10, 3);
    });
    this.kennels.push(k);
    this.state.kennelWear[index] = wear;
    this.state.kennelSlots[index] = slotIndex;
    if (animated) {
      sfx.hammer(slot.x, 4);
      k.playBuild(() => {
        sfx.kennelLand(slot.x);
        this.fx.dust(slot.x, slot.y, 24);
        this.fx.confetti(slot.x, slot.y - 60, 50);
        this.fx.sparkle(slot.x, slot.y - 60, 0xffb347, 16);
        this.cameras.main.shake(160, 0.006);
      });
    }
    return true;
  }

  /** The player clicked a worn kennel: fix it up if there are enough bones. */
  private repairKennel(k: Kennel): void {
    if (!k.needsRepair) return;
    const index = this.kennels.indexOf(k);
    if (!this.state.repairKennel(index)) {
      this.fx.floatText(k.x, k.y - 150, 'TE WEINIG BOTTEN', '#ff5a5a', 22, true);
      sfx.deny();
      return;
    }
    k.repair();
    sfx.hammer(k.x, 2);
    this.fx.floatText(k.x, k.y - 160, 'OPGEKNAPT!', '#6dff9a', 28, true);
    this.fx.floatText(k.x + 40, k.y - 110, 'TOK TOK!', '#ffffff', 18);
    this.fx.sparkle(k.x, k.y - 60, 0xffe066, 16);
    this.fx.dust(k.x, k.y, 8);
  }

  /** Never fixed up: it falls apart and is gone. The last kennel is rebuilt for free after a while. */
  private collapseKennel(k: Kennel): void {
    const index = this.kennels.indexOf(k);
    this.kennels.splice(index, 1);
    this.state.loseKennel(index);
    sfx.kennelCollapse(k.x);
    this.fx.dust(k.x, k.y - 20, 30);
    this.fx.floatText(k.x, k.y - 160, 'KRAAAK... BOEM!', '#ff8a2a', 30, true);
    this.cameras.main.shake(220, 0.008);
    k.collapse(() => k.destroy());
    const last = this.kennels.length === 0;
    this.state.events.emit('banner', {
      title: 'HOK INGESTORT!',
      subtitle: last ? 'Er wordt een nieuw hok in elkaar gezet...' : 'Knap je hokken op voor ze instorten',
      color: 0xff8a2a,
    });
    if (last) this.time.delayedCall(8000, () => {
      // Bought a new one in the meantime? Then that was built already, along with this free one.
      if (this.kennels.length === 0) this.syncKennels(true);
    });
  }

  private ensureBreedTextures(tier: number): void {
    if (!this.textures.exists(dogKey(tier, 'body'))) createDogTextures(this, BREEDS[tier]);
  }

  private onUpgrade(id: UpgradeId, level: number): void {
    const color = UPGRADE_BY_ID[id].color;
    if (id === 'kennel') {
      this.syncKennels(true);
      return;
    }
    if (id === 'breed') {
      this.ensureBreedTextures(level);
      const breed = BREEDS[level];
      this.state.events.emit('banner', { title: 'NIEUW RAS!', subtitle: breed.name, color });
      this.cameras.main.flash(220, 255, 140, 40);
      sfx.newBreed(level);
      for (const k of this.kennels) this.fx.flameBurst(k.doorX, k.doorY - 40, 20);
      return;
    }
    if (id === 'frenzy' && level === 1) {
      this.state.events.emit('banner', { title: 'RAZERNIJ ONTGRENDELD', subtitle: 'De roedel gaat af en toe helemaal los', color });
    }
    for (const k of this.kennels) this.fx.sparkle(k.doorX, k.doorY - 50, color, 8);
    for (const d of this.dogs) if (d.alive && Math.random() < 0.5) this.fx.sparkle(d.x, d.y - 40, color, 2);
  }

  private bindEvents(): void {
    const ev = this.state.events;
    const onUpgrade = ({ id, level }: { id: UpgradeId; level: number }) => this.onUpgrade(id, level);
    const onFrenzyStart = () => {
      this.state.events.emit('banner', { title: 'RAZERNIJ!', subtitle: '2x zo snel bijten', color: 0xff3d1a });
      this.cameras.main.shake(250, 0.008);
      sfx.frenzy(this.state.stats.breed.tier);
      this.tweens.add({ targets: this.frenzyOverlay, alpha: 1, duration: 250 });
      for (const d of this.dogs) if (d.alive) this.fx.flameBurst(d.x, d.y - 20, 4);
    };
    const onFrenzyEnd = () => this.tweens.add({ targets: this.frenzyOverlay, alpha: 0, duration: 500 });
    const onRage = ({ raging }: { raging: boolean }) => (this.neighborRaging = raging);
    // A calming card counts for the neighbor already standing, too.
    const onCard = () => {
      if (this.neighbor) this.neighbor.rageGain = this.state.stats.extra.rageGain;
    };
    ev.on('neighbor:rage', onRage);
    ev.on('upgrade:purchased', onUpgrade);
    ev.on('card:picked', onCard);
    ev.on('frenzy:start', onFrenzyStart);
    ev.on('frenzy:end', onFrenzyEnd);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.street.destroy();
      ev.off('neighbor:rage', onRage);
      ev.off('upgrade:purchased', onUpgrade);
      ev.off('card:picked', onCard);
      ev.off('frenzy:start', onFrenzyStart);
      ev.off('frenzy:end', onFrenzyEnd);
    });
  }

  // ---------- scenery ----------

  private buildBackdrop(): void {
    this.add.image(0, 0, SCENERY.sky).setOrigin(0).setDepth(DEPTH.backdrop);
    this.rageOverlay = this.add.rectangle(0, 0, GAME_WIDTH, LAWN.top, 0x8a0018, 1).setOrigin(0).setDepth(DEPTH.backdrop + 1).setAlpha(0).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.clouds = [];
    for (let i = 0; i < 4; i++) {
      const c = this.add.image(Phaser.Math.Between(0, GAME_WIDTH), 60 + i * 55, SCENERY.cloud).setDepth(DEPTH.backdrop + 2).setAlpha(0.5 + i * 0.1).setScale(0.8 + i * 0.2);
      c.setData('speed', 6 + i * 5);
      this.clouds.push(c);
    }
    this.add.image(HOUSE_POS.x, HOUSE_POS.y, SCENERY.house).setOrigin(0).setDepth(DEPTH.backdrop + 3);
    this.windowGlow = this.add.image(HOUSE_POS.x + 130, HOUSE_POS.y + 205, SCENERY.windowGlow).setBlendMode(Phaser.BlendModes.ADD).setTint(0x4dffb0).setDepth(DEPTH.backdrop + 4).setScale(1.6);
    this.add.image(0, LAWN.top - 40, SCENERY.ground).setOrigin(0).setDepth(DEPTH.backdrop + 5);
    this.add.image(1075, LAWN.top + 34, SCENERY.sign).setOrigin(0.5, 1).setScale(0.5).setDepth(LAWN.top + 34);
    this.atmosphere = new Atmosphere(this, this.world, this.clouds);

    // Fireflies drifting over our lawn, at night when it is dry.
    this.add.particles(0, 0, FX.spark, {
      x: { min: 0, max: 900 },
      y: { min: LAWN.top - 120, max: LAWN.bottom },
      lifespan: 4000,
      speedX: { min: -12, max: 12 },
      speedY: { min: -14, max: 6 },
      scale: { start: 0.5, end: 0.2 },
      alpha: { onEmit: () => 0, onUpdate: (_p, _k, t) => Math.sin(t * Math.PI) * (0.5 + 0.5 * Math.sin(t * 40)) * this.atmosphere.fireflies },
      tint: [0xe6ff8a, 0xfff3a0],
      frequency: 260,
      blendMode: Phaser.BlendModes.ADD,
    }).setDepth(DEPTH.groundFx);

    // Frenzy screen edge glow.
    const key = 'frenzy-edges';
    if (!this.textures.exists(key)) {
      const tex = this.textures.createCanvas(key, 400, 225)!;
      const c = tex.getContext();
      const g = c.createRadialGradient(200, 112, 60, 200, 112, 240);
      g.addColorStop(0, 'rgba(255,40,0,0)');
      g.addColorStop(0.65, 'rgba(255,40,0,0.15)');
      g.addColorStop(1, 'rgba(255,30,0,0.75)');
      c.fillStyle = g;
      c.fillRect(0, 0, 400, 225);
      tex.refresh();
    }
    this.frenzyOverlay = this.add.image(GAME_WIDTH / 2, PANEL_TOP / 2, key).setDisplaySize(GAME_WIDTH, PANEL_TOP).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.overlayFx - 1).setAlpha(0);
    // Deep red edges while the neighbor is in a rage.
    this.rageEdges = this.add.image(GAME_WIDTH / 2, PANEL_TOP / 2, key).setDisplaySize(GAME_WIDTH, PANEL_TOP).setTint(0xff0030).setDepth(DEPTH.overlayFx - 2).setAlpha(0);
  }

  private updateAmbience(realDt: number): void {
    const s = realDt / 1000;
    for (const c of this.clouds) {
      c.x += (c.getData('speed') as number) * s;
      if (c.x > GAME_WIDTH + 200) c.x = -200;
    }
    // The neighbor's TV flickers.
    this.windowGlow.alpha = 0.45 + Math.random() * 0.25 + Math.sin(this.time.now / 300) * 0.1;
    if (this.frenzyActive) this.frenzyOverlay.alpha = 0.75 + Math.sin(this.time.now / 70) * 0.25;
    const rageTarget = this.neighborRaging ? 0.8 + Math.sin(this.time.now / 90) * 0.2 : 0;
    this.rageEdges.alpha += (rageTarget - this.rageEdges.alpha) * Math.min(1, realDt / 150);
  }

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);
    installSmoothShake(cam);
    if (DEBUG.noFx) return;
    try {
      Phaser.Actions.AddEffectBloom(cam, { threshold: 0.72, blurRadius: 2, blurSteps: 3, blendAmount: 0.55 });
      cam.filters.external.addVignette(0.5, 0.42, 0.85, 0.35);
    } catch {
      // Filters need WebGL; the game still plays without the glow.
    }
  }
}
