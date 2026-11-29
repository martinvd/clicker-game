import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { HUD_HEIGHT } from '../config/layout';
import type { GameState } from '../core/GameState';
import { COLORS, UI_FONT } from './theme';

const W = 270;
const H = 44;

/**
 * A glowing button under the clock that shows up once you can move house, so the option
 * is not hidden away in the menu. Clicking it asks straight away.
 */
export class MoveButton {
  private readonly scene: Phaser.Scene;
  private readonly state: GameState;
  private readonly container: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private hover = false;
  private shownBoxes = -1;

  constructor(scene: Phaser.Scene, state: GameState, onClick: () => void) {
    this.scene = scene;
    this.state = state;
    const x = 14;
    const y = HUD_HEIGHT + (state.boxes > 0 ? 96 : 72);
    this.bg = scene.add.graphics();
    this.label = scene.add.text(W / 2, H / 2, '', { fontFamily: UI_FONT, fontSize: '17px', color: COLORS.text }).setOrigin(0.5).setStroke(COLORS.outline, 5);
    const hit = scene.add.zone(W / 2, H / 2, W, H).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => (this.hover = true));
    hit.on('pointerout', () => (this.hover = false));
    hit.on('pointerdown', () => {
      sfx.click();
      onClick();
    });
    this.container = scene.add.container(x, y, [this.bg, this.label, hit]).setVisible(false);
  }

  update(): void {
    const can = this.state.canMove;
    if (can && !this.container.visible) {
      // Pop in the first time it shows.
      this.container.setVisible(true).setScale(0.4).setAlpha(0);
      this.scene.tweens.add({ targets: this.container, scale: 1, alpha: 1, duration: 320, ease: 'Back.easeOut' });
    }
    if (!can) {
      this.container.setVisible(false);
      return;
    }
    const boxes = this.state.boxesForMove;
    if (boxes !== this.shownBoxes) {
      this.shownBoxes = boxes;
      this.label.setText(`VERHUIZEN · +${boxes} DOZEN`);
    }
    const pulse = 0.5 + 0.5 * Math.sin(this.scene.time.now / 260);
    const g = this.bg;
    g.clear();
    g.fillStyle(0x8cff7a, 0.12 + 0.18 * pulse);
    g.fillRoundedRect(-5, -5, W + 10, H + 10, 16);
    g.fillStyle(this.hover ? 0x3a8a2c : 0x2f7a22, 1);
    g.fillRoundedRect(0, 0, W, H, 12);
    g.fillStyle(0xffffff, 0.12);
    g.fillRoundedRect(4, 4, W - 8, H / 2 - 4, 8);
    g.lineStyle(2, 0x8cff7a, 0.55 + 0.45 * pulse);
    g.strokeRoundedRect(0, 0, W, H, 12);
  }
}
