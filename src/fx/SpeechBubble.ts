import Phaser from 'phaser';
import { GAME_WIDTH, HUD_HEIGHT } from '../config/layout';
import { BODY_FONT, UI_FONT } from '../ui/theme';
import { DEPTH } from './Effects';

export type BubbleTone = 'grumble' | 'angry' | 'shout' | 'happy' | 'tired';

interface ToneStyle {
  fill: number;
  edge: number;
  text: string;
  font: string;
  size: number;
}

const TONES: Record<BubbleTone, ToneStyle> = {
  grumble: { fill: 0xfffdf6, edge: 0x1a0a14, text: '#2a1620', font: BODY_FONT, size: 21 },
  happy: { fill: 0xfff4d6, edge: 0x1a0a14, text: '#5a3200', font: BODY_FONT, size: 21 },
  tired: { fill: 0xeef4ff, edge: 0x3a4a6a, text: '#3a4a6a', font: BODY_FONT, size: 19 },
  angry: { fill: 0xffeceb, edge: 0x8a0f12, text: '#b0141a', font: UI_FONT, size: 22 },
  shout: { fill: 0xfff36a, edge: 0x8a0f12, text: '#c0101a', font: UI_FONT, size: 26 },
};

const PAD_X = 16;
const PAD_Y = 10;
const TAIL = 22;

/**
 * A comic speech balloon over the neighbor's head. Only one is shown at a time; a new line replaces
 * the old one. Shouts get a jagged edge and shake; tired lines wobble softly.
 */
export class SpeechBubble extends Phaser.GameObjects.Container {
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private tone: BubbleTone = 'grumble';
  private msLeft = 0;
  private age = 0;
  private bw = 0;
  private bh = 0;

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0);
    this.bg = scene.add.graphics();
    this.label = scene.add.text(0, 0, '', { fontFamily: BODY_FONT, fontStyle: 'bold', align: 'center', wordWrap: { width: 260 } }).setOrigin(0.5);
    this.add([this.bg, this.label]);
    this.setDepth(DEPTH.text - 5).setVisible(false);
    scene.add.existing(this);
  }

  get showing(): boolean {
    return this.visible && this.msLeft > 0;
  }

  say(text: string, tone: BubbleTone, ms = 1500 + text.length * 45): void {
    const s = TONES[tone];
    this.tone = tone;
    this.label.setText(text).setFontFamily(s.font).setFontSize(s.size).setColor(s.text);
    this.bw = Math.max(70, this.label.width + PAD_X * 2);
    this.bh = this.label.height + PAD_Y * 2;
    this.label.setPosition(0, -TAIL - this.bh / 2);
    this.draw(s);
    this.msLeft = ms;
    this.age = 0;
    this.scene.tweens.killTweensOf(this);
    this.setVisible(true).setAlpha(1).setScale(0.2);
    this.scene.tweens.add({ targets: this, scale: 1, duration: 220, ease: 'Back.easeOut' });
  }

  hide(): void {
    this.msLeft = 0;
    this.scene.tweens.killTweensOf(this);
    this.setVisible(false);
  }

  /** Keep the tail pointing at his mouth; the balloon stays on screen. Call every frame. */
  follow(mouthX: number, mouthY: number, dtMs: number): void {
    if (!this.visible) return;
    this.age += dtMs;
    if (this.msLeft > 0) {
      this.msLeft -= dtMs;
      if (this.msLeft <= 0) {
        this.scene.tweens.add({ targets: this, alpha: 0, scale: 0.85, duration: 200, onComplete: () => this.setVisible(false) });
      }
    }
    const half = this.bw / 2;
    // The balloon sits up and to the left, over the lawn: the dogs are the ones being yelled at.
    let x = mouthX - half * 0.55;
    x = Phaser.Math.Clamp(x, half + 8, GAME_WIDTH - half - 8);
    const y = Math.max(mouthY - 18, HUD_HEIGHT + this.bh + TAIL + 6);
    const t = this.age / 1000;
    let jx = 0, jy = 0, rot = 0;
    if (this.tone === 'shout') {
      jx = Math.sin(t * 61) * 2.5;
      jy = Math.cos(t * 53) * 2;
    } else if (this.tone === 'angry') {
      jx = Math.sin(t * 47) * 1.2;
    } else if (this.tone === 'tired') {
      jy = Math.sin(t * 3) * 3;
      rot = Math.sin(t * 2) * 0.03;
    }
    this.setPosition(x + jx, y + jy).setRotation(rot);
    // Point the tail back at the mouth, wherever the balloon ended up.
    this.tailX = Phaser.Math.Clamp(mouthX - x, -half + 18, half - 18);
    if (Math.abs(this.tailX - this.drawnTailX) > 2) this.draw(TONES[this.tone]);
  }

  private tailX = 0;
  private drawnTailX = Number.NaN;

  private draw(s: ToneStyle): void {
    const g = this.bg.clear();
    const w = this.bw, h = this.bh;
    const top = -TAIL - h;
    const tx = this.tailX;
    this.drawnTailX = tx;
    const baseX = Phaser.Math.Clamp(tx * 0.5, -w / 2 + 20, w / 2 - 34);
    const tail = [new Phaser.Math.Vector2(baseX, -TAIL - 2), new Phaser.Math.Vector2(baseX + 22, -TAIL - 2), new Phaser.Math.Vector2(tx, 0)];

    const paint = (grow: number, color: number) => {
      g.fillStyle(color, 1);
      if (this.tone === 'shout') {
        // A jagged shout balloon.
        const pts: Phaser.Math.Vector2[] = [];
        const n = 22;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const r = i % 2 ? 1 : 1.16;
          pts.push(new Phaser.Math.Vector2(Math.cos(a) * (w / 2 + 6 + grow) * r, top + h / 2 + Math.sin(a) * (h / 2 + 8 + grow) * r));
        }
        g.fillPoints(pts, true);
      } else {
        g.fillRoundedRect(-w / 2 - grow, top - grow, w + grow * 2, h + grow * 2, Math.min(22, h / 2) + grow);
      }
      const k = grow * 1.6;
      g.fillTriangle(tail[0].x - k, tail[0].y - 4, tail[1].x + k, tail[1].y - 4, tail[2].x, tail[2].y + k);
    };
    // Drop shadow, outline, then the fill on top.
    g.fillStyle(0x000000, 0.25);
    g.fillRoundedRect(-w / 2 + 3, top + 5, w, h, Math.min(22, h / 2));
    paint(3, s.edge);
    paint(0, s.fill);
  }
}
