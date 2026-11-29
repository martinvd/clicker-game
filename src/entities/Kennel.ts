import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { FX } from '../art/fxArt';
import { formatNumber as formatBones } from '../core/format';
import { KENNEL_ORIGIN, SCENERY } from '../art/sceneryArt';
import { DEPTH, FONT } from '../fx/Effects';

/** Below this the kennel counts as good as new: no wear bar, nothing to repair. */
export const WEAR_VISIBLE = 0.05;
/** Condition levels at which a short reminder pops up above the kennel, once each. */
const HINT_AT = [0.2, 0.08];
const CREAK_WORDS = ['KRAAK!', 'KRIEP!', 'KRAK!'];

/**
 * A dog house. It charges up on a cooldown (shown as a ring at its base) and releases a litter
 * of dogs through the door when ready. The BattleScene decides what a release spawns.
 */
export class Kennel extends Phaser.GameObjects.Container {
  /** 0 new .. 1 collapses. */
  wear: number;
  /** Which of the kennel slots in the yard it stands on. */
  readonly slot: number;
  private charge = 0;
  private collapsing = false;
  private hovered = false;
  private creakMs = 2000;
  /** How many of the HINT_AT reminders have been shown since the last repair. */
  private hintsShown = 0;
  private readonly hint: Phaser.GameObjects.Text;
  private readonly house: Phaser.GameObjects.Image;
  private readonly worn1: Phaser.GameObjects.Image;
  private readonly worn2: Phaser.GameObjects.Image;
  private readonly tip: Phaser.GameObjects.Container;
  private readonly tipText: Phaser.GameObjects.Text;
  private readonly tipHint: Phaser.GameObjects.Text;
  /** Bones it costs to fix this kennel up right now. Set by the scene. */
  private repairCost: (wear: number) => number = () => 0;
  private readonly doorGlow: Phaser.GameObjects.Image;
  private readonly ring: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, x: number, y: number, index: number, slot: number, wear: number) {
    super(scene, x, y);
    this.slot = slot;
    this.wear = wear;
    const shadow = scene.add.ellipse(0, 0, 150, 28, 0x000000, 0.3);
    this.ring = scene.add.graphics();
    this.house = scene.add
      .image(0, 0, SCENERY.kennel)
      .setOrigin(KENNEL_ORIGIN.ox / KENNEL_ORIGIN.w, KENNEL_ORIGIN.oy / KENNEL_ORIGIN.h)
      .setScale(artScale());
    const overlay = (key: string) =>
      scene.add.image(0, 0, key).setOrigin(KENNEL_ORIGIN.ox / KENNEL_ORIGIN.w, KENNEL_ORIGIN.oy / KENNEL_ORIGIN.h).setScale(artScale()).setAlpha(0);
    this.worn1 = overlay(SCENERY.kennelWorn1);
    this.worn2 = overlay(SCENERY.kennelWorn2);
    this.doorGlow = scene.add.image(0, -28, FX.glow).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffc46b).setAlpha(0).setScale(0.8);
    this.add([shadow, this.ring, this.house, this.worn1, this.worn2, this.doorGlow]);
    this.setDepth(y - 30);

    // Hover tooltip: a bone icon, the repair cost and a hint.
    const bg = scene.add.graphics();
    bg.fillStyle(0x1a0a14, 0.92).fillRoundedRect(-120, -30, 240, 60, 12).lineStyle(2, 0xffe066, 0.9).strokeRoundedRect(-120, -30, 240, 60, 12);
    const bone = scene.add.image(-92, -10, FX.bone).setScale(0.42);
    this.tipText = scene.add.text(-70, -10, '', { fontFamily: FONT, fontSize: '18px', color: '#ffe066' }).setOrigin(0, 0.5);
    this.tipHint = scene.add.text(0, 14, '', { fontFamily: FONT, fontSize: '12px', color: '#ffffff' }).setOrigin(0.5);
    this.hint = scene.add
      .text(x, y - 150, 'Bijna kapot · klik om op te knappen', { fontFamily: FONT, fontSize: '14px', color: '#ffe9c2' })
      .setOrigin(0.5)
      .setStroke('#1a0a14', 4)
      .setDepth(DEPTH.text - 2)
      .setAlpha(0);
    this.tip = scene.add.container(x, y - 168, [bg, bone, this.tipText, this.tipHint]).setDepth(DEPTH.text - 1).setVisible(false);
    this.house.setInteractive({ useHandCursor: true });
    this.house.on('pointerover', () => (this.hovered = true));
    this.house.on('pointerout', () => (this.hovered = false));
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.tip.destroy();
      this.hint.destroy();
    });
    this.showWear();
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

  setRepairCost(fn: (wear: number) => number): void {
    this.repairCost = fn;
  }

  /** Called when the player clicks the kennel. */
  onClick(fn: (k: Kennel) => void): void {
    this.house.on('pointerdown', () => {
      if (!this.collapsing) fn(this);
    });
  }

  get needsRepair(): boolean {
    return this.wear >= WEAR_VISIBLE && !this.collapsing;
  }

  /**
   * Wear down a little. Returns true once it is completely worn and collapses.
   * `fullMs` is how long a kennel lasts from new without repairs.
   */
  wearOut(dtMs: number, fullMs: number): boolean {
    if (this.collapsing) return false;
    this.wear = Math.min(1, this.wear + dtMs / fullMs);
    // Nearly broken: a short, quiet reminder, once at each threshold.
    if (this.hintsShown < HINT_AT.length && 1 - this.wear <= HINT_AT[this.hintsShown]) {
      this.hintsShown++;
      this.showHint();
    }
    // Badly worn: it creaks and wobbles now and then, as a warning.
    if (this.wear > 0.75) {
      this.creakMs -= dtMs;
      if (this.creakMs <= 0) {
        this.creakMs = Phaser.Math.Between(1500, 3000) * (1.4 - this.wear);
        this.wobble();
        this.emit('creak', CREAK_WORDS[Phaser.Math.Between(0, CREAK_WORDS.length - 1)]);
      }
    }
    return this.wear >= 1;
  }

  private showHint(): void {
    const h = this.hint;
    this.scene.tweens.killTweensOf(h);
    h.setAlpha(0).setY(this.y - 140);
    this.scene.tweens.add({ targets: h, alpha: 0.9, y: this.y - 150, duration: 300, ease: 'Quad.easeOut' });
    this.scene.tweens.add({ targets: h, alpha: 0, delay: 2600, duration: 500 });
  }

  /** Fixed up: good as new. */
  repair(): void {
    this.wear = 0;
    this.hintsShown = 0;
    this.scene.tweens.killTweensOf(this.hint);
    this.hint.setAlpha(0);
    this.showWear();
    const parts = [this.house, this.worn1, this.worn2];
    this.scene.tweens.killTweensOf(parts);
    for (const p of parts) p.setScale(artScale(1.1), artScale(0.9)).setRotation(0);
    this.scene.tweens.add({ targets: parts, scaleX: artScale(), scaleY: artScale(), duration: 420, ease: 'Elastic.easeOut' });
  }

  /** Falls apart and disappears. */
  collapse(onDone: () => void): void {
    this.collapsing = true;
    this.hovered = false;
    this.tip.setVisible(false);
    this.hint.setAlpha(0);
    this.house.disableInteractive();
    this.ring.setVisible(false);
    this.doorGlow.setVisible(false);
    const parts = [this.house, this.worn1, this.worn2];
    this.scene.tweens.killTweensOf(parts);
    this.scene.tweens.add({
      targets: parts,
      rotation: 0.6,
      scaleY: artScale(0.25),
      scaleX: artScale(1.2),
      duration: 650,
      ease: 'Bounce.easeOut',
    });
    this.scene.tweens.add({ targets: this, alpha: 0, delay: 900, duration: 500, onComplete: onDone });
  }

  private wobble(): void {
    const parts = [this.house, this.worn1, this.worn2];
    const base = this.tilt;
    this.scene.tweens.add({ targets: parts, rotation: base + 0.06, duration: 70, yoyo: true, repeat: 2, onComplete: () => this.showWear() });
  }

  private get tilt(): number {
    return -Math.max(0, this.wear - 0.3) * 0.14;
  }

  /** Overlays, tint and lean follow the wear; the tooltip follows the cost. */
  private showWear(): void {
    const w = this.wear;
    this.worn1.setAlpha(Phaser.Math.Clamp((w - 0.15) / 0.25, 0, 1));
    this.worn2.setAlpha(Phaser.Math.Clamp((w - 0.55) / 0.25, 0, 1));
    const fade = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0xffffff),
      Phaser.Display.Color.ValueToColor(0x9c8a7a),
      100,
      Math.round(w * 100),
    );
    this.house.setTint(Phaser.Display.Color.GetColor(fade.r, fade.g, fade.b));
    if (!this.scene.tweens.isTweening(this.house)) for (const p of [this.house, this.worn1, this.worn2]) p.rotation = this.tilt;
    const show = this.hovered && this.needsRepair;
    this.tip.setVisible(show);
    if (show) {
      this.tipText.setText(`${formatBones(this.repairCost(w))} · OPKNAPPEN`);
      this.tipHint.setText(`Klik om te repareren · ${Math.round(w * 100)}% versleten`);
    }
  }

  /** Advance the cooldown. Returns true when it is time to release a litter. */
  tick(dtMs: number, cooldownMs: number, canRelease: boolean): boolean {
    if (this.charge < 1) this.charge = Math.min(1, this.charge + dtMs / cooldownMs);
    this.drawRing();
    this.showWear();
    this.breathe();
    // Anticipation: the door starts glowing as the litter gets ready.
    this.doorGlow.alpha = Math.max(0, (this.charge - 0.75) * 2.4) * (0.75 + Math.sin(this.scene.time.now / 60) * 0.25);
    if (this.charge >= 1 && canRelease) {
      this.charge = 0;
      return true;
    }
    return false;
  }

  /**
   * Alive while it waits: a slow, soft swell, and as the litter gets ready it bulges and
   * rattles more and more, as if the dogs inside can't wait to get out.
   */
  private breathe(): void {
    if (this.collapsing) return;
    const parts = [this.house, this.worn1, this.worn2];
    if (this.scene.tweens.isTweening(this.house)) return;
    const now = this.scene.time.now / 1000;
    const eager = Math.max(0, (this.charge - 0.7) / 0.3) ** 2;
    const swell = Math.sin(now * 2.2 + this.slot) * 0.012 + eager * (0.03 + Math.sin(now * 19) * 0.025);
    const rattle = eager * (Math.sin(now * 31) * 0.6 + Math.sin(now * 47) * 0.4) * 0.03;
    for (const p of parts) {
      p.setScale(artScale(1 - swell * 0.6), artScale(1 + swell));
      p.rotation = this.tilt + rattle;
    }
  }

  /** The squash-and-stretch kick when dogs burst out. */
  playRelease(): void {
    if (this.collapsing) return;
    const parts = [this.house, this.worn1, this.worn2];
    this.scene.tweens.killTweensOf(parts);
    for (const p of parts) p.setScale(artScale(1.16), artScale(0.82)).setRotation(this.tilt);
    this.scene.tweens.add({ targets: parts, scaleX: artScale(), scaleY: artScale(), duration: 520, ease: 'Elastic.easeOut', easeParams: [1.2, 0.35] });
    this.doorGlow.setAlpha(1).setScale(1.4);
    this.scene.tweens.add({ targets: this.doorGlow, alpha: 0, scale: 0.8, duration: 300 });
  }

  /** Drop in from above when a new kennel is bought. */
  playBuild(onLand: () => void): void {
    const parts = [this.house, this.worn1, this.worn2];
    for (const p of parts) p.y = -500;
    this.setAlpha(0);
    this.scene.tweens.add({ targets: this, alpha: 1, duration: 150 });
    this.scene.tweens.add({
      targets: parts,
      y: 0,
      duration: 420,
      ease: 'Quad.easeIn',
      onComplete: () => {
        // Thud: squash flat, then spring back up.
        for (const p of parts) p.setScale(artScale(1.25), artScale(0.7));
        this.scene.tweens.add({ targets: parts, scaleX: artScale(), scaleY: artScale(), duration: 600, ease: 'Elastic.easeOut', easeParams: [1.1, 0.4] });
        onLand();
      },
    });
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
    // Condition (gesteldheid): a second bar that starts full at 100% and drains as the kennel wears out,
    // from yellow through orange to red.
    const condition = 1 - this.wear;
    const color = condition > 0.5 ? 0xffd23f : condition > 0.2 ? 0xff8a2a : 0xff3d3d;
    const blink = condition <= 0.2 && Math.floor(this.scene.time.now / 250) % 2 === 0;
    g.fillStyle(0x000000, 0.45);
    g.fillRoundedRect(-w / 2 - 3, 23, w + 6, 9, 4);
    if (condition > 0) {
      g.fillStyle(blink ? 0xffffff : color, 1);
      g.fillRoundedRect(-w / 2, 25, Math.max(4, w * condition), 5, 2);
    }
  }
}
