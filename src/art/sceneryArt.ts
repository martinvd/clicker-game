import Phaser from 'phaser';
import { GAME_WIDTH, LAWN, PANEL_TOP } from '../config/layout';
import { ellipse, linear, makeTexture, outlined, poly, radial, seeded, shade } from './canvas';
import { drawBone } from './fxArt';
import { ATTIC_WINDOW } from './skyArt';

export const SCENERY = {
  sky: 'scenery-sky',
  ground: 'scenery-ground',
  house: 'scenery-house',
  kennel: 'scenery-kennel',
  /** Overlays on the kennel as it wears: first cracks and stains, then holes and loose planks. */
  kennelWorn1: 'scenery-kennel-worn1',
  kennelWorn2: 'scenery-kennel-worn2',
  cloud: 'scenery-cloud',
  windowGlow: 'scenery-window-glow',
  sign: 'scenery-sign',
} as const;

export const KENNEL_ORIGIN = { w: 150, h: 140, ox: 75, oy: 134 } as const;

const OUTLINE = 'rgba(25,12,10,0.9)';

export function createSceneryTextures(scene: Phaser.Scene): void {
  const W = GAME_WIDTH;
  const H = PANEL_TOP;

  makeTexture(scene, SCENERY.sky, W, H, (c) => {
    c.fillStyle = linear(c, 0, 0, 0, LAWN.top, [[0, '#0d0a24'], [0.45, '#3a1c5c'], [0.8, '#b8436b'], [1, '#ff9a5a']]);
    c.fillRect(0, 0, W, H);
    const rnd = seeded(42);
    for (let i = 0; i < 180; i++) {
      const y = rnd() * 300;
      c.fillStyle = `rgba(255,255,255,${(1 - y / 300) * (0.3 + rnd() * 0.7)})`;
      const s = rnd() < 0.08 ? 2.4 : 1.2;
      c.fillRect(rnd() * W, y, s, s);
    }
    // Moon.
    c.fillStyle = radial(c, 820, 150, 30, 190, [[0, 'rgba(255,240,210,0.55)'], [1, 'rgba(255,200,180,0)']]);
    c.fillRect(600, 0, 440, 360);
    c.fillStyle = radial(c, 805, 135, 4, 62, [[0, '#fffaf0'], [1, '#f3d9b8']]);
    ellipse(c, 820, 150, 56, 56);
    c.fill();
    c.fillStyle = 'rgba(190,160,140,0.35)';
    for (const [x, y, r] of [[800, 140, 10], [838, 168, 7], [830, 126, 5], [806, 176, 4]] as const) {
      ellipse(c, x, y, r, r);
      c.fill();
    }
    // Rolling hills on the horizon.
    for (const [base, col, amp, seed] of [[360, '#2a1a4a', 40, 1], [395, '#22143a', 26, 2]] as const) {
      const r = seeded(seed);
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(0, H);
      for (let x = 0; x <= W; x += 40) c.lineTo(x, base - Math.sin(x / 210 + seed) * amp - r() * 8);
      c.lineTo(W, H);
      c.closePath();
      c.fill();
    }
    // Far-away suburb silhouettes with lit windows.
    const rr = seeded(7);
    for (let x = 20; x < W; x += 70 + rr() * 60) {
      const w = 50 + rr() * 40, h = 30 + rr() * 30, y = 430 - h;
      c.fillStyle = '#1a0f2c';
      c.fillRect(x, y, w, h + 20);
      poly(c, [[x - 6, y], [x + w / 2, y - 22], [x + w + 6, y]]);
      c.fill();
      c.fillStyle = 'rgba(255,200,110,0.75)';
      if (rr() > 0.3) c.fillRect(x + 10, y + 10, 8, 8);
      if (rr() > 0.5) c.fillRect(x + w - 20, y + 10, 8, 8);
    }
  }, 1);

  makeTexture(scene, SCENERY.ground, W, H - LAWN.top + 40, (c, w, h) => {
    // Picket fence along the back of the lawn, broken in places.
    const fenceY = 0;
    for (let x = 0; x < W; x += 26) {
      if ((x > 600 && x < 720) || (x > 980 && x < 1030)) continue;
      const tilt = Math.sin(x * 0.7) * 0.06 + (x > 900 ? Math.sin(x) * 0.12 : 0);
      c.save();
      c.translate(x + 10, fenceY + 46);
      c.rotate(tilt);
      c.fillStyle = x > 820 ? '#8c7a66' : '#e9e2d6';
      c.strokeStyle = OUTLINE;
      c.lineWidth = 1.5;
      poly(c, [[-9, 0], [-9, -36], [0, -46], [9, -36], [9, 0]]);
      c.fill();
      c.stroke();
      c.restore();
    }
    c.fillStyle = '#c9c0b2';
    c.fillRect(0, 18, 600, 6);
    c.fillStyle = '#6d5f50';
    c.fillRect(1030, 18, W - 1030, 6);

    // The lawn: lush and striped on our side, scorched and dead near the neighbor.
    const top = 40;
    c.fillStyle = linear(c, 0, 0, W, 0, [[0, '#3f9b45'], [0.45, '#3a8c3e'], [0.62, '#6b7a2e'], [0.78, '#7d6a32'], [1, '#5e4a2a']]);
    c.fillRect(0, top, w, h - top);
    c.fillStyle = linear(c, 0, top, 0, h, [[0, 'rgba(0,0,0,0.35)'], [0.25, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.25)']]);
    c.fillRect(0, top, w, h - top);
    for (let i = 0; i < 9; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
      poly(c, [[i * 80, top], [i * 80 + 80, top], [i * 80 + 40, h], [i * 80 - 40, h]]);
      c.fill();
    }
    const rnd = seeded(11);
    // Grass tufts.
    for (let i = 0; i < 520; i++) {
      const x = rnd() * W, y = top + 6 + rnd() * (h - top - 10);
      const dead = x / W;
      c.strokeStyle = dead > 0.6 ? `rgba(${150 + rnd() * 40},${120 + rnd() * 30},60,0.8)` : `rgba(${80 + rnd() * 40},${170 + rnd() * 50},${70 + rnd() * 30},0.8)`;
      c.lineWidth = 1.6;
      for (let k = -1; k <= 1; k++) {
        c.beginPath();
        c.moveTo(x + k * 2, y);
        c.lineTo(x + k * 4 + (rnd() - 0.5) * 3, y - 5 - rnd() * 6);
        c.stroke();
      }
    }
    // Dirt patches and trash on the neighbor's side.
    for (let i = 0; i < 9; i++) {
      c.fillStyle = 'rgba(70,45,25,0.5)';
      ellipse(c, 1000 + rnd() * 560, top + 30 + rnd() * (h - top - 50), 20 + rnd() * 40, 6 + rnd() * 10);
      c.fill();
    }
    // Flowers on our side.
    for (let i = 0; i < 40; i++) {
      const x = rnd() * 700, y = top + 10 + rnd() * (h - top - 20);
      c.fillStyle = ['#ffd6e8', '#fff3a0', '#ffffff', '#ffb3c1'][i % 4];
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        ellipse(c, x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.6, 2, 2);
        c.fill();
      }
      c.fillStyle = '#ffb000';
      ellipse(c, x, y, 1.5, 1.5);
      c.fill();
    }
  }, 1);

  makeTexture(scene, SCENERY.house, 440, 330, (c) => drawNeighborHouse(c), 1);
  makeTexture(scene, SCENERY.windowGlow, 120, 120, (c) => {
    c.fillStyle = radial(c, 60, 60, 0, 60, [[0, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]);
    c.fillRect(0, 0, 120, 120);
  }, 1);
  makeTexture(scene, SCENERY.cloud, 260, 90, (c) => {
    for (const [x, y, r] of [[70, 58, 34], [120, 44, 44], [178, 56, 34], [214, 64, 22], [40, 66, 22]] as const) {
      c.fillStyle = radial(c, x, y - 10, 4, r + 6, [[0, 'rgba(255,220,235,0.55)'], [1, 'rgba(160,110,170,0)']]);
      ellipse(c, x, y, r + 6, r * 0.9 + 6);
      c.fill();
    }
  }, 1);
  makeTexture(scene, SCENERY.kennel, KENNEL_ORIGIN.w, KENNEL_ORIGIN.h, (c) => drawKennel(c));
  makeTexture(scene, SCENERY.kennelWorn1, KENNEL_ORIGIN.w, KENNEL_ORIGIN.h, (c) => drawKennelWear(c, 1));
  makeTexture(scene, SCENERY.kennelWorn2, KENNEL_ORIGIN.w, KENNEL_ORIGIN.h, (c) => drawKennelWear(c, 2));
  makeTexture(scene, SCENERY.sign, 120, 90, (c) => {
    c.fillStyle = '#5a3d22';
    c.fillRect(56, 40, 8, 50);
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(4, 6, 112, 44, 4);
    }], '#d8c39a', OUTLINE, 2);
    c.fillStyle = '#a3241a';
    c.font = 'bold 12px "Arial Black", Impact, sans-serif';
    c.textAlign = 'center';
    c.fillText('BLIJF VAN', 60, 25);
    c.fillText('MIJN GAZON!!', 60, 42);
  }, 2);
}

function drawNeighborHouse(c: CanvasRenderingContext2D) {
  const wall = linear(c, 0, 90, 0, 330, [[0, '#5a4a5e'], [1, '#2e2434']]);
  // Body.
  outlined(c, [() => poly(c, [[40, 120], [420, 130], [424, 330], [36, 330]])], wall, OUTLINE, 3);
  // Siding lines.
  c.strokeStyle = 'rgba(0,0,0,0.25)';
  c.lineWidth = 2;
  for (let y = 140; y < 330; y += 16) {
    c.beginPath();
    c.moveTo(40, y);
    c.lineTo(422, y + 6);
    c.stroke();
  }
  // Crooked roof.
  outlined(c, [() => poly(c, [[10, 132], [210, 20], [440, 140]])], linear(c, 0, 20, 0, 140, [[0, '#3c2026'], [1, '#22121a']]), OUTLINE, 3);
  c.strokeStyle = 'rgba(255,255,255,0.08)';
  for (let i = 1; i < 6; i++) {
    c.beginPath();
    c.moveTo(10 + i * 34, 132 - i * 19);
    c.lineTo(440 - i * 38, 140 - i * 20);
    c.stroke();
  }
  // Missing shingles.
  c.fillStyle = '#120a0e';
  poly(c, [[280, 90], [300, 92], [296, 104], [276, 102]]);
  c.fill();
  // Round attic window; its lamp goes on in the evening (see SKY.lampAttic).
  outlined(c, [() => ellipse(c, ATTIC_WINDOW.x, ATTIC_WINDOW.y, ATTIC_WINDOW.r, ATTIC_WINDOW.r)], '#1a1420', OUTLINE, 3);
  c.strokeStyle = OUTLINE;
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(ATTIC_WINDOW.x - ATTIC_WINDOW.r, ATTIC_WINDOW.y);
  c.lineTo(ATTIC_WINDOW.x + ATTIC_WINDOW.r, ATTIC_WINDOW.y);
  c.moveTo(ATTIC_WINDOW.x, ATTIC_WINDOW.y - ATTIC_WINDOW.r);
  c.lineTo(ATTIC_WINDOW.x, ATTIC_WINDOW.y + ATTIC_WINDOW.r);
  c.stroke();
  // Chimney.
  outlined(c, [() => poly(c, [[300, 40], [330, 40], [330, 90], [300, 74]])], '#6b3a32', OUTLINE, 2);
  // Windows: one lit by a sickly TV glow, one boarded up.
  outlined(c, [() => c.rect(90, 170, 80, 70)], '#3dff9a', OUTLINE, 3);
  c.fillStyle = radial(c, 130, 205, 4, 60, [[0, '#d9fff0'], [0.5, '#4dffb0'], [1, '#1d8f5a']]);
  c.fillRect(90, 170, 80, 70);
  c.strokeStyle = OUTLINE;
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(130, 170);
  c.lineTo(130, 240);
  c.moveTo(90, 205);
  c.lineTo(170, 205);
  c.stroke();
  // Silhouette of an armchair in the window.
  c.fillStyle = 'rgba(10,30,20,0.7)';
  c.beginPath();
  c.roundRect(110, 210, 40, 30, 6);
  c.fill();
  outlined(c, [() => c.rect(300, 170, 76, 68)], '#140c12', OUTLINE, 3);
  c.fillStyle = '#8a6a44';
  c.strokeStyle = OUTLINE;
  c.lineWidth = 2;
  for (const [y, r] of [[180, 0.15], [204, -0.1], [226, 0.08]] as const) {
    c.save();
    c.translate(338, y);
    c.rotate(r);
    c.fillRect(-46, -7, 92, 14);
    c.strokeRect(-46, -7, 92, 14);
    c.restore();
  }
  // Door with a grumpy porch light.
  outlined(c, [() => {
    c.beginPath();
    c.roundRect(200, 230, 64, 100, [24, 24, 0, 0]);
  }], '#4a2a1c', OUTLINE, 3);
  c.fillStyle = '#d4a017';
  ellipse(c, 252, 284, 4, 4);
  c.fill();
  c.fillStyle = radial(c, 232, 220, 0, 40, [[0, 'rgba(255,200,90,0.9)'], [1, 'rgba(255,160,60,0)']]);
  ellipse(c, 232, 220, 40, 30);
  c.fill();
  // Satellite dish.
  c.fillStyle = '#9aa0a6';
  ellipse(c, 380, 120, 22, 12, -0.6);
  c.fill();
  c.strokeStyle = OUTLINE;
  c.stroke();
}

function drawKennel(c: CanvasRenderingContext2D) {
  const { ox } = KENNEL_ORIGIN;
  const wood = linear(c, 0, 50, 0, 134, [[0, '#d38b4a'], [1, '#8a4f22']]);
  // Body.
  outlined(c, [() => poly(c, [[ox - 56, 56], [ox + 56, 56], [ox + 56, 132], [ox - 56, 132]])], wood, OUTLINE, 3);
  c.strokeStyle = 'rgba(70,30,10,0.45)';
  c.lineWidth = 2;
  for (let x = ox - 56 + 16; x < ox + 56; x += 16) {
    c.beginPath();
    c.moveTo(x, 58);
    c.lineTo(x, 132);
    c.stroke();
  }
  // Roof.
  const roof = linear(c, 0, 8, 0, 70, [[0, '#ff5d5d'], [1, '#b3202a']]);
  outlined(c, [() => poly(c, [[ox - 72, 66], [ox, 8], [ox + 72, 66], [ox + 64, 74], [ox, 22], [ox - 64, 74]])], roof, OUTLINE, 3);
  c.strokeStyle = 'rgba(255,255,255,0.35)';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(ox - 60, 62);
  c.lineTo(ox - 2, 14);
  c.stroke();
  // Door arch.
  c.fillStyle = radial(c, ox, 120, 4, 46, [[0, '#2a1208'], [1, '#0a0402']]);
  c.strokeStyle = OUTLINE;
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(ox - 28, 132);
  c.lineTo(ox - 28, 98);
  c.arc(ox, 98, 28, Math.PI, 0);
  c.lineTo(ox + 28, 132);
  c.closePath();
  c.fill();
  c.stroke();
  // Bone plaque.
  drawBone(c, ox, 44, 30, 13, '#fff1cf', OUTLINE);
  // Food bowl.
  outlined(c, [() => {
    c.beginPath();
    c.ellipse(ox + 46, 130, 13, 6, 0, 0, Math.PI);
    c.closePath();
  }], '#3d7bd9', OUTLINE, 2);
  c.fillStyle = shade('#b0743a', 1);
  ellipse(c, ox + 46, 129, 11, 3);
  c.fill();
}

/** Damage drawn over the kennel: stage 1 cracks, stains and a chipped roof; stage 2 holes, a loose plank and cobwebs. */
function drawKennelWear(c: CanvasRenderingContext2D, stage: 1 | 2) {
  const { ox } = KENNEL_ORIGIN;
  const rnd = seeded(stage * 77);
  const crack = (x: number, y: number, len: number) => {
    c.beginPath();
    c.moveTo(x, y);
    let cx = x;
    let cy = y;
    for (let i = 0; i < 4; i++) {
      cx += (rnd() - 0.5) * 10;
      cy += len / 4;
      c.lineTo(cx, cy);
    }
    c.stroke();
  };
  if (stage === 1) {
    // Grimy stains.
    c.fillStyle = 'rgba(60,40,20,0.35)';
    ellipse(c, ox - 36, 118, 14, 9);
    c.fill();
    ellipse(c, ox + 34, 88, 10, 14);
    c.fill();
    // Cracks in the planks.
    c.strokeStyle = 'rgba(35,15,5,0.9)';
    c.lineWidth = 2;
    crack(ox - 44, 62, 34);
    crack(ox + 40, 66, 40);
    crack(ox - 20, 76, 20);
    // Chipped roof edge.
    c.fillStyle = '#3a1410';
    poly(c, [[ox + 38, 41], [ox + 50, 50], [ox + 44, 54], [ox + 34, 46]]);
    c.fill();
    // A bent nail.
    c.strokeStyle = '#9a9a9a';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(ox - 50, 92);
    c.lineTo(ox - 44, 88);
    c.lineTo(ox - 44, 82);
    c.stroke();
    return;
  }
  // A hole in the wall.
  c.fillStyle = '#140804';
  c.strokeStyle = OUTLINE;
  c.lineWidth = 2;
  poly(c, [[ox + 32, 80], [ox + 44, 76], [ox + 52, 86], [ox + 48, 102], [ox + 36, 104], [ox + 30, 92]]);
  c.fill();
  c.stroke();
  // A chunk out of the roof.
  poly(c, [[ox - 20, 26], [ox - 6, 18], [ox + 2, 30], [ox - 10, 40], [ox - 24, 36]]);
  c.fillStyle = '#1c0a08';
  c.fill();
  c.stroke();
  // Moss creeping up from the ground.
  c.fillStyle = 'rgba(80,130,50,0.8)';
  for (let i = 0; i < 9; i++) {
    ellipse(c, ox - 54 + rnd() * 108, 128 - rnd() * 8, 5 + rnd() * 6, 3 + rnd() * 3);
    c.fill();
  }
  // A loose plank hanging off one nail.
  c.save();
  c.translate(ox - 46, 64);
  c.rotate(0.5);
  outlined(c, [() => c.rect(-4, 0, 13, 52)], '#a9682f', OUTLINE, 2);
  c.fillStyle = '#9a9a9a';
  ellipse(c, 2, 4, 2, 2);
  c.fill();
  c.restore();
  // Cobweb in the corner under the roof.
  c.strokeStyle = 'rgba(235,235,235,0.75)';
  c.lineWidth = 1;
  const wx = ox + 56;
  const wy = 58;
  for (let a = 0; a <= 4; a++) {
    const ang = Math.PI / 2 + (a / 4) * (Math.PI / 2);
    c.beginPath();
    c.moveTo(wx, wy);
    c.lineTo(wx + Math.cos(ang) * 22, wy + Math.sin(ang) * 22);
    c.stroke();
  }
  for (const r of [8, 15, 22]) {
    c.beginPath();
    c.arc(wx, wy, r, Math.PI / 2, Math.PI);
    c.stroke();
  }
}
