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
const PAGES = [0, 1] as const;
const TAB_LABELS = ['VERBETERINGEN', 'EXTRA'];
const TAB_W = 170;
const KEY_NAMES = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'ZERO'];

/** The always-visible upgrade shop along the bottom of the screen. Click a card or press 1-0. */
export class UpgradePanel {
  private readonly cards: UpgradeCard[] = [];
  private readonly burst: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly state: GameState;
  private readonly scene: Phaser.Scene;
  private page = 0;
  /** True while something else (the card pick) owns the number keys. */
  locked: () => boolean = () => false;
  private readonly tabs: Array<{ bg: Phaser.GameObjects.Graphics; text: Phaser.GameObjects.Text; dot: Phaser.GameObjects.Arc; x: number; w: number }> = [];

  constructor(scene: Phaser.Scene, state: GameState) {
    this.state = state;
    this.scene = scene;

    const g = scene.add.graphics();
    g.fillGradientStyle(0x22133a, 0x22133a, 0x0c0614, 0x0c0614, 1);
    g.fillRect(0, PANEL_TOP, GAME_WIDTH, GAME_HEIGHT - PANEL_TOP);
    g.fillStyle(0xffd23f, 0.6);
    g.fillRect(0, PANEL_TOP, GAME_WIDTH, 3);
    g.fillStyle(0x000000, 0.35);
    g.fillRect(0, PANEL_TOP + 3, GAME_WIDTH, 6);
    this.buildTabs(scene);

    const totalW = COLS * CARD_W + (COLS - 1) * GAP;
    const x0 = (GAME_WIDTH - totalW) / 2 + CARD_W / 2;
    const y0 = PANEL_TOP + 16 + CARD_H / 2;
    for (const page of PAGES) {
      UPGRADES.filter((d) => (d.page ?? 0) === page).forEach((def, i) => {
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        const card = new UpgradeCard(scene, x0 + col * (CARD_W + GAP), y0 + row * (CARD_H + GAP), def, state, HOTKEYS[i], (c) => this.tryBuy(c));
        this.cards.push(card);
      });
    }

    this.burst = scene.add.particles(0, 0, FX.star, {
      emitting: false,
      speed: { min: 120, max: 420 },
      lifespan: { min: 350, max: 700 },
      scale: { start: 0.8, end: 0 },
      rotate: { min: 0, max: 360 },
      blendMode: Phaser.BlendModes.ADD,
    }).setDepth(100);

    KEY_NAMES.forEach((name, i) => {
      scene.input.keyboard?.on(`keydown-${name}`, () => {
        if (this.locked()) return;
        const card = this.pageCards(this.page)[i];
        if (card) this.tryBuy(card);
      });
    });
    scene.input.keyboard?.addCapture('TAB');
    scene.input.keyboard?.on('keydown-TAB', () => this.showPage(this.page === 0 ? 1 : 0));
    this.showPage(0, true);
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

  private pageCards(page: number): UpgradeCard[] {
    return this.cards.filter((c) => (c.def.page ?? 0) === page);
  }

  /** Two tabs on the top edge of the panel: the shop has two pages of cards. */
  private buildTabs(scene: Phaser.Scene): void {
    let x = GAME_WIDTH / 2 - (TAB_LABELS.length * TAB_W + (TAB_LABELS.length - 1) * 8) / 2;
    TAB_LABELS.forEach((label, i) => {
      const bg = scene.add.graphics();
      const text = scene.add.text(x + TAB_W / 2, PANEL_TOP - 13, label, { fontFamily: UI_FONT, fontSize: '14px', color: '#1b1028' }).setOrigin(0.5);
      const dot = scene.add.circle(x + TAB_W - 10, PANEL_TOP - 22, 5, 0x6dff9a).setStrokeStyle(2, 0x1b1028).setVisible(false);
      const hit = scene.add.zone(x + TAB_W / 2, PANEL_TOP - 13, TAB_W, 26).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => {
        if (this.page !== i) sfx.click();
        this.showPage(i);
      });
      this.tabs.push({ bg, text, dot, x, w: TAB_W });
      x += TAB_W + 8;
    });
  }

  private showPage(page: number, instant = false): void {
    if (page === this.page && !instant) return;
    this.page = page;
    for (const c of this.cards) {
      const on = (c.def.page ?? 0) === page;
      c.setVisible(on);
      if (on && !instant) {
        c.setAlpha(0);
        this.scene.tweens.add({ targets: c, alpha: 1, duration: 160 });
      }
    }
    this.tabs.forEach((t, i) => {
      const active = i === page;
      t.bg.clear();
      t.bg.fillStyle(active ? 0xffd23f : 0x3a2a4c, 1);
      t.bg.fillRoundedRect(t.x, PANEL_TOP - 26, t.w, 26, { tl: 8, tr: 8, bl: 0, br: 0 });
      t.text.setColor(active ? '#1b1028' : '#d8c8ff');
    });
  }

  update(time: number): void {
    for (const c of this.cards) if (c.visible) c.update(time);
    // A green dot on the other tab when something there is affordable.
    this.tabs.forEach((t, i) => {
      const show = i !== this.page && this.pageCards(i).some((c) => this.state.canAfford(c.def.id));
      t.dot.setVisible(show);
      if (show) t.dot.setScale(1 + Math.sin(time / 200) * 0.2);
    });
  }
}
