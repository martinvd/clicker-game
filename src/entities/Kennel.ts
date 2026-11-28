import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { FX } from '../art/fxArt';
import { KENNEL_ORIGIN, SCENERY } from '../art/sceneryArt';

/**
 * A dog house. It charges up on a cooldown (shown as a ring at its base) and releases a litter
 * of dogs through the door when ready. The BattleScene decides what a release spawns.
 */
export class Kennel extends Phaser.GameObjects.Container {
  private charge = 0;
  private readonly house: Phaser.GameObjects.Image;
  private readonly doorGlow: Phaser.GameObjects.Image;
  private readonly ring: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, x: number, y: number, index: number) {
    super(scene, x, y);
    const shadow = scene.add.ellipse(0, 0, 150, 28, 0x000000, 0.3);
    this.ring = scene.add.graphics();
    this.house = scene.add
      .image(0, 0, SCENERY.kennel)
      .setOrigin(KENNEL_ORIGIN.ox / KENNEL_ORIGIN.w, KENNEL_ORIGIN.oy / KENNEL_ORIGIN.h)
      .setScale(artScale());
    this.doorGlow = scene.add.image(0, -28, FX.glow).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffc46b).setAlpha(0).setScale(0.8);
    this.add([shadow, this.ring, this.house, this.doorGlow]);
    this.setDepth(y - 30);
    // Stagger kennels so they do not all fire on the same frame.
    this.charge = index * 0.23;
    scene.add.existing(this);
  }

  get doorX(): number {
    return this.x + 4;
  }

  get doorY(): number {
    return this.y - 4;
  }

  /** Advance the cooldown. Returns true when it is time to release a litter. */
  tick(dtMs: number, cooldownMs: number, canRelease: boolean): boolean {
    if (this.charge < 1) this.charge = Math.min(1, this.charge + dtMs / cooldownMs);
    this.drawRing();
    // Anticipation: the door starts glowing as the litter gets ready.
    this.doorGlow.alpha = Math.max(0, (this.charge - 0.75) * 2.4) * (0.75 + Math.sin(this.scene.time.now / 60) * 0.25);
    if (this.charge >= 1 && canRelease) {
      this.charge = 0;
      return true;
    }
    return false;
  }

  /** The squash-and-stretch kick when dogs burst out. */
  playRelease(): void {
    this.scene.tweens.killTweensOf(this.house);
    this.house.setScale(artScale(1.12), artScale(0.86));
    this.scene.tweens.add({ targets: this.house, scaleX: artScale(), scaleY: artScale(), duration: 380, ease: 'Elastic.easeOut' });
    this.doorGlow.setAlpha(1).setScale(1.4);
    this.scene.tweens.add({ targets: this.doorGlow, alpha: 0, scale: 0.8, duration: 300 });
  }

  /** Drop in from above when a new kennel is bought. */
  playBuild(onLand: () => void): void {
    this.house.y = -500;
    this.setAlpha(0);
    this.scene.tweens.add({ targets: this, alpha: 1, duration: 150 });
    this.scene.tweens.add({ targets: this.house, y: 0, duration: 520, ease: 'Bounce.easeOut', onComplete: onLand });
  }

  /** A cooldown bar under the house that turns gold when the litter is ready. */
  private drawRing(): void {
    const g = this.ring;
    const w = 96;
    const ready = this.charge >= 1;
    g.clear();
    g.fillStyle(0x000000, 0.45);
    g.fillRoundedRect(-w / 2 - 3, 10, w + 6, 11, 5);
    g.fillStyle(ready ? 0xffe066 : 0x7ee081, 1);
    g.fillRoundedRect(-w / 2, 12.5, Math.max(6, w * this.charge), 6, 3);
    g.fillStyle(0xffffff, 0.35);
    g.fillRect(-w / 2 + 3, 13, Math.max(0, w * this.charge - 6), 2);
  }
}
