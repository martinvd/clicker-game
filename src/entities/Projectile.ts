import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { projectileKey } from '../art/neighborArt';
import type { ProjectileKind } from '../config/neighbor';

/** Bricks are thrown hard and flat; their speed trail has this many ghost images. */
const BRICK_TRAIL = 4;

/** A piece of junk lobbed in an arc (or, for bricks, fired almost flat). Pure motion; the combat system resolves the landing. */
export class Projectile extends Phaser.GameObjects.Image {
  private t = 0;
  private readonly duration: number;
  private readonly arc: number;
  private readonly spin: number;
  private readonly glow: Phaser.GameObjects.Image | null;
  private readonly trail: Phaser.GameObjects.Image[] = [];
  private readonly trailPos: Phaser.Math.Vector2[] = [];

  private readonly from: Phaser.Math.Vector2;
  readonly to: Phaser.Math.Vector2;
  readonly kind: ProjectileKind;
  readonly damage: number;

  constructor(scene: Phaser.Scene, from: Phaser.Math.Vector2, to: Phaser.Math.Vector2, kind: ProjectileKind, damage: number) {
    super(scene, from.x, from.y, projectileKey(kind));
    this.from = from;
    this.to = to;
    this.kind = kind;
    this.damage = damage;
    const dist = Phaser.Math.Distance.BetweenPoints(from, to);
    const hard = kind === 'brick';
    this.duration = hard ? Phaser.Math.Clamp(dist / 1900, 0.18, 0.4) : Phaser.Math.Clamp(dist / 900, 0.45, 1.0);
    this.arc = hard ? 10 + dist * 0.04 : 90 + dist * 0.18;
    this.spin = kind === 'fireball' ? 0 : hard ? Phaser.Math.FloatBetween(-9, -6) : Phaser.Math.FloatBetween(-14, -8);
    if (hard) {
      for (let i = 0; i < BRICK_TRAIL; i++) {
        this.trail.push(scene.add.image(from.x, from.y, projectileKey(kind)).setScale(artScale(1.1 - i * 0.12)).setAlpha(0.35 - i * 0.07).setTintMode(Phaser.TintModes.FILL).setTint(0xffd0b0).setDepth(2498));
      }
    }
    this.setScale(artScale(1.1)).setDepth(2500);
    if (kind === 'fireball') this.setBlendMode(Phaser.BlendModes.ADD);
    this.glow = kind === 'fireball' ? scene.add.image(from.x, from.y, 'fx-glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xff5a00).setScale(0.9).setDepth(2499) : null;
    scene.add.existing(this);
  }

  /** Returns true when it lands. */
  step(dt: number): boolean {
    this.t = Math.min(1, this.t + dt / this.duration);
    const k = this.t;
    this.x = Phaser.Math.Linear(this.from.x, this.to.x, k);
    this.y = Phaser.Math.Linear(this.from.y, this.to.y, k) - Math.sin(k * Math.PI) * this.arc;
    this.rotation += this.spin * dt;
    this.glow?.setPosition(this.x, this.y);
    if (this.trail.length) {
      this.trailPos.unshift(new Phaser.Math.Vector2(this.x, this.y));
      if (this.trailPos.length > BRICK_TRAIL * 2) this.trailPos.length = BRICK_TRAIL * 2;
      this.trail.forEach((g, i) => {
        const p = this.trailPos[Math.min(this.trailPos.length - 1, (i + 1) * 2 - 1)];
        g.setPosition(p.x, p.y).setRotation(this.rotation);
      });
    }
    return this.t >= 1;
  }

  override destroy(fromScene?: boolean): void {
    this.glow?.destroy();
    for (const g of this.trail) g.destroy();
    super.destroy(fromScene);
  }
}
