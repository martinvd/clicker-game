import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { FX } from '../art/fxArt';
import { iconKey } from '../art/iconArt';
import { sfx } from '../audio/Sfx';
import { CARD_BY_ID, RARITY, type CardId } from '../config/cards';
import { GAME_HEIGHT, GAME_WIDTH } from '../config/layout';
import type { UpgradeId } from '../config/upgrades';
import type { GameState } from '../core/GameState';
import { BODY_FONT, COLORS, UI_FONT } from './theme';

const W = 270;
const H = 340;
const GAP = 40;

/** Which shop icon fits each card best. */
const ICON: Record<CardId, UpgradeId> = {
  teeth: 'food', coat: 'fur', nose: 'hoarder', paws: 'zoomies', bounty: 'hoarder', roof: 'carpenter',
  pup: 'litter', lucky: 'teeth', doors: 'breeding', calm: 'music', plaster: 'vet', sniff: 'binoculars',
  leader: 'breed', golden: 'hoarder', mother: 'twins', lightning: 'collar', mansion: 'kennel',
};

/**
 * The card pick after an evicted neighbor: three cards side by side, click one to keep it.
 * The fight waits while you choose, so a pick never costs you a boss.
 */
export class CardPicker {
  private readonly scene: Phaser.Scene;
  private readonly state: GameState;
  private readonly overlay: Phaser.GameObjects.Rectangle;
  private readonly title: Phaser.GameObjects.Text;
  private readonly subtitle: Phaser.GameObjects.Text;
  private readonly burst: Phaser.GameObjects.Particles.ParticleEmitter;
  private cards: Phaser.GameObjects.Container[] = [];
  private showing: CardId[] | null = null;
  private picking = false;
  /** Called with true while the pick is up, so the battle can wait. */
  onOpenChange: (open: boolean) => void = () => {};

  constructor(scene: Phaser.Scene, state: GameState) {
    this.scene = scene;
    this.state = state;
    this.overlay = scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05020a, 0.72).setOrigin(0).setDepth(800).setVisible(false).setInteractive();
    this.title = scene.add
      .text(GAME_WIDTH / 2, 150, '', { fontFamily: UI_FONT, fontSize: '46px', color: COLORS.gold })
      .setOrigin(0.5)
      .setStroke(COLORS.outline, 10)
      .setDepth(801)
      .setVisible(false);
    this.subtitle = scene.add
      .text(GAME_WIDTH / 2, 200, '', { fontFamily: BODY_FONT, fontSize: '20px', color: COLORS.text, fontStyle: 'bold' })
      .setOrigin(0.5)
      .setStroke(COLORS.outline, 5)
      .setDepth(801)
      .setVisible(false);
    this.burst = scene.add.particles(0, 0, FX.star, {
      emitting: false,
      speed: { min: 160, max: 520 },
      lifespan: { min: 400, max: 800 },
      scale: { start: 0.9, end: 0 },
      rotate: { min: 0, max: 360 },
      blendMode: Phaser.BlendModes.ADD,
    }).setDepth(803);

    state.events.on('card:offer', () => {
      // Let the eviction banner have its moment first.
      scene.time.delayedCall(1500, () => this.showNext());
    });
    ['ONE', 'TWO', 'THREE'].forEach((name, i) =>
      scene.input.keyboard?.on(`keydown-${name}`, () => {
        if (!this.showing || this.picking) return;
        const id = this.showing[i];
        if (id) this.pick(id, this.cards[i]);
      }),
    );
    // A pick left open from last time.
    if (state.offer) scene.time.delayedCall(2200, () => this.showNext());
  }

  get isOpen(): boolean {
    return this.showing !== null;
  }

  private showNext(): void {
    if (this.showing) return;
    const offer = this.state.offer;
    if (!offer) {
      this.close();
      return;
    }
    this.showing = offer.cards;
    this.picking = false;
    const boss = offer.boss;
    const waiting = this.state.offers.length - 1;
    this.title.setText(boss ? 'EINDBAAS VERSLAGEN!' : 'KIES EEN KAART').setColor(boss ? RARITY.epic.text : COLORS.gold);
    this.subtitle.setText(
      `${boss ? 'Er zit een epische kaart bij · ' : ''}Kies er één · blijft tot je verhuist${waiting > 0 ? ` · nog ${waiting} te kiezen` : ''}`,
    );
    if (!this.overlay.visible) {
      this.onOpenChange(true);
      this.overlay.setVisible(true).setAlpha(0);
      this.scene.tweens.add({ targets: this.overlay, alpha: 1, duration: 200 });
    }
    for (const t of [this.title, this.subtitle]) {
      t.setVisible(true).setAlpha(0).setScale(1.4);
      this.scene.tweens.add({ targets: t, alpha: 1, scale: 1, duration: 260, ease: 'Back.easeOut' });
    }
    if (boss) sfx.newBreed(2);
    else sfx.purchase();

    const total = offer.cards.length * W + (offer.cards.length - 1) * GAP;
    this.cards = offer.cards.map((id, i) => {
      const x = GAME_WIDTH / 2 - total / 2 + W / 2 + i * (W + GAP);
      const card = this.buildCard(id, i, x, 480);
      card.setScale(0.3).setAlpha(0).setAngle(-8 + i * 8);
      this.scene.tweens.add({ targets: card, scale: 1, alpha: 1, angle: 0, delay: 80 + i * 110, duration: 340, ease: 'Back.easeOut' });
      return card;
    });
  }

  private buildCard(id: CardId, index: number, x: number, y: number): Phaser.GameObjects.Container {
    const def = CARD_BY_ID[id];
    const r = RARITY[def.rarity];
    const have = this.state.cards[id] ?? 0;
    const s = this.scene;
    const glow = s.add.graphics();
    const bg = s.add.graphics();
    const draw = (hover: boolean) => {
      glow.clear();
      if (def.rarity === 'epic' || hover) {
        glow.fillStyle(r.color, hover ? 0.35 : 0.2);
        glow.fillRoundedRect(-W / 2 - 10, -H / 2 - 10, W + 20, H + 20, 24);
      }
      bg.clear();
      bg.fillStyle(0x000000, 0.45);
      bg.fillRoundedRect(-W / 2 + 6, -H / 2 + 10, W, H, 18);
      bg.fillStyle(hover ? COLORS.cardBgHover : COLORS.cardBg, 1);
      bg.fillRoundedRect(-W / 2, -H / 2, W, H, 18);
      // The rarity band along the top.
      bg.fillStyle(r.color, 0.9);
      bg.fillRoundedRect(-W / 2, -H / 2, W, 40, { tl: 18, tr: 18, bl: 0, br: 0 });
      bg.lineStyle(3, r.color, hover ? 1 : 0.75);
      bg.strokeRoundedRect(-W / 2, -H / 2, W, H, 18);
    };
    draw(false);
    const rarity = s.add.text(0, -H / 2 + 20, r.label, { fontFamily: UI_FONT, fontSize: '16px', color: '#1a0a14' }).setOrigin(0.5);
    const plate = s.add.circle(0, -52, 54, 0x000000, 0.32);
    const icon = s.add.image(0, -52, iconKey(ICON[id])).setScale(artScale(1.5));
    const name = s.add
      .text(0, 26, def.name, { fontFamily: UI_FONT, fontSize: '23px', color: COLORS.text, align: 'center', wordWrap: { width: W - 28 } })
      .setOrigin(0.5)
      .setStroke(COLORS.outline, 5);
    const effect = s.add
      .text(0, 84, def.effect, { fontFamily: BODY_FONT, fontSize: '18px', color: r.text, fontStyle: 'bold', align: 'center', wordWrap: { width: W - 36 } })
      .setOrigin(0.5);
    const count = s.add
      .text(0, H / 2 - 24, have > 0 ? `Je hebt ${have}/${def.max}` : `Nieuw · max ${def.max}`, { fontFamily: UI_FONT, fontSize: '13px', color: COLORS.dim })
      .setOrigin(0.5);
    const key = s.add.text(-W / 2 + 12, H / 2 - 30, String(index + 1), { fontFamily: UI_FONT, fontSize: '13px', color: '#8f80a8' });
    const hit = s.add.zone(0, 0, W, H).setInteractive({ useHandCursor: true });
    const card = s.add.container(x, y, [glow, bg, rarity, plate, icon, name, effect, count, key, hit]).setDepth(802);
    hit.on('pointerover', () => {
      if (this.picking) return;
      draw(true);
      s.tweens.add({ targets: card, y: y - 14, duration: 140, ease: 'Quad.easeOut' });
    });
    hit.on('pointerout', () => {
      if (this.picking) return;
      draw(false);
      s.tweens.add({ targets: card, y, duration: 160, ease: 'Quad.easeOut' });
    });
    hit.on('pointerdown', () => this.pick(id, card));
    if (def.rarity === 'epic') {
      // Epic cards shimmer.
      s.tweens.add({ targets: glow, alpha: 0.5, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    return card;
  }

  private pick(id: CardId, chosen: Phaser.GameObjects.Container | undefined): void {
    if (this.picking || !chosen) return;
    if (!this.state.pickCard(id)) return;
    this.picking = true;
    const def = CARD_BY_ID[id];
    sfx.click();
    if (def.rarity === 'epic') sfx.bones(10);
    else sfx.purchase();
    this.burst.setParticleTint(RARITY[def.rarity].color);
    this.burst.explode(def.rarity === 'epic' ? 60 : 30, chosen.x, chosen.y);
    for (const c of this.cards) {
      if (c === chosen) {
        this.scene.tweens.add({ targets: c, scale: 1.12, duration: 160, yoyo: true, ease: 'Quad.easeOut' });
        this.scene.tweens.add({ targets: c, alpha: 0, y: c.y - 60, delay: 420, duration: 260 });
      } else {
        this.scene.tweens.add({ targets: c, alpha: 0, scale: 0.8, y: c.y + 40, duration: 240 });
      }
    }
    this.scene.time.delayedCall(720, () => {
      for (const c of this.cards) c.destroy();
      this.cards = [];
      this.showing = null;
      if (this.state.offer) this.showNext();
      else this.close();
    });
  }

  private close(): void {
    if (!this.overlay.visible) return;
    this.scene.tweens.add({
      targets: [this.overlay, this.title, this.subtitle],
      alpha: 0,
      duration: 220,
      onComplete: () => {
        this.overlay.setVisible(false);
        this.title.setVisible(false);
        this.subtitle.setVisible(false);
      },
    });
    this.onOpenChange(false);
  }
}
