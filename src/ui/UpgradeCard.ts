import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { FX } from '../art/fxArt';
import { iconKey } from '../art/iconArt';
import type { UpgradeDef } from '../config/upgrades';
import { formatNumber } from '../core/format';
import type { GameState } from '../core/GameState';
import { BODY_FONT, COLORS, UI_FONT } from './theme';

export const CARD_W = 302;
export const CARD_H = 116;

type CardLook = 'affordable' | 'expensive' | 'maxed';

/** One always-visible upgrade button. It redraws only when its state actually changes. */
export class UpgradeCard extends Phaser.GameObjects.Container {
  readonly def: UpgradeDef;
  private readonly gameState: GameState;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly glow: Phaser.GameObjects.Graphics;
  private readonly icon: Phaser.GameObjects.Image;
  private readonly nameText: Phaser.GameObjects.Text;
  private readonly levelText: Phaser.GameObjects.Text;
  private readonly effectText: Phaser.GameObjects.Text;
  private readonly costText: Phaser.GameObjects.Text;
  private readonly costIcon: Phaser.GameObjects.Image;
  private readonly shine: Phaser.GameObjects.Graphics;

  private look: CardLook | null = null;
  private hovered = false;
  private shownLevel = -1;

  constructor(scene: Phaser.Scene, x: number, y: number, def: UpgradeDef, state: GameState, hotkey: string, onBuy: (card: UpgradeCard) => void) {
    super(scene, x, y);
    this.def = def;
    this.gameState = state;
    const left = -CARD_W / 2;
    const top = -CARD_H / 2;

    this.glow = scene.add.graphics();
    this.bg = scene.add.graphics();
    const iconPlate = scene.add.circle(left + 46, 0, 38, 0x000000, 0.3);
    this.icon = scene.add.image(left + 46, 0, iconKey(def.id)).setScale(artScale(1.05));
    this.nameText = scene.add.text(left + 92, top + 12, def.name, { fontFamily: UI_FONT, fontSize: '19px', color: COLORS.text }).setStroke(COLORS.outline, 4);
    // The level sits bottom right, next to the price, so the name has the full width of the card.
    this.levelText = scene.add.text(-left - 14, top + 94, '', { fontFamily: UI_FONT, fontSize: '14px', color: '#d8c8ff' }).setOrigin(1, 0.5);
    this.effectText = scene.add.text(left + 92, top + 40, '', {
      fontFamily: BODY_FONT,
      fontSize: '14px',
      color: '#d9cde8',
      fontStyle: 'bold',
      wordWrap: { width: CARD_W - 104 },
    });
    this.costIcon = scene.add.image(left + 104, top + 94, FX.bone).setScale(0.5);
    this.costText = scene.add.text(left + 122, top + 94, '', { fontFamily: UI_FONT, fontSize: '20px', color: COLORS.gold }).setOrigin(0, 0.5).setStroke(COLORS.outline, 4);
    const key = scene.add.text(left + 8, top + 6, hotkey, { fontFamily: UI_FONT, fontSize: '12px', color: '#8f80a8' });
    this.shine = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    this.shine.fillStyle(0xffffff, 0.35).fillRoundedRect(left, top, CARD_W, CARD_H, 14);
    this.add([this.glow, this.bg, iconPlate, this.icon, this.nameText, this.levelText, this.effectText, this.costIcon, this.costText, key, this.shine]);
    this.setSize(CARD_W, CARD_H);
    this.setInteractive({ useHandCursor: true });
    this.on('pointerover', () => {
      this.hovered = true;
      this.redraw(true);
      scene.tweens.add({ targets: this, scale: 1.035, duration: 120, ease: 'Quad.easeOut' });
    });
    this.on('pointerout', () => {
      this.hovered = false;
      this.redraw(true);
      scene.tweens.add({ targets: this, scale: 1, duration: 120, ease: 'Quad.easeOut' });
    });
    this.on('pointerdown', () => onBuy(this));
    scene.add.existing(this);
    this.refresh();
  }

  /** Re-read the state; cheap when nothing changed. */
  refresh(): void {
    const lvl = this.gameState.levels[this.def.id];
    const maxed = this.gameState.isMaxed(this.def.id);
    const look: CardLook = maxed ? 'maxed' : this.gameState.canAfford(this.def.id) ? 'affordable' : 'expensive';
    if (lvl !== this.shownLevel) {
      this.shownLevel = lvl;
      this.levelText.setText(maxed ? '' : `NIV ${lvl}`);
      this.effectText.setText(maxed ? this.def.blurb : this.def.effect(lvl));
      this.costText.setText(maxed ? 'MAXIMAAL' : formatNumber(this.gameState.costOf(this.def.id)));
      this.fitName();
    }
    if (look !== this.look) {
      const becameAffordable = look === 'affordable' && this.look === 'expensive';
      this.look = look;
      this.redraw(false);
      if (becameAffordable) this.playShine();
    }
  }

  /** Shrink the name if it would run past the right edge of the card, whatever the font. */
  private fitName(): void {
    const room = CARD_W / 2 - 12 - this.nameText.x;
    let size = 19;
    this.nameText.setFontSize(size);
    while (this.nameText.width > room && size > 12) {
      size -= 1;
      this.nameText.setFontSize(size);
    }
    // Keep a smaller name level with where the full-size one sat.
    this.nameText.y = -CARD_H / 2 + 12 + (19 - size) * 0.5;
  }

  update(time: number): void {
    // Affordable cards breathe so the eye finds them.
    if (this.look === 'affordable') this.glow.alpha = 0.55 + Math.sin(time / 260 + this.x) * 0.35;
  }

  playPurchased(): void {
    this.scene.tweens.killTweensOf(this.icon);
    this.icon.setScale(artScale(1.6));
    this.scene.tweens.add({ targets: this.icon, scale: artScale(1.05), duration: 380, ease: 'Back.easeOut' });
    this.playShine();
    const flash = this.scene.add.rectangle(this.x, this.y, CARD_W, CARD_H, this.def.color, 0.6).setBlendMode(Phaser.BlendModes.ADD).setDepth(this.depth + 1);
    this.scene.tweens.add({ targets: flash, alpha: 0, scale: 1.12, duration: 320, onComplete: () => flash.destroy() });
  }

  playDenied(): void {
    this.scene.tweens.add({ targets: this, x: this.x + 6, duration: 40, yoyo: true, repeat: 3 });
    this.costText.setColor(COLORS.danger);
    this.scene.time.delayedCall(300, () => this.redraw(true));
  }

  /** A quick white glint across the card. */
  private playShine(): void {
    this.scene.tweens.killTweensOf(this.shine);
    this.shine.setAlpha(1);
    this.scene.tweens.add({ targets: this.shine, alpha: 0, duration: 420, ease: 'Quad.easeOut' });
  }

  private redraw(keepLook: boolean): void {
    if (!keepLook && !this.look) return;
    const look = this.look ?? 'expensive';
    const accent = this.def.color;
    const g = this.bg;
    const L = -CARD_W / 2, T = -CARD_H / 2;
    g.clear();
    const base = look === 'expensive' ? COLORS.cardDisabled : this.hovered ? COLORS.cardBgHover : COLORS.cardBg;
    g.fillStyle(0x000000, 0.45);
    g.fillRoundedRect(L + 3, T + 5, CARD_W, CARD_H, 14);
    g.fillGradientStyle(base, base, 0x140b1e, 0x140b1e, 1);
    g.fillRoundedRect(L, T, CARD_W, CARD_H, 14);
    g.lineStyle(look === 'affordable' ? 3 : 2, look === 'maxed' ? 0xffd23f : look === 'affordable' ? accent : 0x3a2a4c, 1);
    g.strokeRoundedRect(L, T, CARD_W, CARD_H, 14);
    // Accent stripe.
    g.fillStyle(accent, look === 'expensive' ? 0.25 : 0.9);
    g.fillRoundedRect(L + 6, T + CARD_H - 8, CARD_W - 12, 3, 2);

    this.glow.clear();
    if (look === 'affordable') {
      this.glow.lineStyle(10, accent, 0.25);
      this.glow.strokeRoundedRect(L - 3, T - 3, CARD_W + 6, CARD_H + 6, 16);
    }
    this.glow.alpha = look === 'affordable' ? 1 : 0;
    const dim = look === 'expensive';
    this.icon.setAlpha(dim ? 0.55 : 1);
    this.nameText.setColor(dim ? '#b4a8c4' : COLORS.text);
    this.costText.setColor(look === 'maxed' ? COLORS.gold : dim ? '#c46a7e' : COLORS.gold);
    this.costIcon.setAlpha(look === 'maxed' ? 0 : dim ? 0.5 : 1);
  }
}
