import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { SKY } from '../art/skyArt';
import type { GameState } from '../core/GameState';
import type { Weather } from '../systems/WorldClock';
import { COLORS, UI_FONT } from './theme';

const LABEL: Record<Weather, string> = { clear: 'Helder', cloudy: 'Bewolkt', rain: 'Regen', storm: 'Onweer' };

/** A small clock under the top bar: the time of day and the weather, with an icon. */
export class ClockBadge {
  private readonly icon: Phaser.GameObjects.Image;
  private readonly text: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, state: GameState, x: number, y: number) {
    const bg = scene.add.graphics();
    bg.fillStyle(0x0b0614, 0.55);
    bg.fillRoundedRect(x, y - 15, 150, 30, 15);
    this.icon = scene.add.image(x + 18, y, SKY.iconSun).setScale(artScale(1.1));
    this.text = scene.add
      .text(x + 36, y, '', { fontFamily: UI_FONT, fontSize: '15px', color: COLORS.text })
      .setOrigin(0, 0.5)
      .setStroke(COLORS.outline, 4);
    const onChange = ({ hour, weather }: { hour: number; weather: Weather }) => this.show(hour, weather);
    state.events.on('world:changed', onChange);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => state.events.off('world:changed', onChange));
  }

  private show(hour: number, weather: Weather): void {
    const h = Math.floor(hour);
    const m = Math.floor((hour - h) * 6) * 10;
    const night = hour >= 21 || hour < 6;
    const icon = weather === 'storm' ? SKY.iconStorm : weather === 'rain' ? SKY.iconRain : weather === 'cloudy' ? SKY.iconCloud : night ? SKY.iconMoon : SKY.iconSun;
    this.icon.setTexture(icon);
    this.text.setText(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}  ${LABEL[weather]}`);
  }
}
