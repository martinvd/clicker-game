import Phaser from 'phaser';
import { CARD_BY_ID, CARDS, RARITY, neighborsUntilBoss } from '../config/cards';
import { GAME_WIDTH, HUD_HEIGHT } from '../config/layout';
import type { GameState } from '../core/GameState';
import { BODY_FONT, COLORS, UI_FONT } from './theme';

/**
 * Under the top bar on the right: how many neighbors until the next end boss, and the cards you hold.
 * Hover it to see which cards those are.
 */
export class BossCounter {
  private readonly state: GameState;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly text: Phaser.GameObjects.Text;
  private readonly cardsText: Phaser.GameObjects.Text;
  private readonly tip: Phaser.GameObjects.Container;
  private readonly tipBg: Phaser.GameObjects.Graphics;
  private readonly tipText: Phaser.GameObjects.Text;
  private readonly right = GAME_WIDTH - 14;
  private readonly y = HUD_HEIGHT + 24;

  constructor(scene: Phaser.Scene, state: GameState) {
    this.state = state;
    this.bg = scene.add.graphics();
    this.text = scene.add.text(0, this.y, '', { fontFamily: UI_FONT, fontSize: '15px', color: COLORS.text }).setOrigin(1, 0.5).setStroke(COLORS.outline, 4);
    this.cardsText = scene.add.text(0, this.y, '', { fontFamily: UI_FONT, fontSize: '15px', color: RARITY.epic.text }).setOrigin(1, 0.5).setStroke(COLORS.outline, 4);
    this.tipBg = scene.add.graphics();
    this.tipText = scene.add.text(14, 12, '', { fontFamily: BODY_FONT, fontSize: '15px', color: COLORS.text, fontStyle: 'bold', lineSpacing: 4 });
    this.tip = scene.add.container(0, this.y + 22, [this.tipBg, this.tipText]).setDepth(700).setVisible(false);
    const hit = scene.add.zone(this.right - 200, this.y, 400, 30).setInteractive();
    hit.on('pointerover', () => this.showTip());
    hit.on('pointerout', () => this.tip.setVisible(false));

    const refresh = () => this.refresh();
    state.events.on('neighbor:spawned', refresh);
    state.events.on('card:picked', refresh);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      state.events.off('neighbor:spawned', refresh);
      state.events.off('card:picked', refresh);
    });
    this.refresh();
  }

  private refresh(): void {
    const level = this.state.neighborLevel;
    const n = neighborsUntilBoss(level);
    const label = n === 0 ? 'NU: EINDBAAS · EPISCHE KAART' : n === 1 ? 'VOLGENDE BUURMAN: EINDBAAS' : `EINDBAAS OVER ${n} BUREN`;
    this.text.setText(label).setColor(n === 0 ? '#ffc23d' : n === 1 ? '#ffe066' : COLORS.text);
    const count = this.state.cardCount;
    this.cardsText.setText(count > 0 ? `KAARTEN ${count}` : '');
    // Lay out right to left: [cards] [boss label].
    let x = this.right - 14;
    this.cardsText.setX(x);
    if (count > 0) x -= this.cardsText.width + 16;
    this.text.setX(x);
    const left = x - this.text.width - 14;
    this.bg.clear();
    this.bg.fillStyle(0x0b0614, 0.55);
    this.bg.fillRoundedRect(left, this.y - 15, this.right - left, 30, 15);
    if (count > 0) {
      this.bg.fillStyle(0xffffff, 0.15);
      this.bg.fillRect(this.right - 14 - this.cardsText.width - 9, this.y - 9, 2, 18);
    }
  }

  private showTip(): void {
    const held = CARDS.filter((c) => (this.state.cards[c.id] ?? 0) > 0);
    const lines = held.length
      ? held.map((c) => `${this.state.cards[c.id]}x ${CARD_BY_ID[c.id].name}: ${c.effect}`)
      : ['Nog geen kaarten.', 'Na elke buurman kies je er één,', 'na een eindbaas zit er een epische bij.'];
    this.tipText.setText(lines.join('\n'));
    const w = this.tipText.width + 28;
    const h = this.tipText.height + 24;
    this.tipBg.clear();
    this.tipBg.fillStyle(COLORS.panel, 0.95);
    this.tipBg.fillRoundedRect(0, 0, w, h, 12);
    this.tipBg.lineStyle(2, COLORS.panelEdge, 1);
    this.tipBg.strokeRoundedRect(0, 0, w, h, 12);
    this.tip.setX(this.right - w).setVisible(true);
  }
}
