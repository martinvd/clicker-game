import Phaser from 'phaser';
import { GAME_WIDTH, LAWN, PANEL_TOP } from '../config/layout';
import { ellipse, linear, makeTexture, poly, radial, seeded } from './canvas';

/** Textures for the time of day and the weather. The night sky itself is SCENERY.sky. */
export const SKY = {
  day: 'sky-day',
  dusk: 'sky-dusk',
  /** Hills and the far-away suburb in daylight colors; tinted toward evening and faded out at night. */
  horizon: 'sky-horizon',
  sun: 'sky-sun',
  rain: 'sky-rain',
  /** Lights in the neighbor's house, the same size as SCENERY.house so they sit right on top of it. */
  lampAttic: 'sky-lamp-attic',
  lampBoards: 'sky-lamp-boards',
  lampPorch: 'sky-lamp-porch',
  iconSun: 'sky-icon-sun',
  iconMoon: 'sky-icon-moon',
  iconCloud: 'sky-icon-cloud',
  iconRain: 'sky-icon-rain',
  iconStorm: 'sky-icon-storm',
} as const;

/** Where the attic window sits in the house texture (drawn there by sceneryArt). */
export const ATTIC_WINDOW = { x: 205, y: 86, r: 15 } as const;

export function createSkyTextures(scene: Phaser.Scene): void {
  const W = GAME_WIDTH;
  const H = PANEL_TOP;
  const skyH = LAWN.top + 10;

  makeTexture(scene, SKY.day, W, skyH, (c) => {
    c.fillStyle = linear(c, 0, 0, 0, skyH, [[0, '#3a76cc'], [0.55, '#73afe4'], [1, '#b9dcef']]);
    c.fillRect(0, 0, W, skyH);
  }, 1);
  makeTexture(scene, SKY.dusk, W, skyH, (c) => {
    c.fillStyle = linear(c, 0, 0, 0, skyH, [[0, '#29306c'], [0.4, '#7c4c8c'], [0.75, '#ff875a'], [1, '#ffc477']]);
    c.fillRect(0, 0, W, skyH);
  }, 1);

  // Same shapes as the hills and houses painted into the night sky, so the two line up when they cross-fade.
  makeTexture(scene, SKY.horizon, W, H, (c) => {
    for (const [base, col, amp, seed] of [[360, '#8fb3ad', 40, 1], [395, '#6f9c78', 26, 2]] as const) {
      const r = seeded(seed);
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(0, H);
      for (let x = 0; x <= W; x += 40) c.lineTo(x, base - Math.sin(x / 210 + seed) * amp - r() * 8);
      c.lineTo(W, H);
      c.closePath();
      c.fill();
    }
    const rr = seeded(7);
    for (let x = 20; x < W; x += 70 + rr() * 60) {
      const w = 50 + rr() * 40, h = 30 + rr() * 30, y = 430 - h;
      c.fillStyle = '#8d96aa';
      c.fillRect(x, y, w, h + 20);
      c.fillStyle = '#9a6a62';
      poly(c, [[x - 6, y], [x + w / 2, y - 22], [x + w + 6, y]]);
      c.fill();
      c.fillStyle = 'rgba(40,50,70,0.45)';
      // Keep the random sequence identical to the night version.
      if (rr() > 0.3) c.fillRect(x + 10, y + 10, 8, 8);
      if (rr() > 0.5) c.fillRect(x + w - 20, y + 10, 8, 8);
    }
  }, 1);

  makeTexture(scene, SKY.sun, 260, 260, (c) => {
    c.fillStyle = radial(c, 130, 130, 20, 130, [[0, 'rgba(255,250,220,0.9)'], [0.3, 'rgba(255,230,160,0.35)'], [1, 'rgba(255,210,140,0)']]);
    c.fillRect(0, 0, 260, 260);
    c.fillStyle = radial(c, 122, 122, 4, 40, [[0, '#ffffff'], [1, '#ffe9a6']]);
    ellipse(c, 130, 130, 38, 38);
    c.fill();
  }, 1);

  makeTexture(scene, SKY.rain, 4, 46, (c) => {
    c.fillStyle = linear(c, 0, 0, 0, 46, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0.95)']]);
    c.fillRect(1, 0, 2, 46);
  }, 1);

  // ---------- lamps in the neighbor's house ----------

  const warm = (c: CanvasRenderingContext2D, x: number, y: number, r: number) =>
    radial(c, x, y, 2, r, [[0, '#fff6c8'], [0.55, '#ffcf6a'], [1, '#e08a2a']]);

  makeTexture(scene, SKY.lampAttic, 440, 330, (c) => {
    const { x, y, r } = ATTIC_WINDOW;
    c.fillStyle = warm(c, x, y, r + 4);
    ellipse(c, x, y, r - 2, r - 2);
    c.fill();
    c.strokeStyle = 'rgba(25,12,10,0.9)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(x - r, y);
    c.lineTo(x + r, y);
    c.moveTo(x, y - r);
    c.lineTo(x, y + r);
    c.stroke();
  }, 1);

  // Lamp light leaking out between the planks nailed over the second window.
  makeTexture(scene, SKY.lampBoards, 440, 330, (c) => {
    c.fillStyle = warm(c, 338, 204, 56);
    c.fillRect(302, 172, 72, 64);
    c.fillStyle = '#8a6a44';
    c.strokeStyle = 'rgba(25,12,10,0.9)';
    c.lineWidth = 2;
    for (const [y, r] of [[180, 0.15], [204, -0.1], [226, 0.08]] as const) {
      c.save();
      c.translate(338, y);
      c.rotate(r);
      c.fillRect(-46, -7, 92, 14);
      c.strokeRect(-46, -7, 92, 14);
      c.restore();
    }
  }, 1);

  // Porch light over the door: a bulb and a pool of light down the door.
  makeTexture(scene, SKY.lampPorch, 440, 330, (c) => {
    c.fillStyle = radial(c, 232, 216, 0, 70, [[0, 'rgba(255,230,150,0.75)'], [1, 'rgba(255,190,90,0)']]);
    poly(c, [[214, 214], [250, 214], [292, 330], [172, 330]]);
    c.fill();
    c.fillStyle = '#fff6d0';
    ellipse(c, 232, 214, 6, 6);
    c.fill();
  }, 1);

  // ---------- little weather icons for the clock ----------

  const icon = (key: string, draw: (c: CanvasRenderingContext2D) => void) => makeTexture(scene, key, 32, 32, draw);
  const sun = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    c.strokeStyle = '#ffcf3a';
    c.lineWidth = 2.4;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      c.beginPath();
      c.moveTo(x + Math.cos(a) * (r + 3), y + Math.sin(a) * (r + 3));
      c.lineTo(x + Math.cos(a) * (r + 7), y + Math.sin(a) * (r + 7));
      c.stroke();
    }
    c.fillStyle = '#ffd84a';
    ellipse(c, x, y, r, r);
    c.fill();
  };
  const cloud = (c: CanvasRenderingContext2D, dy: number, col: string) => {
    c.fillStyle = col;
    for (const [x, y, r] of [[11, 19, 6], [17, 15, 8], [23, 19, 6]] as const) {
      ellipse(c, x, y + dy, r, r);
      c.fill();
    }
    c.fillRect(8, 19 + dy, 18, 6);
  };
  icon(SKY.iconSun, (c) => sun(c, 16, 16, 7));
  icon(SKY.iconMoon, (c) => {
    c.fillStyle = '#fff1c4';
    ellipse(c, 16, 16, 10, 10);
    c.fill();
    c.globalCompositeOperation = 'destination-out';
    ellipse(c, 21, 12, 9, 9);
    c.fill();
  });
  icon(SKY.iconCloud, (c) => {
    sun(c, 11, 11, 5);
    cloud(c, 2, '#e8eef6');
  });
  icon(SKY.iconRain, (c) => {
    cloud(c, -4, '#b8c4d4');
    c.strokeStyle = '#7cc4ff';
    c.lineWidth = 2;
    for (const x of [11, 17, 23]) {
      c.beginPath();
      c.moveTo(x, 24);
      c.lineTo(x - 2, 30);
      c.stroke();
    }
  });
  icon(SKY.iconStorm, (c) => {
    cloud(c, -4, '#8a94a6');
    c.fillStyle = '#ffe14a';
    poly(c, [[18, 19], [12, 26], [16, 26], [13, 32], [21, 23], [17, 23]]);
    c.fill();
  });
}
