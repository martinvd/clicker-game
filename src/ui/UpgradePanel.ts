import Phaser from 'phaser';
import { FX } from '../art/fxArt';
import { sfx } from '../audio/Sfx';
import { GAME_HEIGHT, GAME_WIDTH, PANEL_TOP } from '../config/layout';
import { UPGRADES } from '../config/upgrades';
import type { GameState } from '../core/GameState';
import { CARD_H, CARD_W, UpgradeCard } from './UpgradeCard';
import { UI_FONT } from './theme';

const COLS = 5;
const GAP = 10;
const HOTKEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const KEY_NAMES = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'ZERO'];

/** The always-visible upgrade shop along the bottom of the screen. Click a card or press 1-0. */
export class UpgradePanel {
  private readonly cards: UpgradeCard[] = [];
  private readonly burst: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly state: GameState;

  constructor(scene: Phaser.Scene, state: GameState) {
    this.state = state;

    const g = scene.add.graphics();
    g.fillGradientStyle(0x22133a, 0x22133a, 0x0c0614, 0x0c0614, 1);
    g.fillRect(0, PANEL_TOP, GAME_WIDTH, GAME_HEIGHT - PANEL_TOP);
    g.fillStyle(0xffd23f, 0.6);
    g.fillRect(0, PANEL_TOP, GAME_WIDTH, 3);
    g.fillStyle(0x000000, 0.35);
    g.fillRect(0, PANEL_TOP + 3, GAME_WIDTH, 6);
    scene.add
      .text(GAME_WIDTH / 2, PANEL_TOP - 2, ' VERBETERINGEN ', { fontFamily: UI_FONT, fontSize: '14px', color: '#1b1028', backgroundColor: '#ffd23f', padding: { x: 10, y: 3 } })
      .setOrigin(0.5, 1);

    const totalW = COLS * CARD_W + (COLS - 1) * GAP;
    const x0 = (GAME_WIDTH - totalW) / 2 + CARD_W / 2;
    const y0 = PANEL_TOP + 16 + CARD_H / 2;
    UPGRADES.forEach((def, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const card = new UpgradeCard(scene, x0 + col * (CARD_W + GAP), y0 + row * (CARD_H + GAP), def, state, HOTKEYS[i], (c) => this.tryBuy(c));
      this.cards.push(card);
    });

    this.burst = scene.add.particles(0, 0, FX.star, {
      emitting: false,
      speed: { min: 120, max: 420 },
      lifespan: { min: 350, max: 700 },
      scale: { start: 0.8, end: 0 },
      rotate: { min: 0, max: 360 },
      blendMode: Phaser.BlendModes.ADD,
    }).setDepth(100);

    UPGRADES.forEach((_, i) => {
      scene.input.keyboard?.on(`keydown-${KEY_NAMES[i]}`, () => this.tryBuy(this.cards[i]));
    });
    state.events.on('bones:changed', () => this.refresh());
    state.events.on('upgrade:purchased', () => this.refresh());
    state.events.on('kennel:collapsed', () => this.refresh());
  }

  private tryBuy(card: UpgradeCard): void {
    if (this.state.buy(card.def.id)) {
      card.playPurchased();
      sfx.purchase();
      this.burst.setParticleTint([card.def.color, 0xffffff]);
      this.burst.explode(22, card.x, card.y);
    } else if (!this.state.isMaxed(card.def.id)) {
      card.playDenied();
      sfx.deny();
    }
  }

  private refresh(): void {
    for (const c of this.cards) c.refresh();
  }

  update(time: number): void {
    for (const c of this.cards) c.update(time);
  }
}
