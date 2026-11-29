import Phaser from 'phaser';
import { ellipse, linear, makeTexture, outlined, poly, seeded, shade } from './canvas';

/** Things on the lawn that react to the dogs: flower clumps and plastic garden chairs. */
export const GARDEN = {
  chairOurs: 'garden-chair-ours',
  chairHis: 'garden-chair-his',
} as const;

export const FLOWER_COLORS = ['#ffd6e8', '#fff3a0', '#ffffff', '#ffb3c1'] as const;
export const FLOWER_SIZE = { w: 30, h: 34 };
export const FLOWER_FLAT_SIZE = { w: 36, h: 14 };
export const CHAIR_SIZE = { w: 52, h: 66 };

/** One upright and one trampled texture per flower color. */
export const flowerKey = (color: number, flat: boolean) => `garden-flower-${color}${flat ? '-flat' : ''}`;

const OUTLINE = 'rgba(25,12,10,0.9)';
const STEM = '#3f8a3a';

export function createGardenTextures(scene: Phaser.Scene): void {
  FLOWER_COLORS.forEach((petal, i) => {
    makeTexture(scene, flowerKey(i, false), FLOWER_SIZE.w, FLOWER_SIZE.h, (c, w, h) => drawFlowerClump(c, w, h, petal, i));
    makeTexture(scene, flowerKey(i, true), FLOWER_FLAT_SIZE.w, FLOWER_FLAT_SIZE.h, (c, w, h) => drawFlatClump(c, w, h, petal, i));
  });
  makeTexture(scene, GARDEN.chairOurs, CHAIR_SIZE.w, CHAIR_SIZE.h, (c) => drawChair(c, '#f4f3ee', false));
  makeTexture(scene, GARDEN.chairHis, CHAIR_SIZE.w, CHAIR_SIZE.h, (c) => drawChair(c, '#8fa77a', true));
}

function blossom(c: CanvasRenderingContext2D, x: number, y: number, r: number, petal: string): void {
  c.fillStyle = shade(petal, 0.75);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
    ellipse(c, x + Math.cos(a) * r, y + Math.sin(a) * r + 0.6, r * 0.8, r * 0.8);
    c.fill();
  }
  c.fillStyle = petal;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
    ellipse(c, x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, r * 0.75);
    c.fill();
  }
  c.fillStyle = '#ffb000';
  ellipse(c, x, y, r * 0.55, r * 0.55);
  c.fill();
}

function drawFlowerClump(c: CanvasRenderingContext2D, w: number, h: number, petal: string, seed: number): void {
  const rnd = seeded(31 + seed * 7);
  const base = h - 1;
  // Leaves at the foot.
  c.fillStyle = '#2f7a34';
  for (const [dx, rot] of [[-6, -0.7], [5, 0.8], [0, -0.1]] as const) {
    ellipse(c, w / 2 + dx, base - 4, 7, 2.6, rot);
    c.fill();
  }
  const heads: Array<[number, number]> = [];
  const stems = 3 + Math.floor(rnd() * 2);
  c.strokeStyle = STEM;
  c.lineWidth = 1.6;
  for (let i = 0; i < stems; i++) {
    const tx = 5 + ((i + 0.5) / stems) * (w - 10) + (rnd() - 0.5) * 3;
    const ty = 6 + rnd() * 9;
    c.beginPath();
    c.moveTo(w / 2 + (rnd() - 0.5) * 4, base);
    c.quadraticCurveTo(w / 2 + (tx - w / 2) * 0.2, (base + ty) / 2, tx, ty);
    c.stroke();
    heads.push([tx, ty]);
  }
  for (const [x, y] of heads) blossom(c, x, y, 2.9, petal);
}

function drawFlatClump(c: CanvasRenderingContext2D, w: number, h: number, petal: string, seed: number): void {
  const rnd = seeded(57 + seed * 5);
  const base = h - 2;
  // Bent stems lying in the grass, a squashed leaf, petals scattered around.
  c.fillStyle = 'rgba(30,60,20,0.35)';
  ellipse(c, w / 2, base, w / 2 - 2, 3);
  c.fill();
  c.strokeStyle = shade(STEM, 0.8);
  c.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    const dir = i % 2 ? 1 : -1;
    c.beginPath();
    c.moveTo(w / 2, base);
    c.quadraticCurveTo(w / 2 + dir * 6, base - 4 - rnd() * 3, w / 2 + dir * (9 + rnd() * 8), base - 1 - rnd() * 3);
    c.stroke();
  }
  c.fillStyle = '#2b6a2e';
  ellipse(c, w / 2 + 3, base - 1, 7, 2, 0.15);
  c.fill();
  c.fillStyle = petal;
  for (let i = 0; i < 9; i++) {
    ellipse(c, 3 + rnd() * (w - 6), 3 + rnd() * (h - 5), 1.6, 1.1, rnd() * 3);
    c.fill();
  }
  blossom(c, w / 2 - 8, base - 3, 2.1, petal);
}

/** A plastic garden chair seen from the side, facing left. His one is faded green and stained. */
function drawChair(c: CanvasRenderingContext2D, color: string, grubby: boolean): void {
  const dark = shade(color, 0.72);
  const lw = 1.6;
  // The far legs, a little darker and offset.
  outlined(c, [
    () => poly(c, [[13, 40], [17, 40], [11, 65], [7, 65]]),
    () => poly(c, [[38, 40], [42, 40], [48, 65], [44, 65]]),
  ], dark, OUTLINE, lw);
  // Backrest, seat and near legs.
  outlined(c, [
    () => {
      c.beginPath();
      c.moveTo(36, 38);
      c.lineTo(40, 6);
      c.quadraticCurveTo(44, 1, 48, 5);
      c.lineTo(44, 40);
      c.closePath();
    },
    () => {
      c.beginPath();
      c.roundRect(6, 35, 40, 7, 3);
    },
    () => poly(c, [[9, 40], [14, 40], [7, 66], [2, 66]]),
    () => poly(c, [[36, 40], [41, 40], [45, 66], [40, 66]]),
  ], linear(c, 0, 0, 52, 0, [[0, color], [1, shade(color, 0.88)]]), OUTLINE, lw);
  // Armrest curling from the back down to the front of the seat.
  c.strokeStyle = OUTLINE;
  c.lineWidth = 5.4;
  c.beginPath();
  c.moveTo(41, 20);
  c.quadraticCurveTo(14, 18, 9, 36);
  c.stroke();
  c.strokeStyle = color;
  c.lineWidth = 2.6;
  c.stroke();
  // Slots in the backrest.
  c.fillStyle = dark;
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.roundRect(41.5 - i * 0.4, 10 + i * 8, 2.4, 5, 1);
    c.fill();
  }
  c.fillStyle = 'rgba(255,255,255,0.45)';
  c.fillRect(9, 36, 30, 1.4);
  if (grubby) {
    c.fillStyle = 'rgba(70,45,20,0.45)';
    ellipse(c, 24, 38, 7, 2);
    c.fill();
    ellipse(c, 44, 16, 2, 4);
    c.fill();
  }
}
