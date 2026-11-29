import Phaser from 'phaser';
import { createEncounterTextures } from '../art/encounterArt';
import { createFxTextures } from '../art/fxArt';
import { createGardenTextures } from '../art/gardenArt';
import { createIconTextures } from '../art/iconArt';
import { createProjectileTextures } from '../art/neighborArt';
import { createYardTextures } from '../art/yardArt';
import { createSceneryTextures } from '../art/sceneryArt';
import { createSkyTextures } from '../art/skyArt';
import { createStreetTextures } from '../art/streetArt';
import { GameState } from '../core/GameState';
import { DEBUG, exposeForDev } from '../debug';

/**
 * Generates every shared texture (there are no image files in this game), loads the save,
 * then starts the battle with the UI layered on top.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    if (DEBUG.reset) GameState.clearSave();

    const state = new GameState();
    state.load();
    this.registry.set('state', state);
    window.addEventListener('beforeunload', () => state.save());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) state.save();
    });
    exposeForDev('state', state);
    exposeForDev('game', this.game);

    createFxTextures(this);
    createSceneryTextures(this);
    createSkyTextures(this);
    createProjectileTextures(this);
    createYardTextures(this);
    createGardenTextures(this);
    createStreetTextures(this);
    createIconTextures(this);
    createEncounterTextures(this);

    this.scene.start('Battle');
    this.scene.launch('UI');
  }
}
