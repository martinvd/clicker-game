import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { artScale } from '../art/canvas';
import { YARD } from '../art/yardArt';
import { LAWN } from '../config/layout';
import type { BattleContext } from '../systems/BattleContext';
import { approach, moveToward } from '../fx/motion';

const RUN_SPEED = 560;
const SCALE = 1.35;
const HP_BAR_W = 90;
const FIGHT_WORDS = ['MIAUW!', 'KSSST!', 'WAF!', 'GRRR!', 'WAF WAF!', 'PFFT!'];

type CatState = 'bolting' | 'cornered' | 'fleeing' | 'gone';

/**
 * The tomcat from his shed. It bolts out when he opens the door and runs towards the dogs,
 * who all pile onto it and forget about the neighbor. It has a lot of health; when that runs out
 * it gives up and flees over the fence.
 */
export class ShedCat {
  hp: number;
  readonly maxHp: number;
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Image;
  private readonly hpFill: Phaser.GameObjects.Rectangle;
  private readonly hpTrail: Phaser.GameObjects.Rectangle;
  private state: CatState = 'bolting';
  private target: { x: number; y: number };
  private t = 0;
  private dodgeMs = 1200;
  private hop = 0;
  private dustMs = 0;
  private wordMs = 400;
  private flashMs = 0;
  private trailShown = 1;
  /** -1 faces right (the texture faces left); the shown value turns through 0 for a quick flip. */
  private facing = 1;
  private facingShown = 1;
  private stretch = 0;

  constructor(scene: Phaser.Scene, x: number, y: number, hp: number) {
    this.scene = scene;
    this.hp = this.maxHp = hp;
    this.target = { x: Phaser.Math.Between(720, 880), y: Phaser.Math.Between(LAWN.top + 50, LAWN.bottom - 30) };
    this.body = scene.add.image(0, 0, YARD.catRun1).setOrigin(0.5, 1).setScale(artScale(SCALE));
    const shadow = scene.add.ellipse(0, 0, 70, 12, 0x000000, 0.3);
    const barY = -this.body.displayHeight - 18;
    const back = scene.add.rectangle(-HP_BAR_W / 2, barY, HP_BAR_W, 9, 0x1a0a10, 0.85).setOrigin(0, 0.5).setStrokeStyle(1.5, 0x000000, 0.9);
    this.hpTrail = scene.add.rectangle(-HP_BAR_W / 2 + 1, barY, HP_BAR_W - 2, 6, 0xffffff, 0.9).setOrigin(0, 0.5);
    this.hpFill = scene.add.rectangle(-HP_BAR_W / 2 + 1, barY, HP_BAR_W - 2, 6, 0xff9a3c).setOrigin(0, 0.5);
    this.root = scene.add.container(x, y, [shadow, this.body, back, this.hpTrail, this.hpFill]).setDepth(y);
  }

  get x(): number {
    return this.root.x;
  }

  get y(): number {
    return this.root.y;
  }

  /** Dogs go after it while it is running or cornered. */
  get catchable(): boolean {
    return this.state === 'bolting' || this.state === 'cornered';
  }

  get done(): boolean {
    return this.state === 'gone';
  }

  takeDamage(amount: number, crit: boolean, ctx: BattleContext, x: number, y: number): void {
    if (!this.catchable) return;
    this.hp -= amount;
    this.flashMs = 80;
    sfx.bite(x, crit, 2);
    ctx.fx.biteImpact(x, y, crit, ctx.frenzyActive);
    ctx.fx.damageNumber(x, y - 20, amount, crit);
    if (this.hp <= 0) this.flee(ctx);
  }

  /** Had enough: off over the fence, and the dogs go back to the neighbor. */
  flee(ctx: BattleContext): void {
    if (!this.catchable) return;
    this.hp = Math.max(0, this.hp);
    this.state = 'fleeing';
    this.body.setTexture(YARD.catRun1).clearTint();
    // Turn tail and leap for the fence in a proper arc.
    this.body.setScale(-artScale(SCALE) * 0.9, artScale(SCALE) * 1.15).setRotation(0);
    this.scene.tweens.add({ targets: this.body, scaleX: -artScale(SCALE), scaleY: artScale(SCALE), duration: 300, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: this.body, rotation: -0.35, duration: 750, ease: 'Sine.easeInOut' });
    this.scene.tweens.add({ targets: this.body, y: -120, duration: 320, ease: 'Quad.easeOut' });
    this.scene.tweens.add({ targets: this.body, y: 0, delay: 320, duration: 430, ease: 'Quad.easeIn' });
    ctx.fx.floatText(this.x, this.y - 110, 'MIAAAUW!', '#ffb02e', 32, true);
    sfx.catYowl(this.x);
    ctx.fx.dust(this.x, this.y, 10);
    for (const r of [this.hpFill, this.hpTrail]) r.setVisible(false);
    this.scene.tweens.add({ targets: this.root, alpha: 0, delay: 450, duration: 300 });
    this.scene.tweens.add({
      targets: this.root,
      x: this.x - 200,
      y: LAWN.top - 60,
      duration: 750,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.state = 'gone';
        this.root.destroy();
      },
    });
  }

  update(dtMs: number, ctx: BattleContext): void {
    if (!this.catchable) return;
    if (ctx.intermission) {
      this.flee(ctx);
      return;
    }
    const dt = dtMs / 1000;
    this.t += dt;
    const r = this.root;
    if (this.state === 'bolting') {
      const dx = this.target.x - r.x;
      r.x += Math.sign(dx) * Math.min(Math.abs(dx), RUN_SPEED * dt);
      r.y += (this.target.y - r.y) * Math.min(1, dt * 3);
      this.body.setTexture(Math.floor(this.t * 11) % 2 === 0 ? YARD.catRun1 : YARD.catRun2);
      // Bounding: stretched out in the air, squashed as it lands, leaning into the run.
      const bound = Math.sin(this.t * 17);
      this.body.y = -Math.abs(bound) * 9;
      this.stretch = Math.abs(bound) * 0.12 - 0.06;
      this.body.rotation = (dx < 0 ? 1 : -1) * 0.06 * Math.cos(this.t * 17);
      this.facing = dx < 0 ? 1 : -1;
      if (Math.abs(dx) < 4) {
        this.state = 'cornered';
        this.body.setTexture(YARD.catHiss);
        this.body.y = 0;
        this.body.rotation = 0;
        // Skid to a halt and puff up.
        this.stretch = -0.25;
        ctx.fx.floatText(r.x, r.y - 110, 'KSSSSHH!', '#ffffff', 30, true);
        sfx.catHiss(r.x);
      }
    } else {
      // Cornered: hissing and shaking, with a quick dodge now and then.
      this.dodgeMs -= dtMs;
      if (this.dodgeMs <= 0) {
        this.dodgeMs = Phaser.Math.Between(900, 1600);
        this.target = {
          x: Phaser.Math.Clamp(r.x + Phaser.Math.Between(-70, 70), 640, 960),
          y: Phaser.Math.Clamp(r.y + Phaser.Math.Between(-30, 30), LAWN.top + 40, LAWN.bottom - 20),
        };
        this.hop = 1;
        ctx.fx.dust(r.x, r.y, 4);
      }
      r.x += (this.target.x - r.x) * Math.min(1, dt * 6);
      r.y += (this.target.y - r.y) * Math.min(1, dt * 6);
      const wasUp = this.hop > 0;
      this.hop = Math.max(0, this.hop - dt * 4);
      const k = 1 - this.hop;
      this.body.y = -Math.sin(k * Math.PI) * 26 * (wasUp ? 1 : 0);
      // Stretched on the way up and down, squashed on landing, puffed and trembling in between.
      if (wasUp && this.hop > 0) this.stretch = Math.abs(Math.cos(k * Math.PI)) * 0.14;
      else if (wasUp) this.stretch = -0.2;
      this.stretch = approach(this.stretch, Math.sin(this.t * 9) * 0.03, 9, dt);
      this.body.x = Math.sin(this.t * 60) * 1.5;
      this.facing = this.dogsBehind(ctx) ? -1 : 1;
      // The scuffle: a cloud of dust and shouting while dogs are on it.
      const onIt = ctx.dogs.filter((d) => d.alive && d.isChasingCat && Math.abs(d.x - r.x) < 90 && Math.abs(d.y - r.y) < 50).length;
      if (onIt > 0) {
        this.dustMs -= dtMs;
        if (this.dustMs <= 0) {
          this.dustMs = onIt >= 3 ? 70 : 140;
          ctx.fx.dust(r.x + Phaser.Math.Between(-50, 50), r.y - Phaser.Math.Between(0, 40), 2);
        }
        this.wordMs -= dtMs;
        if (this.wordMs <= 0) {
          this.wordMs = Phaser.Math.Between(700, 1200);
          sfx.catFight(r.x);
          ctx.fx.floatText(r.x + Phaser.Math.Between(-40, 40), r.y - 100, FIGHT_WORDS[Phaser.Math.Between(0, FIGHT_WORDS.length - 1)], '#ffffff', 22);
        }
      }
    }
    r.setDepth(r.y);
    this.facingShown = moveToward(this.facingShown, this.facing, 10, dt);
    const face = (this.facingShown >= 0 ? 1 : -1) * Math.max(0.15, Math.abs(this.facingShown));
    this.body.setScale(artScale(SCALE) * face * (1 - this.stretch * 0.5), artScale(SCALE) * (1 + this.stretch));
    if (this.flashMs > 0) {
      this.flashMs -= dtMs;
      this.body.setTintMode(Phaser.TintModes.FILL).setTint(0xffffff);
      if (this.flashMs <= 0) this.body.setTintMode(Phaser.TintModes.MULTIPLY).clearTint();
    }
    const ratio = Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1);
    this.hpFill.width = (HP_BAR_W - 2) * ratio;
    this.trailShown += (ratio - this.trailShown) * Math.min(1, dt * 5);
    this.hpTrail.width = (HP_BAR_W - 2) * Math.max(ratio, this.trailShown);
  }

  /** Face whichever side most of the dogs are on (the texture faces left). */
  private dogsBehind(ctx: BattleContext): boolean {
    let right = 0;
    for (const d of ctx.dogs) if (d.alive && d.isChasingCat) right += d.x > this.x ? 1 : -1;
    return right > 0;
  }

  destroy(): void {
    this.scene.tweens.killTweensOf(this.root);
    this.root.destroy();
    this.state = 'gone';
  }
}
