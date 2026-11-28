import Phaser from 'phaser';

export class MainScene extends Phaser.Scene {
  private clicks = 0;
  private counterText!: Phaser.GameObjects.Text;

  constructor() {
    super('MainScene');
  }

  create(): void {
    const { width, height } = this.scale;

    this.add
      .text(width / 2, 80, 'Clicker Game', { fontFamily: 'sans-serif', fontSize: '48px', color: '#ffffff' })
      .setOrigin(0.5);

    this.counterText = this.add
      .text(width / 2, height - 100, 'Clicks: 0', { fontFamily: 'sans-serif', fontSize: '32px', color: '#ffd166' })
      .setOrigin(0.5);

    const button = this.add.circle(width / 2, height / 2, 100, 0xef476f).setInteractive({ useHandCursor: true });

    button.on('pointerdown', () => {
      this.clicks += 1;
      this.counterText.setText(`Clicks: ${this.clicks}`);
      this.tweens.add({ targets: button, scale: 0.9, duration: 60, yoyo: true });
    });
  }
}
