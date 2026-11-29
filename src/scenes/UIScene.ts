import Phaser from 'phaser';
import type { GameState } from '../core/GameState';
import { Banner } from '../ui/Banner';
import { BossCounter } from '../ui/BossCounter';
import { CardPicker } from '../ui/CardPicker';
import { ClockBadge } from '../ui/ClockBadge';
import { GameMenu } from '../ui/GameMenu';
import { Hud } from '../ui/Hud';
import { HUD_HEIGHT } from '../config/layout';
import { MoveButton } from '../ui/MoveButton';
import { UpgradePanel } from '../ui/UpgradePanel';

/**
 * The interface layer, drawn above the battle in its own scene so camera shake,
 * slow motion and bloom on the battlefield never touch the HUD or the shop.
 */
export class UIScene extends Phaser.Scene {
  private hud!: Hud;
  private panel!: UpgradePanel;
  private moveButton!: MoveButton;

  constructor() {
    super('UI');
  }

  create(): void {
    const state = this.registry.get('state') as GameState;
    this.hud = new Hud(this, state);
    this.panel = new UpgradePanel(this, state);
    new ClockBadge(this, state, 14, HUD_HEIGHT + 24);
    const banner = new Banner(this, 230);
    state.events.on('banner', ({ title, subtitle, color }) => banner.show(title, subtitle, color));
    const menu = new GameMenu(
      this,
      state,
      1210,
      39,
      () => {
        state.wipe();
        // Let the crash of the old kennels ring out for a moment, then start over from scratch.
        window.setTimeout(() => window.location.reload(), 400);
      },
      () => {
        if (state.moveOut()) window.setTimeout(() => window.location.reload(), 500);
      },
    );
    this.moveButton = new MoveButton(this, state, () => menu.openMove());
    new BossCounter(this, state);
    const picker = new CardPicker(this, state);
    // The fight waits while you pick a card.
    picker.onOpenChange = (open) => {
      if (open) this.scene.pause('Battle');
      else this.scene.resume('Battle');
    };
    this.panel.locked = () => picker.isOpen;
  }

  update(time: number, delta: number): void {
    this.hud.update(delta);
    this.moveButton.update();
    this.panel.update(time);
  }
}
