import Phaser from 'phaser';
import { ENCOUNTER } from '../art/encounterArt';
import { artScale } from '../art/canvas';
import { projectileKey } from '../art/neighborArt';
import { sfx } from '../audio/Sfx';
import { encounterOf, SORE_SPOTS_FROM, type Encounter } from '../config/encounters';
import { LAWN } from '../config/layout';
import type { Neighbor } from '../entities/Neighbor';
import { DEPTH } from '../fx/Effects';
import type { BattleContext } from './BattleContext';

/** Where sore spots can show up on him, in his own unscaled coordinates (he faces left). */
const SORE_POINTS: ReadonlyArray<readonly [number, number, string]> = [
  [-14, -300, 'NEUS'],
  [-40, -170, 'BUIK'],
  [-30, -72, 'KNIE'],
  [-70, -232, 'SCHOUDER'],
  [10, -130, 'HEUP'],
  [-6, -340, 'KRUIN'],
];
const SORE_HIT_RADIUS = 58;

const LID_HOLD_MS = 9000;
const LID_INTERVAL_MS = 15_000;
/** Dogs biting into the lid only do this much of their damage. */
const LID_DAMAGE_FACTOR = 0.2;

const GNOME_INTERVAL_MS = 16_000;
const MAX_GNOMES = 6;
/** Each gnome on the lawn heals him this fraction of his max health per second. */
const GNOME_HEAL_PER_S = 0.004;

const LID_LINES = ['Hah! Mijn kliko-deksel!', 'Probeer dit maar eens!', 'Kom maar op, mormels!'];
const GNOME_LINES = ['Mijn kabouters helpen me wel!', 'Kabouters, aan de slag!', 'Afblijven! Die zijn duur!'];
const TIMEOUT_LINES = ['Hahaha! Is dat alles?', 'Ik voel me weer kiplekker!', 'Nog een rondje? Prima!'];

interface SoreSpot {
  img: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
  point: readonly [number, number, string];
  lifeMs: number;
  totalMs: number;
}

interface Gnome {
  img: Phaser.GameObjects.Image;
  healFxMs: number;
}

/**
 * Everything on top of the plain fight that asks the player to do something:
 * sore spots to click, and the end bosses with their time limit and tricks.
 */
export class EncounterSystem {
  private readonly scene: Phaser.Scene;
  private readonly ctx: BattleContext;
  private enc: Encounter = encounterOf(1);
  private neighbor: Neighbor | null = null;

  private soreTimer = 0;
  private sore: SoreSpot | null = null;
  private streak = 0;
  private taughtSore = false;

  private timeLeftMs = 0;
  private lastSecond = -1;

  private lid: Phaser.GameObjects.Image | null = null;
  private lidMs = 0;
  private lidHits = 0;
  private lidTimer = 0;
  private lidDeflectMs = 0;
  private taughtLid = false;

  private gnomes: Gnome[] = [];
  private gnomeTimer = 0;
  private taughtGnomes = false;

  constructor(scene: Phaser.Scene, ctx: BattleContext) {
    this.scene = scene;
    this.ctx = ctx;
  }

  get encounter(): Encounter {
    return this.enc;
  }

  /** Dogs biting him do this much of their damage (less while he hides behind the lid). */
  get dogDamageFactor(): number {
    return this.lid ? LID_DAMAGE_FACTOR : 1;
  }

  /** A new neighbor stands up. */
  start(n: Neighbor): void {
    this.clear();
    this.neighbor = n;
    this.enc = encounterOf(n.stats.level);
    this.streak = 0;
    this.soreTimer = this.nextSoreDelay() * 0.6;
    this.lidTimer = 5000;
    this.gnomeTimer = 7000;
    this.timeLeftMs = this.enc.boss?.timeLimitMs ?? 0;
    this.lastSecond = -1;
    this.reportTimer(true);
  }

  /** He is evicted: clean up whatever is still on the lawn. */
  stop(): void {
    this.clear();
    this.neighbor = null;
    this.ctx.state.events.emit('encounter:timer', { msLeft: -1, totalMs: 0 });
  }

  /** A dog bit him: let the lid clank when it took the hit. */
  onDogBite(x: number, y: number): void {
    if (!this.lid || this.lidDeflectMs > 0) return;
    this.lidDeflectMs = 260;
    this.ctx.fx.sparkle(x - 10, y, 0xd8e0e8, 4);
    if (Math.random() < 0.35) this.ctx.fx.emote(x, y - 30, 'TONK', '#d8e0e8');
  }

  update(dtMs: number): void {
    const n = this.neighbor;
    if (!n || !n.alive) return;
    const fighting = !this.ctx.intermission && n.targetable;
    this.lidDeflectMs = Math.max(0, this.lidDeflectMs - dtMs);

    this.updateSore(dtMs, n, fighting);
    if (this.enc.boss) {
      if (!this.ctx.intermission) this.updateClock(dtMs, n);
      if (this.enc.boss.tricks.includes('lid')) this.updateLid(dtMs, n, fighting);
      if (this.enc.boss.tricks.includes('gnomes')) this.updateGnomes(dtMs, n, fighting);
    }
  }

  // ---------- sore spots ----------

  private nextSoreDelay(): number {
    const base = this.enc.boss ? 6500 : 10_000;
    return (base * (0.8 + Math.random() * 0.5)) / (this.enc.soreSpotRate * this.ctx.state.stats.extra.soreRate);
  }

  private updateSore(dtMs: number, n: Neighbor, fighting: boolean): void {
    if (this.sore) {
      const s = this.sore;
      s.lifeMs -= dtMs;
      this.placeSore(s, n);
      const t = Math.max(0, s.lifeMs / s.totalMs);
      s.ring.setScale(artScale(0.55 + 0.9 * t)).setAlpha(0.35 + 0.6 * (1 - t));
      s.img.setScale(artScale(1 + 0.12 * Math.sin(this.scene.time.now / 70)));
      if (s.lifeMs <= 0 || !n.targetable) this.missSore();
      return;
    }
    if (n.stats.level < SORE_SPOTS_FROM || !fighting || !n.inBiteReach) return;
    this.soreTimer -= dtMs;
    if (this.soreTimer > 0) return;
    this.soreTimer = this.nextSoreDelay();
    this.spawnSore(n);
  }

  private spawnSore(n: Neighbor): void {
    const point = SORE_POINTS[Math.floor(Math.random() * SORE_POINTS.length)];
    const totalMs = (this.enc.boss ? 1800 : 2200) + this.ctx.state.stats.extra.soreWindowMs;
    const img = this.scene.add.image(0, 0, ENCOUNTER.soreSpot).setDepth(DEPTH.text - 2).setScale(0).setBlendMode(Phaser.BlendModes.NORMAL);
    const ring = this.scene.add.image(0, 0, ENCOUNTER.soreRing).setDepth(DEPTH.text - 3).setTint(0xffe066).setScale(artScale(1.45));
    const tex = img.texture.getSourceImage() as { width: number };
    const half = tex.width / 2;
    img.setInteractive({ hitArea: new Phaser.Geom.Circle(half, half, SORE_HIT_RADIUS / artScale()), hitAreaCallback: Phaser.Geom.Circle.Contains, useHandCursor: true });
    img.on('pointerdown', () => this.hitSore());
    this.sore = { img, ring, point, lifeMs: totalMs, totalMs };
    this.placeSore(this.sore, n);
    this.scene.tweens.add({ targets: img, scale: artScale(1), duration: 180, ease: 'Back.easeOut' });
    sfx.soreSpotAppear(img.x);
    if (!this.taughtSore) {
      this.taughtSore = true;
      this.ctx.state.events.emit('banner', { title: 'ZERE PLEK!', subtitle: 'Klik er snel op voor extra schade', color: 0xff5a5a });
    }
  }

  private placeSore(s: SoreSpot, n: Neighbor): void {
    const x = n.x + s.point[0] * n.scaleX;
    const y = n.y + s.point[1] * n.scaleY;
    s.img.setPosition(x, y);
    s.ring.setPosition(x, y);
  }

  private hitSore(): void {
    const s = this.sore;
    const n = this.neighbor;
    if (!s || !n || !n.targetable) return;
    this.sore = null;
    this.streak = Math.min(8, this.streak + 1);
    const frac = this.enc.boss ? 0.012 : 0.025;
    const amount = n.stats.maxHp * frac * (1 + 0.25 * Math.min(4, this.streak - 1)) * this.ctx.state.stats.extra.soreDamage;
    const { x, y } = s.img;
    sfx.soreSpotHit(x, this.streak);
    this.ctx.fx.shockwave(x, y, 0xff5a5a);
    this.ctx.fx.sparkle(x, y, 0xffe066, 14);
    this.ctx.fx.floatText(x - 40, y - 40, `AU, MIJN ${s.point[2]}!`, '#ffb0a0', 22, true);
    if (this.streak >= 2) this.ctx.fx.floatText(x + 60, y + 10, `KOMBO x${this.streak}`, '#ffe066', 26, true);
    this.ctx.strikeNeighbor(amount, x, y);
    this.scene.cameras.main.shake(120, 0.005);
    this.ctx.fx.hitStop(60);
    this.destroySore(s, true);
  }

  private missSore(): void {
    const s = this.sore;
    if (!s) return;
    this.sore = null;
    if (this.streak >= 2) this.ctx.fx.floatText(s.img.x, s.img.y - 30, 'KOMBO WEG', '#c0b0d0', 18);
    this.streak = 0;
    this.destroySore(s, false);
  }

  private destroySore(s: SoreSpot, hit: boolean): void {
    s.img.disableInteractive();
    this.scene.tweens.killTweensOf(s.img);
    this.scene.tweens.add({
      targets: [s.img, s.ring],
      alpha: 0,
      scale: hit ? artScale(2) : artScale(0.3),
      duration: hit ? 220 : 160,
      onComplete: () => {
        s.img.destroy();
        s.ring.destroy();
      },
    });
  }

  // ---------- boss clock ----------

  private updateClock(dtMs: number, n: Neighbor): void {
    this.timeLeftMs -= dtMs;
    const second = Math.ceil(this.timeLeftMs / 1000);
    if (second !== this.lastSecond && second <= 10 && second > 0) sfx.tick(second <= 5);
    if (this.timeLeftMs <= 0) {
      this.timeOut(n);
      return;
    }
    this.reportTimer(false);
  }

  private reportTimer(force: boolean): void {
    const second = Math.ceil(this.timeLeftMs / 1000);
    if (!force && second === this.lastSecond) return;
    this.lastSecond = second;
    this.ctx.state.events.emit('encounter:timer', this.enc.boss ? { msLeft: Math.max(0, this.timeLeftMs), totalMs: this.enc.boss.timeLimitMs } : { msLeft: -1, totalMs: 0 });
  }

  /** Too slow: he catches his breath and is fit again. The clock starts over. */
  private timeOut(n: Neighbor): void {
    sfx.timeUp();
    this.clearTricks();
    n.heal(n.stats.maxHp, this.ctx);
    n.answer(TIMEOUT_LINES[Math.floor(Math.random() * TIMEOUT_LINES.length)], 'shout');
    this.ctx.state.events.emit('banner', { title: 'TE LANGZAAM!', subtitle: 'Hij is weer helemaal fit. Nog een keer!', color: 0xff8a2a });
    this.scene.cameras.main.shake(300, 0.01);
    this.timeLeftMs = this.enc.boss?.timeLimitMs ?? 0;
    this.lidTimer = 5000;
    this.gnomeTimer = 7000;
    this.reportTimer(true);
  }

  // ---------- trick: the bin lid ----------

  private updateLid(dtMs: number, n: Neighbor, fighting: boolean): void {
    if (this.lid) {
      this.lidMs -= dtMs;
      const s = n.scaleX;
      const wobble = Math.sin(this.scene.time.now / 180) * 3;
      this.lid.setPosition(n.x - 92 * s, n.y - 178 * n.scaleY + wobble).setScale(artScale(1.25) * s, artScale(1.25) * n.scaleY);
      if (this.lidMs <= 0 || !n.targetable) this.lowerLid();
      return;
    }
    if (!fighting || !n.inBiteReach) return;
    this.lidTimer -= dtMs;
    if (this.lidTimer > 0) return;
    this.lidTimer = LID_INTERVAL_MS;
    this.raiseLid(n);
  }

  private raiseLid(n: Neighbor): void {
    this.lidMs = LID_HOLD_MS;
    this.lidHits = 0;
    const lid = this.scene.add.image(n.x - 92 * n.scaleX, n.y - 178 * n.scaleY, ENCOUNTER.lid).setDepth(n.depth + 2).setScale(0).setAngle(-8);
    lid.setInteractive({ useHandCursor: true, pixelPerfect: false });
    lid.on('pointerdown', () => this.whackLid());
    this.lid = lid;
    this.scene.tweens.add({ targets: lid, angle: 0, duration: 260, ease: 'Back.easeOut' });
    sfx.lidClang(lid.x);
    n.answer(LID_LINES[Math.floor(Math.random() * LID_LINES.length)], 'angry');
    if (!this.taughtLid) {
      this.taughtLid = true;
      this.ctx.state.events.emit('banner', { title: 'KLIKO-DEKSEL!', subtitle: 'Je honden bijten op ijzer. Klik het deksel weg!', color: 0xb8c4cc });
    }
  }

  private get lidHitsNeeded(): number {
    return (this.neighbor?.stats.level ?? 0) >= 30 ? 4 : 3;
  }

  private whackLid(): void {
    const lid = this.lid;
    if (!lid) return;
    this.lidHits += 1;
    const last = this.lidHits >= this.lidHitsNeeded;
    sfx.lidClang(lid.x, last);
    this.ctx.fx.sparkle(lid.x, lid.y, 0xffffff, 8);
    this.scene.cameras.main.shake(90, 0.004);
    if (!last) {
      this.ctx.fx.floatText(lid.x, lid.y - 70, this.lidHits === 1 ? 'BONK!' : 'BONK!!', '#e8eef2', 24, true);
      this.scene.tweens.add({ targets: lid, angle: Phaser.Math.Between(10, 18) * (Math.random() < 0.5 ? -1 : 1), duration: 70, yoyo: true, ease: 'Quad.easeOut' });
      return;
    }
    // Knocked out of his hands: it spins off over the fence.
    this.lid = null;
    lid.disableInteractive();
    this.ctx.fx.floatText(lid.x, lid.y - 80, 'WEG ERMEE!', '#6dff9a', 30, true);
    this.ctx.fx.shatter(lid.x, lid.y, [0x9aa3ab, 0x6d767e, 0xffffff], 8);
    this.neighbor?.answer('Hé! Mijn deksel!', 'shout');
    this.scene.tweens.add({ targets: lid, x: lid.x + 420, y: lid.y - 260, angle: 720, duration: 900, ease: 'Quad.easeOut' });
    this.scene.tweens.add({ targets: lid, alpha: 0, delay: 600, duration: 300, onComplete: () => lid.destroy() });
  }

  private lowerLid(): void {
    const lid = this.lid;
    if (!lid) return;
    this.lid = null;
    lid.disableInteractive();
    this.scene.tweens.add({ targets: lid, alpha: 0, y: lid.y + 60, duration: 300, onComplete: () => lid.destroy() });
  }

  // ---------- trick: garden gnomes ----------

  private updateGnomes(dtMs: number, n: Neighbor, fighting: boolean): void {
    const s = dtMs / 1000;
    if (fighting && this.gnomes.length > 0) {
      n.heal(n.stats.maxHp * GNOME_HEAL_PER_S * this.gnomes.length * s, this.ctx, false);
      for (const g of this.gnomes) {
        g.healFxMs -= dtMs;
        if (g.healFxMs <= 0) {
          g.healFxMs = 900 + Math.random() * 400;
          this.ctx.fx.sparkle(g.img.x, g.img.y - 50, 0x6dff9a, 3);
          this.ctx.fx.emote(g.img.x, g.img.y - 70, '+', '#6dff9a');
        }
        g.img.setAngle(Math.sin(this.scene.time.now / 260 + g.img.x) * 4);
      }
    }
    if (!fighting) return;
    this.gnomeTimer -= dtMs;
    if (this.gnomeTimer > 0) return;
    this.gnomeTimer = GNOME_INTERVAL_MS;
    const count = Math.min(MAX_GNOMES - this.gnomes.length, n.stats.level >= 30 ? 4 : 3);
    if (count <= 0) return;
    n.answer(GNOME_LINES[Math.floor(Math.random() * GNOME_LINES.length)], 'angry');
    for (let i = 0; i < count; i++) this.scene.time.delayedCall(i * 160, () => this.spawnGnome());
    if (!this.taughtGnomes) {
      this.taughtGnomes = true;
      this.ctx.state.events.emit('banner', { title: 'TUINKABOUTERS!', subtitle: 'Ze genezen hem. Klik ze kapot!', color: 0x6dff9a });
    }
  }

  private spawnGnome(): void {
    if (!this.neighbor?.alive || this.gnomes.length >= MAX_GNOMES) return;
    const x = Phaser.Math.Between(960, 1230);
    const y = Phaser.Math.Between(LAWN.top + 24, LAWN.bottom - 6);
    const img = this.scene.add.image(x, y, projectileKey('gnome')).setOrigin(0.5, 1).setDepth(y).setScale(0);
    img.setInteractive({ hitArea: new Phaser.Geom.Rectangle(-24, -20, img.width + 48, img.height + 40), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
    const gnome: Gnome = { img, healFxMs: 600 };
    img.on('pointerdown', () => this.smashGnome(gnome));
    this.gnomes.push(gnome);
    this.ctx.fx.dust(x, y, 6);
    sfx.gnomePop(x);
    this.scene.tweens.add({ targets: img, scale: artScale(2.1), duration: 260, ease: 'Back.easeOut' });
  }

  private smashGnome(g: Gnome): void {
    const i = this.gnomes.indexOf(g);
    if (i < 0) return;
    this.gnomes.splice(i, 1);
    const { x, y } = g.img;
    sfx.gnomeSmash(x);
    this.ctx.fx.shatter(x, y - 30, [0xe03131, 0x3a6fd8, 0xf4c7a1, 0xffffff], 14);
    this.ctx.fx.dust(x, y, 6);
    this.ctx.fx.floatText(x, y - 80, 'KRAK!', '#ffffff', 22, true);
    g.img.destroy();
    if (this.gnomes.length === 0) this.neighbor?.answer('Mijn kabouters!', 'shout');
  }

  // ---------- cleanup ----------

  private clearTricks(): void {
    this.lowerLid();
    for (const g of this.gnomes) {
      this.ctx.fx.dust(g.img.x, g.img.y, 4);
      g.img.destroy();
    }
    this.gnomes = [];
  }

  private clear(): void {
    this.clearTricks();
    if (this.sore) {
      this.sore.img.destroy();
      this.sore.ring.destroy();
      this.sore = null;
    }
  }
}
