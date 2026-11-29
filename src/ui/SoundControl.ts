import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { COLORS, UI_FONT } from './theme';

const SLIDER_W = 200;

/**
 * A row in the menu: a speaker button (mute) and a volume slider.
 * Built at local coordinates inside the given container.
 */
export class SoundControl {
  private readonly icon: Phaser.GameObjects.Graphics;
  private readonly slider: Phaser.GameObjects.Graphics;
  private readonly value: Phaser.GameObjects.Text;
  private readonly x: number;
  private readonly y: number;
  private dragging = false;

  constructor(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number) {
    this.x = x;
    this.y = y;
    const title = scene.add.text(x, y - 34, 'GELUID', { fontFamily: UI_FONT, fontSize: '16px', color: COLORS.text }).setOrigin(0, 0.5).setStroke(COLORS.outline, 4);
    this.icon = scene.add.graphics();
    this.slider = scene.add.graphics();
    this.value = scene.add.text(x + 54 + SLIDER_W + 18, y, '', { fontFamily: UI_FONT, fontSize: '15px', color: '#e8d9a8' }).setOrigin(0, 0.5).setStroke(COLORS.outline, 4);

    const iconHit = scene.add.zone(x + 20, y, 44, 44).setInteractive({ useHandCursor: true });
    iconHit.on('pointerdown', () => {
      sfx.toggleMute();
      sfx.click();
    });

    const sx = x + 54;
    const sliderHit = scene.add.zone(sx + SLIDER_W / 2, y, SLIDER_W + 24, 36).setInteractive({ useHandCursor: true });
    const setFrom = (p: Phaser.Input.Pointer) => sfx.setVolume(Phaser.Math.Clamp((p.x - (parent.x + sx)) / SLIDER_W, 0, 1));
    sliderHit.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.dragging = true;
      setFrom(p);
    });
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.dragging && p.isDown) setFrom(p);
    });
    scene.input.on('pointerup', () => {
      if (this.dragging) sfx.click();
      this.dragging = false;
    });

    parent.add([title, this.icon, this.slider, this.value, iconHit, sliderHit]);
    const off = sfx.onChange(() => this.draw());
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
    this.draw();
  }

  private draw(): void {
    const x = this.x + 20;
    const y = this.y;
    const muted = sfx.muted || sfx.volume === 0;
    const g = this.icon;
    g.clear();
    const color = muted ? 0x8a7f98 : 0xfff7ea;
    g.fillStyle(muted ? 0x2a1a3c : 0x3a2552, 1);
    g.fillRoundedRect(x - 20, y - 20, 40, 40, 9);
    g.lineStyle(2, muted ? 0x5a506a : 0xffd23f, 0.8);
    g.strokeRoundedRect(x - 20, y - 20, 40, 40, 9);
    g.fillStyle(color, 1);
    g.fillRect(x - 10, y - 4, 5, 8);
    g.fillTriangle(x - 6, y - 4, x + 1, y - 11, x + 1, y + 11);
    g.fillTriangle(x - 6, y - 4, x - 6, y + 4, x + 1, y + 11);
    if (muted) {
      g.lineStyle(3, 0xff5c7a, 1);
      g.lineBetween(x + 4, y - 5, x + 12, y + 5);
      g.lineBetween(x + 12, y - 5, x + 4, y + 5);
    } else {
      g.lineStyle(2.5, color, 1);
      const waves = sfx.volume > 0.66 ? 3 : sfx.volume > 0.33 ? 2 : 1;
      for (let i = 0; i < waves; i++) {
        g.beginPath();
        g.arc(x + 1, y, 5 + i * 4, -0.8, 0.8);
        g.strokePath();
      }
    }

    const s = this.slider;
    s.clear();
    const sx = this.x + 54;
    const v = muted ? 0 : sfx.volume;
    s.fillStyle(0x000000, 0.55);
    s.fillRoundedRect(sx - 2, y - 6, SLIDER_W + 4, 12, 6);
    s.fillStyle(muted ? 0x5a506a : COLORS.goldHex, 1);
    if (v > 0) s.fillRoundedRect(sx, y - 4, Math.max(8, SLIDER_W * v), 8, 4);
    s.fillStyle(0xffffff, 1);
    s.fillCircle(sx + SLIDER_W * v, y, 9);
    s.lineStyle(2, 0x1a0a14, 1);
    s.strokeCircle(sx + SLIDER_W * v, y, 9);
    this.value.setText(muted ? 'UIT' : `${Math.round(sfx.volume * 100)}%`).setColor(muted ? '#ff8fa8' : '#e8d9a8');
  }
}
