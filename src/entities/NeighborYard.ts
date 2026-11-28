import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { YARD } from '../art/yardArt';
import { LAWN } from '../config/layout';
import { DEPTH, type Effects } from '../fx/Effects';

/** The boarded-up window of his house (see sceneryArt): she peeks out from behind the planks. */
const WINDOW_SILL = { x: 1498, y: LAWN.top - 70 };
const BBQ_POS = { x: 1528, y: LAWN.top + 160 };

/**
 * The neighbor's yard: his wife in the window and his barbecue. These stay put between levels;
 * the neighbor uses them to get health back.
 */
export class NeighborYard {
  readonly bbqGrill = { x: BBQ_POS.x, y: BBQ_POS.y - 72 };
  private readonly scene: Phaser.Scene;
  private readonly fx: Effects;
  private readonly wife: Phaser.GameObjects.Image;
  private wifeBusy = false;
  private smokeTimer = 0;
  private flareMs = 0;

  constructor(scene: Phaser.Scene, fx: Effects) {
    this.scene = scene;
    this.fx = fx;
    // Between the house (backdrop + 3) and the lawn (backdrop + 5).
    this.wife = scene.add.image(WINDOW_SILL.x, WINDOW_SILL.y, YARD.wife).setOrigin(0.5, 1).setScale(artScale(0.85), 0).setDepth(DEPTH.backdrop + 4.5).setVisible(false);
    scene.add.ellipse(BBQ_POS.x, BBQ_POS.y + 2, 90, 16, 0x000000, 0.35).setDepth(BBQ_POS.y - 1);
    scene.add.image(BBQ_POS.x, BBQ_POS.y, YARD.bbq).setOrigin(0.5, 1).setScale(artScale(0.95)).setDepth(BBQ_POS.y);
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

  /** Flames leap up when he grabs a sausage. */
  flareGrill(): void {
    this.flareMs = 900;
    this.fx.flameBurst(this.bbqGrill.x, this.bbqGrill.y, 12);
    this.fx.bbqSmoke(this.bbqGrill.x, this.bbqGrill.y - 10, 4);
  }

  update(dtMs: number): void {
    this.smokeTimer -= dtMs;
    if (this.flareMs > 0) this.flareMs -= dtMs;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = this.flareMs > 0 ? 70 : 420;
      this.fx.bbqSmoke(this.bbqGrill.x + Phaser.Math.Between(-20, 20), this.bbqGrill.y - 6, 1);
      if (this.flareMs > 0) this.fx.flameBurst(this.bbqGrill.x + Phaser.Math.Between(-25, 25), this.bbqGrill.y, 2);
      else if (Math.random() < 0.3) this.fx.embers(this.bbqGrill.x + Phaser.Math.Between(-25, 25), this.bbqGrill.y, 1);
    }
  }
}
