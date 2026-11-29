import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './config/layout';
import { DEBUG } from './debug';
import { BattleScene } from './scenes/BattleScene';
import { BootScene } from './scenes/BootScene';
import { UIScene } from './scenes/UIScene';

new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'game',
  backgroundColor: '#0b0614',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
  },
  render: { antialias: true, maxTextures: DEBUG.maxTextures },
  // All sound is synthesized by our own engine (src/audio/Sfx.ts).
  audio: { noAudio: true },
  scene: [BootScene, BattleScene, UIScene],
});
