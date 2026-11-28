import Phaser from 'phaser';
import { GAME_WIDTH } from '../config/layout';
import { UI_FONT } from './theme';

/** Big announcement text that slams in and fades out: "EVICTED!", "FRENZY!", "NEW BREED!". */
export class Banner {
  private readonly scene: Phaser.Scene;
  private readonly title: Phaser.GameObjects.Text;
  private readonly subtitle: Phaser.GameObjects.Text;
  private readonly band: Phaser.GameObjects.Rectangle;
  private queue: Array<{ title: string; subtitle?: string; color: number }> = [];
  private busy = false;

  constructor(scene: Phaser.Scene, y: number) {
    this.scene = scene;
    this.band = scene.add.rectangle(GAME_WIDTH / 2, y + 18, GAME_WIDTH, 120, 0x000000, 0.45).setAlpha(0);
    this.title = scene.add
      .text(GAME_WIDTH / 2, y, '', { fontFamily: UI_FONT, fontSize: '72px', color: '#ffffff' })
      .setOrigin(0.5)
      .setStroke('#1a0a14', 12)
      .setShadow(0, 6, 'rgba(0,0,0,0.6)', 8, true, true)
      .setAlpha(0);
    this.subtitle = scene.add
      .text(GAME_WIDTH / 2, y + 56, '', { fontFamily: UI_FONT, fontSize: '26px', color: '#ffffff' })
      .setOrigin(0.5)
      .setStroke('#1a0a14', 7)
      .setAlpha(0);
  }

  show(title: string, subtitle: string | undefined, color: number): void {
    // Only queue a couple; stale announcements are worse than skipped ones.
    if (this.queue.length >= 2) this.queue.shift();
    this.queue.push({ title, subtitle, color });
    if (!this.busy) this.next();
  }

  private next(): void {
    const item = this.queue.shift();
    if (!item) {
      this.busy = false;
      return;
    }
    this.busy = true;
    const hex = `#${item.color.toString(16).padStart(6, '0')}`;
    this.title.setText(item.title).setColor(hex).setScale(2.6).setAlpha(0).setAngle(-6);
    this.subtitle.setText(item.subtitle ?? '').setAlpha(0).setY(this.title.y + 70);
    this.scene.tweens.add({ targets: this.band, alpha: 1, duration: 150 });
    this.scene.tweens.add({ targets: this.title, scale: 1, alpha: 1, angle: 0, duration: 260, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: this.subtitle, alpha: 1, y: this.title.y + 56, delay: 140, duration: 220, ease: 'Quad.easeOut' });
    this.scene.tweens.add({
      targets: [this.title, this.subtitle, this.band],
      alpha: 0,
      delay: 1300,
      duration: 300,
      onComplete: () => this.next(),
    });
  }
}
