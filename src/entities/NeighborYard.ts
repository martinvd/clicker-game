import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { sfx } from '../audio/Sfx';
import { SHED_DOORWAY, SHED_SIZE, YARD } from '../art/yardArt';
import { LAWN } from '../config/layout';
import { DEPTH, type Effects } from '../fx/Effects';

/** The boarded-up window of his house (see sceneryArt): she peeks out from behind the planks. */
const WINDOW_SILL = { x: 1498, y: LAWN.top - 70 };
const BBQ_POS = { x: 1528, y: LAWN.top + 160 };
/** Garden shed at the right edge, clear of the window where his wife appears. */
const SHED_POS = { x: 1540, y: LAWN.top + 108 };
const RATTLE_WORDS = ['KLANG!', 'BONK!', 'RAMMEL!', 'KLETTER!'];

/**
 * The neighbor's yard: his wife in the window and his barbecue. These stay put between levels;
 * the neighbor uses them to get health back.
 */
export class NeighborYard {
  readonly bbqGrill = { x: BBQ_POS.x, y: BBQ_POS.y - 72 };
  /** Where a delivered pizza box goes: on the grass right next to the barbecue. */
  readonly pizzaSpot = { x: BBQ_POS.x - 92, y: BBQ_POS.y - 30 };
  private readonly scene: Phaser.Scene;
  private readonly fx: Effects;
  private readonly wife: Phaser.GameObjects.Image;
  private wifeBusy = false;
  private smokeTimer = 0;
  private flareMs = 0;
  private readonly shed: Phaser.GameObjects.Image;
  private readonly shedDoor: Phaser.GameObjects.Image;
  private rattleMs = 0;
  private rattleTextTimer = 0;
  private wind = 0;

  constructor(scene: Phaser.Scene, fx: Effects) {
    this.scene = scene;
    this.fx = fx;
    // Between the house (backdrop + 3) and the lawn (backdrop + 5).
    this.wife = scene.add.image(WINDOW_SILL.x, WINDOW_SILL.y, YARD.wife).setOrigin(0.5, 1).setScale(artScale(0.85), 0).setDepth(DEPTH.backdrop + 4.5).setVisible(false);
    scene.add.ellipse(BBQ_POS.x, BBQ_POS.y + 2, 90, 16, 0x000000, 0.35).setDepth(BBQ_POS.y - 1);
    this.shed = scene.add.image(SHED_POS.x, SHED_POS.y, YARD.shed).setOrigin(0, 1).setDepth(SHED_POS.y);
    this.shedDoor = scene.add
      .image(SHED_POS.x + SHED_DOORWAY.x, SHED_POS.y - SHED_SIZE.h + SHED_DOORWAY.y, YARD.shedDoor)
      .setOrigin(0, 0)
      .setDepth(SHED_POS.y + 0.5);
    scene.add.image(BBQ_POS.x, BBQ_POS.y, YARD.bbq).setOrigin(0.5, 1).setScale(artScale(0.95)).setDepth(BBQ_POS.y);
  }

  /** Where he stands to step into the shed. */
  get shedDoorway(): { x: number; y: number } {
    return { x: SHED_POS.x + SHED_DOORWAY.x + SHED_DOORWAY.w / 2, y: SHED_POS.y - 4 };
  }

  openShed(): void {
    sfx.shedDoor(this.shedDoorway.x, false);
    this.scene.tweens.add({ targets: this.shedDoor, scaleX: -0.75, duration: 220, ease: 'Back.easeOut' });
  }

  closeShed(): void {
    this.scene.tweens.add({ targets: this.shedDoor, scaleX: 1, duration: 200, ease: 'Quad.easeIn', onComplete: () => {
      this.fx.dust(this.shedDoorway.x, this.shedDoorway.y, 6);
      sfx.shedDoor(this.shedDoorway.x, true);
    } });
  }

  /** He is rummaging around inside: the shed shakes and things clatter. */
  rattleShed(ms: number): void {
    this.rattleMs = ms;
    this.rattleTextTimer = 0;
  }

  get wifeAvailable(): boolean {
    return !this.wifeBusy;
  }

  /** She pops up in the window, waves, and throws. `onThrow` gets the point the kit leaves her hand. */
  callWife(onThrow: (x: number, y: number) => void): void {
    if (this.wifeBusy) return;
    this.wifeBusy = true;
    const w = this.wife.setVisible(true).setRotation(0);
    const full = artScale(0.85);
    this.fx.floatText(WINDOW_SILL.x - 30, WINDOW_SILL.y - 110, 'HIER, SCHAT!', '#ff8fc7', 26, true);
    sfx.window(WINDOW_SILL.x);
    this.scene.tweens.chain({
      targets: w,
      tweens: [
        { scaleY: full, duration: 280, ease: 'Back.easeOut' },
        { rotation: 0.12, duration: 160, yoyo: true, repeat: 1, ease: 'Sine.easeInOut' },
        {
          rotation: -0.35,
          duration: 140,
          ease: 'Quad.easeIn',
          onComplete: () => onThrow(WINDOW_SILL.x - 6, WINDOW_SILL.y - 70),
        },
        { rotation: 0, duration: 200, delay: 350 },
        {
          scaleY: 0,
          duration: 220,
          ease: 'Quad.easeIn',
          onComplete: () => {
            w.setVisible(false);
            this.wifeBusy = false;
          },
        },
      ],
    });
  }

  /** Her mouth, for the speech balloon when she calls out of the window. */
  readonly wifeMouth = { x: WINDOW_SILL.x - 2, y: WINDOW_SILL.y - 34 };

  /** She pops up in the window to call out to him, stays `ms`, and ducks back in. */
  wifePeek(ms: number): void {
    if (this.wifeBusy) return;
    this.wifeBusy = true;
    const w = this.wife.setVisible(true).setRotation(0);
    sfx.window(WINDOW_SILL.x);
    this.scene.tweens.chain({
      targets: w,
      tweens: [
        { scaleY: artScale(0.85), duration: 280, ease: 'Back.easeOut' },
        // Leaning out, hands on the sill.
        { rotation: -0.08, duration: 240, yoyo: true, repeat: Math.max(0, Math.round(ms / 480) - 1), ease: 'Sine.easeInOut' },
        {
          scaleY: 0,
          duration: 220,
          ease: 'Quad.easeIn',
          onComplete: () => {
            w.setVisible(false);
            this.wifeBusy = false;
          },
        },
      ],
    });
  }

  /** Flames leap up when he grabs a sausage. */
  flareGrill(): void {
    this.flareMs = 900;
    this.fx.flameBurst(this.bbqGrill.x, this.bbqGrill.y, 12);
    this.fx.bbqSmoke(this.bbqGrill.x, this.bbqGrill.y - 10, 4, this.wind);
  }

  /** `wind` is the WorldClock's wind (-1..1): it carries the barbecue smoke. */
  update(dtMs: number, wind = 0): void {
    this.wind = wind;
    if (this.rattleMs > 0) {
      this.rattleMs -= dtMs;
      const shake = this.rattleMs > 0 ? (Math.random() - 0.5) * 5 : 0;
      this.shed.x = SHED_POS.x + shake;
      this.shedDoor.x = SHED_POS.x + SHED_DOORWAY.x + shake;
      this.rattleTextTimer -= dtMs;
      if (this.rattleMs > 0 && Math.random() < dtMs / 110) sfx.rummage(SHED_POS.x + 40);
      if (this.rattleMs > 0 && this.rattleTextTimer <= 0) {
        this.rattleTextTimer = 380;
        const word = RATTLE_WORDS[Math.floor(Math.random() * RATTLE_WORDS.length)];
        this.fx.floatText(SHED_POS.x + 40 + Phaser.Math.Between(-20, 30), SHED_POS.y - SHED_SIZE.h + 40, word, '#ffe066', 24, true);
        this.fx.dust(SHED_POS.x + Phaser.Math.Between(10, 70), SHED_POS.y - Phaser.Math.Between(0, 40), 2);
      }
    }
    this.smokeTimer -= dtMs;
    if (this.flareMs > 0) this.flareMs -= dtMs;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = this.flareMs > 0 ? 70 : 200;
      this.fx.bbqSmoke(this.bbqGrill.x + Phaser.Math.Between(-20, 20), this.bbqGrill.y - 6, 1, wind);
      if (this.flareMs > 0) this.fx.flameBurst(this.bbqGrill.x + Phaser.Math.Between(-25, 25), this.bbqGrill.y, 2);
      else if (Math.random() < 0.3) this.fx.embers(this.bbqGrill.x + Phaser.Math.Between(-25, 25), this.bbqGrill.y, 1);
    }
  }
}
