import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { artScale } from '../art/canvas';
import { PIZZA_CENTER, SLICE_ORIGIN, YARD } from '../art/yardArt';
import type { BattleContext } from '../systems/BattleContext';
import type { Dog } from './Dog';

const WALK_SPEED = 260;
/** He walks in from beyond the right edge of the screen, and back out there. */
const OFFSCREEN_X = 1720;
const DROP_MS = 650;
/** A dog this close to the box for this long snatches a slice. */
const STEAL_RANGE = { x: 70, y: 45 };
const STEAL_MS = 400;
/** Every so often a dog sneaks over to the box to try its luck. */
const RAID_MS = { min: 3500, max: 6500 };
const BOX_SCALE = 1.25;
const SLICE_SCALE = 1.4;

type CourierState = 'arriving' | 'dropping' | 'leaving' | 'gone';

/**
 * A pizza courier walks into the neighbor's yard and puts an open pizza box down in front of him.
 * The neighbor eats it slice by slice; dogs can run up and snatch a slice.
 */
export class PizzaDelivery {
  private readonly scene: Phaser.Scene;
  private readonly courier: Phaser.GameObjects.Container;
  private readonly courierBody: Phaser.GameObjects.Image;
  private readonly carriedBox: Phaser.GameObjects.Image;
  private box: Phaser.GameObjects.Image | null = null;
  private slices: Phaser.GameObjects.Image[] = [];
  private readonly sliceLayer: Phaser.GameObjects.Container;
  private courierState: CourierState = 'arriving';
  private stateMs = 0;
  private walkT = 0;
  private stealMs = 0;
  private raidMs = Phaser.Math.Between(RAID_MS.min, RAID_MS.max);
  private raider: Dog | null = null;
  /** The dog `stealMs` is counting for. */
  private stealer: Dog | null = null;
  private fadeMs = -1;
  readonly spot: Phaser.Math.Vector2;

  constructor(scene: Phaser.Scene, spot: Phaser.Math.Vector2, sliceCount: number) {
    this.scene = scene;
    this.spot = spot;
    const walkY = spot.y + 26;
    const body = (this.courierBody = scene.add.image(0, 0, YARD.courier).setOrigin(0.5, 1).setScale(artScale(1.6)));
    this.carriedBox = scene.add.image(-40, -100, YARD.pizzaBoxClosed).setScale(artScale(1.6));
    this.courier = scene.add.container(OFFSCREEN_X, walkY, [body, this.carriedBox]).setDepth(walkY);
    this.sliceLayer = scene.add.container(0, 0).setVisible(false);
    for (let i = 0; i < sliceCount; i++) {
      this.slices.push(
        scene.add.image(0, 0, YARD.slice).setOrigin(SLICE_ORIGIN.x, SLICE_ORIGIN.y).setScale(artScale(SLICE_SCALE)).setRotation((i / sliceCount) * Math.PI * 2),
      );
    }
    this.sliceLayer.add(this.slices);
  }

  /** The box is on the lawn and there is pizza left. */
  get ready(): boolean {
    return this.box !== null && this.slices.length > 0 && this.fadeMs < 0;
  }

  /** Nothing left to do: the courier has gone and the box is empty and faded away. */
  get done(): boolean {
    return this.courierState === 'gone' && this.box === null && this.slices.length === 0;
  }

  /** Take one slice out of the box. The caller owns the returned image. */
  takeSlice(): Phaser.GameObjects.Image | null {
    const slice = this.slices.pop();
    if (!slice) return null;
    const world = this.sliceWorld(slice);
    this.sliceLayer.remove(slice);
    slice.setPosition(world.x, world.y).setScale(artScale(SLICE_SCALE)).setRotation(0).setDepth(this.spot.y + 1);
    if (this.slices.length === 0) this.fadeMs = 900;
    return slice;
  }

  /**
   * Move the courier and look for slice thieves.
   * Returns a dog that just snatched a slice (now running off with it), if any.
   */
  update(dtMs: number, ctx: BattleContext, munchMs: number): Dog | null {
    this.updateCourier(dtMs, ctx);
    if (this.fadeMs >= 0 && this.box) {
      this.fadeMs -= dtMs;
      this.box.setAlpha(Math.max(0, Math.min(1, this.fadeMs / 500)));
      if (this.fadeMs <= 0) {
        this.box.destroy();
        this.box = null;
      }
    }
    if (!this.ready) {
      // Nothing left to grab: call off a dog still on its way to the box.
      this.raider?.cancelLure(ctx);
      this.raider = null;
      return null;
    }
    this.sendRaider(dtMs, ctx);
    const near = (d: Dog) => Math.abs(d.x - this.spot.x) < STEAL_RANGE.x && Math.abs(d.y - this.spot.y) < STEAL_RANGE.y;
    const thief = ctx.dogs.find((d) => d.alive && (d === this.raider || !d.isLured) && near(d));
    // Each dog has to stay by the box on its own: another dog's time there doesn't count.
    if (thief && thief !== this.stealer) {
      this.stealer = thief;
      this.stealMs = 0;
    }
    this.stealMs = thief ? this.stealMs + dtMs : Math.max(0, this.stealMs - dtMs);
    if (!thief || this.stealMs < STEAL_MS) return null;
    this.stealMs = 0;
    if (thief === this.raider) this.raider = null;
    const slice = this.takeSlice();
    if (!slice) return null;
    ctx.fx.floatText(this.spot.x, this.spot.y - 60, 'GEJAT!', '#ffe066', 30, true);
    sfx.bark(this.spot.x, 2);
    ctx.fx.sparkle(this.spot.x, this.spot.y - 14, 0xffe066, 8);
    // Off it goes with the slice, to eat it halfway across the lawn.
    thief.lureTo(Phaser.Math.Between(620, 820), thief.y + Phaser.Math.Between(-20, 20), munchMs, slice.setScale(artScale(1.2)));
    return thief;
  }

  /** Now and then one of the dogs runs over to the box by the barbecue. */
  private sendRaider(dtMs: number, ctx: BattleContext): void {
    if (this.raider && (!this.raider.alive || !this.raider.isLured)) this.raider = null;
    if (this.raider) return;
    this.raidMs -= dtMs;
    if (this.raidMs > 0) return;
    this.raidMs = Phaser.Math.Between(RAID_MS.min, RAID_MS.max);
    const candidates = ctx.dogs.filter((d) => d.alive && !d.isLured);
    if (candidates.length === 0) return;
    this.raider = Phaser.Utils.Array.GetRandom(candidates);
    // It waits at the box long enough to grab a slice.
    this.raider.lureTo(this.spot.x - 20, this.spot.y + Phaser.Math.Between(-8, 8), STEAL_MS + 600);
  }

  private updateCourier(dtMs: number, ctx: BattleContext): void {
    if (this.courierState === 'gone') return;
    this.stateMs += dtMs;
    const c = this.courier;
    const walking = this.courierState === 'arriving' || this.courierState === 'leaving';
    if (walking) {
      this.walkT += dtMs / 1000;
      const dir = this.courierState === 'arriving' ? -1 : 1;
      c.x += dir * WALK_SPEED * (dtMs / 1000);
      c.scaleX = -dir;
      this.courierBody.y = -Math.abs(Math.sin(this.walkT * 11)) * 6;
      c.rotation = Math.sin(this.walkT * 11) * 0.04;
    }
    if (this.courierState === 'arriving' && c.x <= this.spot.x + 70) {
      this.courierState = 'dropping';
      this.stateMs = 0;
      c.rotation = 0;
      ctx.fx.floatText(c.x, c.y - 200, 'PIZZA!', '#ffb02e', 30, true);
    } else if (this.courierState === 'dropping') {
      // Bend down and put the box on the grass.
      const k = Math.sin(Math.min(1, this.stateMs / DROP_MS) * Math.PI);
      c.rotation = -0.25 * k;
      if (!this.box && this.stateMs >= DROP_MS * 0.5) this.placeBox(ctx);
      if (this.stateMs >= DROP_MS) {
        this.courierState = 'leaving';
        this.stateMs = 0;
        ctx.fx.floatText(c.x, c.y - 200, 'EET SMAKELIJK!', '#ffffff', 22, true);
      }
    } else if (this.courierState === 'leaving' && c.x > OFFSCREEN_X) {
      this.courierState = 'gone';
      c.destroy();
    }
  }

  private placeBox(ctx: BattleContext): void {
    this.carriedBox.setVisible(false);
    const s = artScale(BOX_SCALE);
    this.box = this.scene.add.image(this.spot.x, this.spot.y, YARD.pizzaBox).setOrigin(0.5, 1).setScale(s).setDepth(this.spot.y);
    const top = this.spot.y - this.box.displayHeight;
    // Slices lie flat in the tray: a squashed layer so they read as seen from above.
    this.sliceLayer
      .setPosition(this.spot.x + (PIZZA_CENTER.x - 50) * BOX_SCALE, top + PIZZA_CENTER.y * BOX_SCALE)
      .setScale(1, 0.42)
      .setDepth(this.spot.y + 0.5)
      .setVisible(true);
    ctx.fx.dust(this.spot.x, this.spot.y, 6);
    sfx.boxDrop(this.spot.x);
    this.scene.tweens.add({ targets: this.box, scaleY: { from: s * 0.6, to: s }, duration: 220, ease: 'Back.easeOut' });
  }

  private sliceWorld(slice: Phaser.GameObjects.Image): Phaser.Math.Vector2 {
    // Roughly the middle of the slice, in world space.
    const r = 14 * SLICE_SCALE;
    const a = slice.rotation - Math.PI / 2;
    return new Phaser.Math.Vector2(this.sliceLayer.x + Math.cos(a) * r, this.sliceLayer.y + Math.sin(a) * r * this.sliceLayer.scaleY);
  }

  destroy(): void {
    if (this.courierState !== 'gone') this.courier.destroy();
    this.box?.destroy();
    for (const s of this.slices) s.destroy();
    this.sliceLayer.destroy();
  }
}
