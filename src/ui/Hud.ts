import Phaser from 'phaser';
import { FX } from '../art/fxArt';
import { BONE_COUNTER_POS, GAME_WIDTH, HUD_HEIGHT } from '../config/layout';
import { neighborStats } from '../config/neighbor';
import { formatNumber } from '../core/format';
import type { GameState } from '../core/GameState';
import { BODY_FONT, COLORS, UI_FONT } from './theme';

const BAR_W = 620;
const BAR_H = 22;

/** Top bar: bones (with a rolling counter), the neighbor's health, dog count and the frenzy meter. */
export class Hud {
  private readonly scene: Phaser.Scene;
  private readonly state: GameState;
  private readonly bonesText: Phaser.GameObjects.Text;
  private readonly rateText: Phaser.GameObjects.Text;
  private readonly boneIcon: Phaser.GameObjects.Image;
  private readonly nameText: Phaser.GameObjects.Text;
  private readonly hpText: Phaser.GameObjects.Text;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private readonly rageText: Phaser.GameObjects.Text;
  private readonly dogsText: Phaser.GameObjects.Text;
  private readonly breedText: Phaser.GameObjects.Text;
  private readonly frenzyBar: Phaser.GameObjects.Graphics;
  private readonly frenzyText: Phaser.GameObjects.Text;

  private shownBones = 0;
  private hp = { ratio: 1, trail: 1, hp: 1, max: 1 };
  private hpShake = 0;
  private rage = { value: 0, raging: false };
  private frenzy = { progress: 0, active: false };
  private readonly gains: Array<{ t: number; v: number }> = [];

  constructor(scene: Phaser.Scene, state: GameState) {
    this.scene = scene;
    this.state = state;
    this.shownBones = state.bones;

    const bg = scene.add.graphics();
    bg.fillGradientStyle(0x0b0614, 0x0b0614, 0x0b0614, 0x0b0614, 0.92, 0.92, 0.55, 0.55);
    bg.fillRect(0, 0, GAME_WIDTH, HUD_HEIGHT);
    bg.lineStyle(2, 0xffd23f, 0.25);
    bg.lineBetween(0, HUD_HEIGHT, GAME_WIDTH, HUD_HEIGHT);

    // Bones.
    this.boneIcon = scene.add.image(BONE_COUNTER_POS.x - 22, BONE_COUNTER_POS.y, FX.bone).setScale(0.9);
    this.bonesText = scene.add
      .text(BONE_COUNTER_POS.x + 14, BONE_COUNTER_POS.y - 4, '0', { fontFamily: UI_FONT, fontSize: '36px', color: COLORS.gold })
      .setOrigin(0, 0.5)
      .setStroke(COLORS.outline, 7)
      .setShadow(0, 3, 'rgba(0,0,0,0.6)', 4, true, true);
    this.rateText = scene.add
      .text(BONE_COUNTER_POS.x + 16, BONE_COUNTER_POS.y + 24, '', { fontFamily: BODY_FONT, fontSize: '15px', color: '#e8d9a8', fontStyle: 'bold' })
      .setOrigin(0, 0.5);

    // Neighbor HP.
    const cx = GAME_WIDTH / 2 + 40;
    this.nameText = scene.add
      .text(cx, 18, '', { fontFamily: UI_FONT, fontSize: '20px', color: '#ff8fa8' })
      .setOrigin(0.5)
      .setStroke(COLORS.outline, 6);
    this.hpBar = scene.add.graphics();
    this.rageText = scene.add
      .text(cx - BAR_W / 2 - 10, 70, 'WOEDE', { fontFamily: UI_FONT, fontSize: '12px', color: '#ff8a7a' })
      .setOrigin(1, 0.5)
      .setStroke(COLORS.outline, 3);
    this.hpText = scene.add
      .text(cx, 50, '', { fontFamily: UI_FONT, fontSize: '15px', color: '#ffffff' })
      .setOrigin(0.5)
      .setStroke(COLORS.outline, 4);

    // Dogs + frenzy, on the right.
    this.dogsText = scene.add
      .text(GAME_WIDTH - 24, 20, '', { fontFamily: UI_FONT, fontSize: '18px', color: COLORS.text })
      .setOrigin(1, 0.5)
      .setStroke(COLORS.outline, 5);
    this.breedText = scene.add
      .text(GAME_WIDTH - 24, 41, '', { fontFamily: BODY_FONT, fontSize: '14px', color: '#ffb37a', fontStyle: 'bold' })
      .setOrigin(1, 0.5);
    this.frenzyBar = scene.add.graphics();
    this.frenzyText = scene.add
      .text(GAME_WIDTH - 250, 62, '', { fontFamily: UI_FONT, fontSize: '12px', color: '#ffd0c0' })
      .setOrigin(0, 0.5)
      .setStroke(COLORS.outline, 3);

    const ev = state.events;
    ev.on('bones:changed', ({ delta }) => {
      if (delta > 0) this.gains.push({ t: scene.time.now, v: delta });
      if (delta > 0 && delta > this.state.bones * 0.05) this.punch(this.bonesText, 1.25);
    });
    ev.on('neighbor:damaged', ({ hp, maxHp, amount, crit }) => {
      this.hp.hp = hp;
      this.hp.max = maxHp;
      this.hp.ratio = hp / maxHp;
      if (amount === 0) this.hp.trail = this.hp.ratio;
      if (crit) this.hpShake = 6;
    });
    ev.on('neighbor:spawned', ({ level }) => {
      this.setNeighbor(level);
      this.rage = { value: 0, raging: false };
    });
    ev.on('neighbor:rage', (r) => {
      if (r.raging && !this.rage.raging) this.punch(this.rageText, 1.8);
      this.rage = r;
    });
    ev.on('dogs:count', ({ alive, max }) => this.dogsText.setText(`HONDEN ${alive}/${max}`));
    ev.on('frenzy:charge', (f) => (this.frenzy = f));
    ev.on('upgrade:purchased', () => this.refreshBreed());
    this.setNeighbor(state.neighborLevel);
    const n = neighborStats(state.neighborLevel);
    this.hp.hp = this.hp.max = n.maxHp;
    this.refreshBreed();
  }

  private setNeighbor(level: number): void {
    const s = neighborStats(level);
    this.nameText.setText(`NIV ${level} · ${s.name.toUpperCase()}`);
    this.punch(this.nameText, 1.3);
  }

  private refreshBreed(): void {
    this.breedText.setText(this.state.stats.breed.name);
  }

  private punch(target: Phaser.GameObjects.Text, to: number): void {
    this.scene.tweens.killTweensOf(target);
    target.setScale(to);
    this.scene.tweens.add({ targets: target, scale: 1, duration: 260, ease: 'Back.easeOut' });
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    const now = this.scene.time.now;

    // Rolling bones counter.
    const target = this.state.bones;
    this.shownBones += (target - this.shownBones) * Math.min(1, dt * 10);
    if (Math.abs(target - this.shownBones) < 1) this.shownBones = target;
    this.bonesText.setText(formatNumber(this.shownBones));
    this.boneIcon.rotation = Math.sin(now / 400) * 0.12;

    while (this.gains.length && now - this.gains[0].t > 5000) this.gains.shift();
    const rate = this.gains.reduce((s, g) => s + g.v, 0) / 5;
    this.rateText.setText(rate > 0 ? `+${formatNumber(rate)}/s` : '');

    this.drawHpBar(dt);
    this.drawRageBar();
    this.drawFrenzy();
  }

  private drawHpBar(dt: number): void {
    const g = this.hpBar;
    const cx = GAME_WIDTH / 2 + 40;
    this.hp.trail += (this.hp.ratio - this.hp.trail) * Math.min(1, dt * 3);
    if (this.hp.trail < this.hp.ratio) this.hp.trail = this.hp.ratio;
    this.hpShake *= 0.85;
    const x = cx - BAR_W / 2 + (Math.random() - 0.5) * this.hpShake;
    const y = 39 + (Math.random() - 0.5) * this.hpShake;
    g.clear();
    g.fillStyle(0x000000, 0.6);
    g.fillRoundedRect(x - 4, y - 4, BAR_W + 8, BAR_H + 8, 9);
    g.fillStyle(0x3a0a18, 1);
    g.fillRoundedRect(x, y, BAR_W, BAR_H, 6);
    if (this.hp.trail > 0) {
      g.fillStyle(0xfff0d0, 1);
      g.fillRoundedRect(x, y, Math.max(8, BAR_W * this.hp.trail), BAR_H, 6);
    }
    if (this.hp.ratio > 0) {
      g.fillGradientStyle(0xff3d6e, 0xff7a3d, 0xc0123a, 0xd0401a, 1);
      g.fillRoundedRect(x, y, Math.max(8, BAR_W * this.hp.ratio), BAR_H, 6);
      g.fillStyle(0xffffff, 0.25);
      g.fillRect(x + 4, y + 3, Math.max(0, BAR_W * this.hp.ratio - 8), 4);
    }
    // Tick marks every 10%.
    g.fillStyle(0x000000, 0.25);
    for (let i = 1; i < 10; i++) g.fillRect(x + (BAR_W * i) / 10, y + 2, 2, BAR_H - 4);
    this.hpText.setText(`${formatNumber(this.hp.hp)} / ${formatNumber(this.hp.max)}`).setPosition(cx, y + BAR_H / 2);
  }

  /** A thin meter under his health. Flashes when nearly full and blazes while he rages. */
  private drawRageBar(): void {
    const g = this.hpBar;
    const cx = GAME_WIDTH / 2 + 40;
    const now = this.scene.time.now;
    const { value, raging } = this.rage;
    const x = cx - BAR_W / 2;
    const y = 66;
    const h = 8;
    g.fillStyle(0x000000, 0.6);
    g.fillRoundedRect(x - 2, y - 2, BAR_W + 4, h + 4, 5);
    if (value > 0) {
      const hot = raging || value > 0.85;
      const pulse = hot ? 0.7 + Math.sin(now / (raging ? 45 : 90)) * 0.3 : 1;
      g.fillGradientStyle(0xff9a1a, 0xff1a1a, 0xff9a1a, 0xff1a1a, pulse);
      g.fillRoundedRect(x, y, Math.max(6, BAR_W * value), h, 4);
      if (raging) {
        g.fillStyle(0xffffff, 0.35 * pulse);
        g.fillRect(x + 3, y + 1, Math.max(0, BAR_W * value - 6), 2);
      }
    }
    const shake = raging ? (Math.random() - 0.5) * 4 : 0;
    this.rageText
      .setText(raging ? 'WOEDE!!!' : 'WOEDE')
      .setColor(raging ? '#ff3030' : value > 0.85 ? '#ffb0a0' : '#ff8a7a')
      .setPosition(x - 10 + shake, y + h / 2 + shake);
  }

  private drawFrenzy(): void {
    const g = this.frenzyBar;
    const unlocked = this.state.stats.frenzy.unlocked;
    const w = 226;
    const x = GAME_WIDTH - 24 - w;
    const y = 55;
    g.clear();
    g.fillStyle(0x000000, 0.55);
    g.fillRoundedRect(x - 2, y - 2, w + 4, 16, 6);
    if (!unlocked) {
      this.frenzyText.setText('RAZERNIJ · OP SLOT').setColor('#8a7f98').setPosition(x + 8, y + 6);
      return;
    }
    const p = Phaser.Math.Clamp(this.frenzy.progress, 0, 1);
    const pulse = this.frenzy.active ? 0.75 + Math.sin(this.scene.time.now / 60) * 0.25 : 1;
    g.fillStyle(this.frenzy.active ? 0xff3d1a : 0xff8a3d, pulse);
    g.fillRoundedRect(x, y, Math.max(6, w * p), 12, 5);
    this.frenzyText.setText(this.frenzy.active ? 'RAZERNIJ ACTIEF!' : 'RAZERNIJ').setColor('#fff0e0').setPosition(x + 8, y + 6);
  }
}
