import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { GAME_HEIGHT, GAME_WIDTH } from '../config/layout';
import { BOX_BONUS, MOVE_FROM_LEVEL } from '../config/moving';
import type { GameState } from '../core/GameState';
import { SoundControl } from './SoundControl';
import { BODY_FONT, COLORS, UI_FONT } from './theme';

const PANEL_W = 460;
const ROW_H = 64;

/**
 * The menu button in the top bar and the panel it opens. The battle pauses while it is open.
 * More options go in with `addButton`.
 */
export class GameMenu {
  private readonly scene: Phaser.Scene;
  private readonly overlay: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly hint: Phaser.GameObjects.Text;
  private nextY: number;
  private open = false;
  private confirm: Phaser.GameObjects.Container | null = null;
  private readonly restartConfirm: Phaser.GameObjects.Container;
  private readonly moveConfirm: Phaser.GameObjects.Container;
  private readonly moveBody: Phaser.GameObjects.Text;
  private readonly moveLabel: Phaser.GameObjects.Text;
  private readonly state: GameState;

  constructor(scene: Phaser.Scene, state: GameState, buttonX: number, buttonY: number, onRestart: () => void, onMove: () => void) {
    this.scene = scene;
    this.state = state;
    this.makeMenuButton(buttonX, buttonY);

    this.overlay = scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05020a, 0.7).setOrigin(0).setDepth(900).setVisible(false).setInteractive();
    this.overlay.on('pointerdown', () => this.close());

    this.panel = scene.add.container(GAME_WIDTH / 2 - PANEL_W / 2, 0).setDepth(901).setVisible(false);
    this.bg = scene.add.graphics();
    // Swallow clicks on the panel itself so they don't close it.
    const blocker = scene.add.zone(0, 0, PANEL_W, 10).setOrigin(0).setInteractive();
    const title = scene.add.text(PANEL_W / 2, 40, 'MENU', { fontFamily: UI_FONT, fontSize: '30px', color: COLORS.gold }).setOrigin(0.5).setStroke(COLORS.outline, 7);
    this.hint = scene.add.text(PANEL_W / 2, 0, 'Spel gepauzeerd · ESC om verder te gaan', { fontFamily: BODY_FONT, fontSize: '14px', color: COLORS.dim, fontStyle: 'bold' }).setOrigin(0.5);
    this.panel.add([this.bg, blocker, title, this.hint]);
    this.nextY = 120;

    new SoundControl(scene, this.panel, 36, this.nextY);
    this.nextY += 70;
    this.addButton('VERDER SPELEN', () => this.close());
    this.moveLabel = this.addButton('VERHUIZEN', () => this.state.canMove && this.showConfirm(this.moveConfirm), 0x1c2e1a, 0x8cff7a);
    this.addButton('OPNIEUW BEGINNEN', () => this.showConfirm(this.restartConfirm), 0x3a1020, 0xff8fa8);
    this.restartConfirm = this.buildConfirm(
      'OPNIEUW BEGINNEN?',
      '#ff8fa8',
      0xff5c7a,
      0x3a1020,
      'Al je botten, upgrades, hokken, levels en verhuisdozen\nben je kwijt. Dit kun je niet ongedaan maken.',
      'JA, ALLES WISSEN',
      0x9a1630,
      () => {
        sfx.kennelCollapse(GAME_WIDTH / 2);
        onRestart();
      },
    );
    this.moveConfirm = this.buildConfirm('VERHUIZEN?', '#9dff8a', 0x8cff7a, 0x15301a, '', 'JA, VERHUIZEN!', 0x2f7a22, () => {
      sfx.boxDrop(GAME_WIDTH / 2);
      onMove();
    });
    this.moveBody = this.moveConfirm.list[3] as Phaser.GameObjects.Text;

    scene.input.keyboard?.on('keydown-ESC', () => {
      if (this.confirm) this.hideConfirm();
      else if (this.open) this.close();
      else this.show();
    });
    scene.input.keyboard?.on('keydown-M', () => sfx.toggleMute());
    this.layout();
  }

  /** Add a full-width button to the menu. Returns its label, so it can be changed later. */
  addButton(label: string, onClick: () => void, color: number = COLORS.cardBg, edge = 0xffd23f): Phaser.GameObjects.Text {
    const parts = this.makeButton(36, this.nextY, PANEL_W - 72, label, onClick, color, edge);
    this.panel.add(parts);
    this.nextY += ROW_H;
    this.layout();
    return parts[1] as Phaser.GameObjects.Text;
  }

  /** The move button says what you would get, or from which level it opens up. */
  private refreshMove(): void {
    const s = this.state;
    if (!s.canMove) {
      this.moveLabel.setText(`VERHUIZEN · VANAF NIV ${MOVE_FROM_LEVEL}`).setAlpha(0.55);
      return;
    }
    this.moveLabel.setText(`VERHUIZEN · +${s.boxesForMove} DOZEN`).setAlpha(1);
    const now = Math.round(BOX_BONUS * 100 * s.boxes);
    const after = Math.round(BOX_BONUS * 100 * (s.boxes + s.boxesForMove));
    this.moveBody.setText(
      `Je begint opnieuw bij niveau 1, zonder botten en upgrades.\n` +
        `Je neemt ${s.boxesForMove} verhuisdozen mee (nu ${s.boxes}).\n` +
        `Bonus op bijtkracht, hondenleven en botten:\n+${now}% → +${after}%, voor altijd.`,
    );
  }

  /** A rounded button at local (x = left edge, y = centre). */
  private makeButton(x: number, y: number, w: number, label: string, onClick: () => void, color: number, edge = 0xffd23f): Phaser.GameObjects.GameObject[] {
    const g = this.scene.add.graphics();
    const draw = (hover: boolean) => {
      g.clear();
      g.fillStyle(color, 1);
      g.fillRoundedRect(x, y - 24, w, 48, 10);
      if (hover) {
        g.fillStyle(0xffffff, 0.1);
        g.fillRoundedRect(x, y - 24, w, 48, 10);
      }
      g.lineStyle(2, edge, hover ? 0.95 : 0.4);
      g.strokeRoundedRect(x, y - 24, w, 48, 10);
    };
    draw(false);
    const text = this.scene.add.text(x + w / 2, y, label, { fontFamily: UI_FONT, fontSize: '18px', color: COLORS.text }).setOrigin(0.5).setStroke(COLORS.outline, 5);
    const hit = this.scene.add.zone(x + w / 2, y, w, 48).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => draw(true));
    hit.on('pointerout', () => draw(false));
    hit.on('pointerdown', () => {
      sfx.click();
      onClick();
    });
    return [g, text, hit];
  }

  /** A second panel over the menu that asks before doing something big. */
  private buildConfirm(
    titleText: string,
    titleColor: string,
    edge: number,
    fill: number,
    bodyText: string,
    yesLabel: string,
    yesColor: number,
    onConfirm: () => void,
  ): Phaser.GameObjects.Container {
    const w = 560;
    const h = 290;
    const c = this.scene.add.container(GAME_WIDTH / 2 - w / 2, GAME_HEIGHT / 2 - h / 2).setDepth(903).setVisible(false);
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x000000, 0.55);
    bg.fillRoundedRect(6, 10, w, h, 18);
    bg.fillGradientStyle(fill, fill, 0x12080e, 0x12080e, 1);
    bg.fillRoundedRect(0, 0, w, h, 18);
    bg.lineStyle(3, edge, 0.85);
    bg.strokeRoundedRect(0, 0, w, h, 18);
    const blocker = this.scene.add.zone(0, 0, w, h).setOrigin(0).setInteractive();
    const title = this.scene.add.text(w / 2, 46, titleText, { fontFamily: UI_FONT, fontSize: '28px', color: titleColor }).setOrigin(0.5).setStroke(COLORS.outline, 7);
    const body = this.scene.add
      .text(w / 2, 136, bodyText, { fontFamily: BODY_FONT, fontSize: '17px', color: COLORS.text, fontStyle: 'bold', align: 'center', lineSpacing: 4 })
      .setOrigin(0.5);
    const bw = (w - 36 * 2 - 16) / 2;
    c.add([bg, blocker, title, body]);
    c.add(this.makeButton(36, 236, bw, 'ANNULEREN', () => this.hideConfirm(), COLORS.cardBg));
    c.add(this.makeButton(36 + bw + 16, 236, bw, yesLabel, onConfirm, yesColor, edge));
    return c;
  }

  private showConfirm(c: Phaser.GameObjects.Container): void {
    this.confirm = c;
    this.panel.setVisible(false);
    c.setVisible(true).setAlpha(0);
    this.scene.tweens.add({ targets: c, alpha: 1, duration: 140 });
  }

  private hideConfirm(): void {
    this.confirm?.setVisible(false);
    this.confirm = null;
    if (this.open) this.panel.setVisible(true);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Straight to the moving question, e.g. from the button on the lawn. */
  openMove(): void {
    if (!this.state.canMove) return;
    this.show();
    this.showConfirm(this.moveConfirm);
  }

  show(): void {
    if (this.open) return;
    this.open = true;
    this.refreshMove();
    this.overlay.setVisible(true).setAlpha(0);
    this.panel.setVisible(true).setAlpha(0);
    this.scene.tweens.add({ targets: this.overlay, alpha: 1, duration: 140 });
    this.scene.tweens.add({ targets: this.panel, alpha: 1, duration: 160 });
    if (this.scene.scene.isActive('Battle')) this.scene.scene.pause('Battle');
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.confirm?.setVisible(false);
    this.confirm = null;
    this.overlay.setVisible(false);
    this.panel.setVisible(false);
    if (this.scene.scene.isPaused('Battle')) this.scene.scene.resume('Battle');
  }

  private layout(): void {
    const h = this.nextY + 30;
    this.hint.setY(h - 30);
    const top = (GAME_HEIGHT - h) / 2;
    this.panel.setY(top);
    this.bg.clear();
    this.bg.fillStyle(0x000000, 0.5);
    this.bg.fillRoundedRect(6, 10, PANEL_W, h, 18);
    this.bg.fillGradientStyle(0x2a1a3c, 0x2a1a3c, 0x140a20, 0x140a20, 1);
    this.bg.fillRoundedRect(0, 0, PANEL_W, h, 18);
    this.bg.lineStyle(3, 0xffd23f, 0.7);
    this.bg.strokeRoundedRect(0, 0, PANEL_W, h, 18);
    (this.panel.list[1] as Phaser.GameObjects.Zone).setSize(PANEL_W, h);
  }

  /** The hamburger button in the top bar. */
  private makeMenuButton(x: number, y: number): void {
    const g = this.scene.add.graphics();
    const draw = (hover: boolean) => {
      g.clear();
      g.fillStyle(hover ? 0x3a2552 : 0x1b1028, 0.95);
      g.fillRoundedRect(x - 22, y - 20, 44, 40, 9);
      g.lineStyle(2, 0xffd23f, hover ? 0.9 : 0.45);
      g.strokeRoundedRect(x - 22, y - 20, 44, 40, 9);
      g.fillStyle(0xfff7ea, 1);
      for (let i = -1; i <= 1; i++) g.fillRoundedRect(x - 11, y - 2 + i * 8, 22, 4, 2);
    };
    draw(false);
    const hit = this.scene.add.zone(x, y, 44, 40).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => draw(true));
    hit.on('pointerout', () => draw(false));
    hit.on('pointerdown', () => {
      sfx.click();
      this.show();
    });
  }
}
