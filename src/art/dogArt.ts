import Phaser from 'phaser';
import type { DogBreed, DogLook } from '../config/breeds';
import { ellipse, linear, makeTexture, outlined, poly, radial, shade } from './canvas';

/**
 * Dogs are rigs of separate parts (body, head, legs, tail) so they can be animated procedurally.
 * Each breed gets its own set of part textures. Pivot points are documented as DOG_RIG and are
 * relative to each texture's top-left, in logical pixels.
 */
export const DOG_PARTS = {
  body: { w: 120, h: 80, ox: 60, oy: 40 },
  head: { w: 112, h: 96, ox: 30, oy: 60 },
  leg: { w: 24, h: 48, ox: 12, oy: 6 },
  tail: { w: 56, h: 40, ox: 6, oy: 26 },
} as const;

export const dogKey = (tier: number, part: 'body' | 'head' | 'headBite' | 'leg' | 'tail') => `dog-${tier}-${part}`;

const OUTLINE = 'rgba(25,12,8,0.9)';

export function createDogTextures(scene: Phaser.Scene, breed: DogBreed): void {
  const L = breed.look;
  const t = breed.tier;
  const P = DOG_PARTS;
  makeTexture(scene, dogKey(t, 'body'), P.body.w, P.body.h, (c) => drawBody(c, L));
  makeTexture(scene, dogKey(t, 'head'), P.head.w, P.head.h, (c) => drawHead(c, L, false));
  makeTexture(scene, dogKey(t, 'headBite'), P.head.w, P.head.h, (c) => drawHead(c, L, true));
  makeTexture(scene, dogKey(t, 'leg'), P.leg.w, P.leg.h, (c) => drawLeg(c, L));
  makeTexture(scene, dogKey(t, 'tail'), P.tail.w, P.tail.h, (c) => drawTail(c, L));
}

/** Body size in logical pixels, also used to place the legs and head. */
export function bodySize(look: DogLook) {
  return { w: 70 + look.bulk * 14, h: 30 + look.bulk * 18 };
}

function drawBody(c: CanvasRenderingContext2D, L: DogLook) {
  const { w: bw, h: bh } = bodySize(L);
  const cx = 60, cy = 40;
  const fill = linear(c, 0, cy - bh / 2, 0, cy + bh / 2, [[0, shade(L.fur, 1.15)], [0.55, L.fur], [1, L.furDark]]);
  outlined(c, [
    () => ellipse(c, cx, cy, bw / 2, bh / 2),
    () => ellipse(c, cx + bw * 0.3, cy - 1, bh * 0.5, bh * 0.54),
    () => ellipse(c, cx - bw * 0.3, cy - 2, bh * 0.46, bh * 0.5),
  ], fill, OUTLINE, 2.5);

  c.save();
  // Clip further detail to the body silhouette.
  c.beginPath();
  c.ellipse(cx, cy, bw / 2, bh / 2, 0, 0, Math.PI * 2);
  c.ellipse(cx + bw * 0.3, cy - 1, bh * 0.5, bh * 0.54, 0, 0, Math.PI * 2);
  c.ellipse(cx - bw * 0.3, cy - 2, bh * 0.46, bh * 0.5, 0, 0, Math.PI * 2);
  c.clip();

  // Belly / tan underside.
  c.fillStyle = L.belly;
  ellipse(c, cx + 4, cy + bh * 0.42, bw * 0.42, bh * 0.3);
  c.fill();
  if (L.markings === 'tan') {
    ellipse(c, cx + bw * 0.4, cy + bh * 0.1, bh * 0.28, bh * 0.4);
    c.fill();
  }
  if (L.markings === 'spots') {
    c.fillStyle = shade(L.furDark, 0.85);
    ellipse(c, cx - bw * 0.12, cy - bh * 0.18, bh * 0.28, bh * 0.22, 0.3);
    c.fill();
    ellipse(c, cx + bw * 0.16, cy - bh * 0.3, bh * 0.16, bh * 0.12);
    c.fill();
  }
  if (L.markings === 'flames') {
    // Glowing cracks of lava along the flank.
    c.strokeStyle = '#ffb02e';
    c.shadowColor = '#ff4800';
    c.shadowBlur = 8;
    c.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      const x = cx - bw * 0.35 + i * bw * 0.2;
      c.beginPath();
      c.moveTo(x, cy + bh * 0.4);
      c.lineTo(x + 6, cy + 2);
      c.lineTo(x + 1, cy - 4);
      c.lineTo(x + 8, cy - bh * 0.4);
      c.stroke();
    }
    c.shadowBlur = 0;
  }
  // Top-light sheen.
  c.fillStyle = 'rgba(255,255,255,0.18)';
  ellipse(c, cx - 4, cy - bh * 0.32, bw * 0.36, bh * 0.14);
  c.fill();
  if (L.scars) {
    c.strokeStyle = 'rgba(255,190,190,0.75)';
    c.lineWidth = 1.6;
    for (const [x, y] of [[-0.1, -0.15], [0.05, 0.05]] as const) {
      c.beginPath();
      c.moveTo(cx + bw * x - 6, cy + bh * y - 6);
      c.lineTo(cx + bw * x + 6, cy + bh * y + 6);
      c.stroke();
      for (let k = -1; k <= 1; k++) {
        c.beginPath();
        c.moveTo(cx + bw * x + k * 4 - 2, cy + bh * y + k * 4 + 2);
        c.lineTo(cx + bw * x + k * 4 + 2, cy + bh * y + k * 4 - 2);
        c.stroke();
      }
    }
  }
  c.restore();

  // Armor plates on the back.
  if (L.collar === 'armor') {
    for (let i = 0; i < 3; i++) {
      const x = cx - bw * 0.3 + i * bw * 0.24;
      c.fillStyle = linear(c, 0, cy - bh / 2 - 4, 0, cy - bh * 0.1, [[0, '#9aa3ad'], [1, '#3b4148']]);
      c.strokeStyle = OUTLINE;
      c.lineWidth = 2;
      c.beginPath();
      c.ellipse(x, cy - bh * 0.32, bw * 0.13, bh * 0.22, 0, Math.PI, 0);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#d9dde2';
      poly(c, [[x - 4, cy - bh * 0.5], [x, cy - bh * 0.5 - 11], [x + 4, cy - bh * 0.5]]);
      c.fill();
      c.stroke();
    }
  }
}

function drawHead(c: CanvasRenderingContext2D, L: DogLook, bite: boolean) {
  const r = 20 + L.bulk * 3;
  const hx = 42, hy = 44;
  const snoutLen = 10 + L.snout * 16;
  const snoutX = hx + r * 0.7 + snoutLen * 0.5;
  const snoutY = hy + 7;
  const snoutRx = 10 + snoutLen * 0.55 + L.bulk * 3;
  const snoutRy = 9 + L.bulk * 4 - L.snout * 1.5;
  const fill = linear(c, 0, hy - r, 0, hy + r, [[0, shade(L.fur, 1.15)], [0.6, L.fur], [1, L.furDark]]);

  // Back ear (behind the skull).
  drawEar(c, L, hx - 4, hy - r * 0.6, true);

  // Lower jaw when biting: hinged under the snout.
  if (bite) {
    c.save();
    c.translate(hx + r * 0.3, snoutY + 2);
    c.rotate(0.55);
    // Mouth interior.
    c.fillStyle = '#5a0f16';
    poly(c, [[-4, -6], [snoutLen + r * 0.6, -14], [snoutLen + r * 0.6, 4], [-4, 6]]);
    c.fill();
    outlined(c, [() => ellipse(c, snoutLen * 0.55 + 6, 6, snoutRx * 0.9, snoutRy * 0.55)], L.furDark, OUTLINE, 2.2);
    // Bottom teeth.
    c.fillStyle = '#fffbea';
    const n = 3 + Math.round(L.teeth * 3);
    for (let i = 0; i < n; i++) {
      const x = 8 + i * ((snoutLen + 6) / n);
      poly(c, [[x, 1], [x + 3, -6 - L.teeth * 6 * (i === n - 1 ? 1.3 : 0.6)], [x + 6, 1]]);
      c.fill();
    }
    c.fillStyle = '#e0566c';
    ellipse(c, snoutLen * 0.4, -1, 8, 3);
    c.fill();
    c.restore();
  }

  outlined(c, [
    () => ellipse(c, hx, hy, r, r * 0.94),
    () => ellipse(c, snoutX, snoutY, snoutRx, snoutRy),
    // Cheeks / jowls for stocky breeds.
    () => ellipse(c, hx + r * 0.45, hy + r * 0.45, r * (0.45 + L.bulk * 0.3), r * (0.35 + L.bulk * 0.25)),
  ], fill, OUTLINE, 2.5);

  // Muzzle colour.
  c.save();
  c.fillStyle = L.markings === 'tan' || L.markings === 'flames' ? L.belly : shade(L.fur, 1.25);
  c.globalAlpha = L.markings === 'flames' ? 0.55 : 0.9;
  ellipse(c, snoutX + 2, snoutY + snoutRy * 0.35, snoutRx * 0.85, snoutRy * 0.6);
  c.fill();
  c.restore();

  // Nose.
  const noseX = snoutX + snoutRx - 3;
  c.fillStyle = radial(c, noseX - 1, snoutY - snoutRy * 0.55, 0, 8, [[0, '#6a5050'], [1, '#120a0a']]);
  ellipse(c, noseX, snoutY - snoutRy * 0.45, 6 + L.bulk * 1.5, 4.5 + L.bulk);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,0.6)';
  ellipse(c, noseX - 2, snoutY - snoutRy * 0.6, 2, 1.2);
  c.fill();

  // Mouth line (closed) with fangs poking out.
  if (!bite) {
    c.strokeStyle = OUTLINE;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(noseX - 2, snoutY - snoutRy * 0.2);
    c.quadraticCurveTo(noseX - 4, snoutY + snoutRy * 0.5, snoutX - snoutRx * 0.4, snoutY + snoutRy * 0.55);
    c.quadraticCurveTo(snoutX - snoutRx * 0.8, snoutY + snoutRy * (0.55 - L.brows * 0.4), hx + r * 0.35, snoutY + snoutRy * (0.25 - L.brows * 0.35));
    c.stroke();
    if (L.teeth > 0.1) {
      c.fillStyle = '#fffbea';
      c.strokeStyle = OUTLINE;
      c.lineWidth = 1.2;
      const fx = snoutX - snoutRx * 0.2;
      const len = 3 + L.teeth * 8;
      poly(c, [[fx - 3, snoutY + snoutRy * 0.5], [fx, snoutY + snoutRy * 0.5 + len], [fx + 3, snoutY + snoutRy * 0.5]]);
      c.fill();
      c.stroke();
    }
    if (L.brows < 0.2) {
      // Little tongue for the happy pup.
      c.fillStyle = '#ff7f9a';
      ellipse(c, snoutX - 2, snoutY + snoutRy * 0.75, 4, 6);
      c.fill();
    }
  } else {
    // Upper teeth on the open mouth.
    c.fillStyle = '#fffbea';
    const n = 3 + Math.round(L.teeth * 3);
    for (let i = 0; i < n; i++) {
      const x = hx + r * 0.4 + i * ((snoutRx * 1.6) / n);
      const len = 4 + L.teeth * (i === 0 || i === n - 1 ? 10 : 5);
      poly(c, [[x, snoutY + snoutRy * 0.6], [x + 3, snoutY + snoutRy * 0.6 + len], [x + 6, snoutY + snoutRy * 0.6]]);
      c.fill();
    }
  }

  // Eye.
  const ex = hx + r * 0.38, ey = hy - r * 0.18;
  const eyeR = 5.5 - L.brows * 1.2 + (L.brows < 0.2 ? 1.5 : 0);
  if (L.eyeGlow) {
    c.fillStyle = radial(c, ex, ey, 0, 16, [[0, L.eyeGlow], [0.4, L.eyeGlow + '88'], [1, L.eyeGlow + '00']]);
    ellipse(c, ex, ey, 16, 14);
    c.fill();
  }
  c.fillStyle = L.eyeGlow ? L.eye : '#ffffff';
  c.strokeStyle = OUTLINE;
  c.lineWidth = 1.5;
  ellipse(c, ex, ey, eyeR, eyeR * 1.1);
  c.fill();
  c.stroke();
  if (!L.eyeGlow) {
    c.fillStyle = L.eye;
    ellipse(c, ex + 1.4, ey + 0.5, eyeR * 0.68, eyeR * 0.8);
    c.fill();
    c.fillStyle = '#ffffff';
    ellipse(c, ex + 2.6, ey - 1.6, eyeR * 0.28, eyeR * 0.28);
    c.fill();
  } else {
    c.fillStyle = '#1a0500';
    ellipse(c, ex + 1, ey, 1.2, eyeR * 0.8);
    c.fill();
  }
  // Brow: from happy arch to a furious slash that cuts into the eye.
  if (L.brows > 0.05) {
    c.fillStyle = OUTLINE;
    c.beginPath();
    c.moveTo(ex - 9, ey - 7 - L.brows * 3);
    c.lineTo(ex + 9, ey - 6 + L.brows * 6);
    c.lineTo(ex + 9, ey - 3 + L.brows * 6);
    c.lineTo(ex - 9, ey - 4 - L.brows * 2);
    c.closePath();
    c.fill();
  } else {
    c.strokeStyle = OUTLINE;
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(ex, ey - 4, 7, Math.PI * 1.15, Math.PI * 1.85);
    c.stroke();
    // Blush.
    c.fillStyle = 'rgba(255,120,150,0.45)';
    ellipse(c, ex - 2, ey + 10, 5, 3);
    c.fill();
  }

  if (L.scars) {
    c.strokeStyle = 'rgba(255,200,200,0.8)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(ex - 6, ey - 12);
    c.lineTo(ex + 3, ey + 10);
    c.stroke();
  }

  // Front ear.
  drawEar(c, L, hx - 10, hy - r * 0.55, false);

  // Collar at the base of the neck.
  if (L.collar !== 'none') {
    const colX = hx - r * 0.65, colY = hy + r * 0.55;
    c.save();
    c.translate(colX, colY);
    c.rotate(-0.35);
    const metal = L.collar === 'armor';
    c.fillStyle = L.collar === 'red' ? '#d7263d' : metal ? '#545b63' : '#2b2b2b';
    c.strokeStyle = OUTLINE;
    c.lineWidth = 1.6;
    c.beginPath();
    c.roundRect(-6, -r * 0.55, 12, r * 1.1, 4);
    c.fill();
    c.stroke();
    if (L.collar === 'red') {
      c.fillStyle = '#ffd23f';
      ellipse(c, 4, r * 0.5, 5, 5);
      c.fill();
      c.stroke();
    } else {
      c.fillStyle = '#e6e9ee';
      for (let i = 0; i < 3; i++) {
        const y = -r * 0.4 + i * r * 0.38;
        poly(c, [[-5, y - 3], [-14, y], [-5, y + 3]]);
        c.fill();
        c.stroke();
      }
    }
    c.restore();
  }
}

function drawEar(c: CanvasRenderingContext2D, L: DogLook, x: number, y: number, back: boolean) {
  const col = back ? shade(L.furDark, 0.75) : L.furDark;
  c.save();
  c.translate(x, y);
  if (back) c.translate(10, -2);
  switch (L.ears) {
    case 'floppy':
      outlined(c, [() => {
        c.beginPath();
        c.moveTo(-2, 0);
        c.bezierCurveTo(-18, 6, -16, 34, -4, 36);
        c.bezierCurveTo(6, 34, 10, 12, 10, 2);
        c.closePath();
      }], col, OUTLINE, 2);
      break;
    case 'rose':
      outlined(c, [() => poly(c, [[-4, 4], [-14, -6], [-12, 10], [6, 8]])], col, OUTLINE, 2);
      break;
    case 'pointy':
    case 'horns':
      outlined(c, [() => poly(c, [[-6, 8], [-2, -26], [12, 4]])], col, OUTLINE, 2);
      if (!back) {
        c.fillStyle = '#c46a6a';
        poly(c, [[-2, 4], [0, -16], [7, 3]]);
        c.fill();
      }
      if (L.ears === 'horns') {
        const g = linear(c, 0, -30, 0, 10, [[0, '#ffefc2'], [0.3, '#5a1010'], [1, '#170406']]);
        outlined(c, [() => {
          c.beginPath();
          c.moveTo(4, 6);
          c.bezierCurveTo(-4, -10, -26, -14, -30, -34);
          c.bezierCurveTo(-14, -26, 6, -16, 16, 2);
          c.closePath();
        }], g, OUTLINE, 2);
      }
      break;
  }
  c.restore();
}

function drawLeg(c: CanvasRenderingContext2D, L: DogLook) {
  const w = 9 + L.bulk * 4;
  const x = 12;
  const fill = linear(c, 0, 0, 0, 44, [[0, L.fur], [1, L.furDark]]);
  outlined(c, [
    () => {
      c.beginPath();
      c.roundRect(x - w / 2, 2, w, 36, w / 2);
    },
    () => ellipse(c, x + 2, 40, w * 0.72, 5),
  ], fill, OUTLINE, 2);
  if (L.markings === 'tan') {
    c.fillStyle = L.belly;
    ellipse(c, x + 2, 39, w * 0.6, 4);
    c.fill();
  }
  if (L.teeth > 0.5) {
    c.fillStyle = '#f5f0e0';
    for (let i = 0; i < 3; i++) {
      const cx = x - 3 + i * 4;
      poly(c, [[cx, 43], [cx + 3, 47], [cx + 2, 43]]);
      c.fill();
    }
  }
}

function drawTail(c: CanvasRenderingContext2D, L: DogLook) {
  const ox = 6, oy = 26;
  c.save();
  c.lineCap = 'round';
  const stroke = (lw: number, col: string, path: () => void) => {
    c.strokeStyle = col;
    c.lineWidth = lw;
    path();
    c.stroke();
  };
  let path: () => void;
  let width = 8 + L.bulk * 2;
  switch (L.tail) {
    case 'curly':
      path = () => {
        c.beginPath();
        c.moveTo(ox, oy);
        c.bezierCurveTo(ox + 4, oy - 22, ox + 30, oy - 20, ox + 22, oy - 6);
        c.bezierCurveTo(ox + 18, oy + 2, ox + 10, oy - 6, ox + 16, oy - 10);
      };
      break;
    case 'wag':
      path = () => {
        c.beginPath();
        c.moveTo(ox, oy);
        c.quadraticCurveTo(ox + 20, oy - 6, ox + 38, oy - 22);
      };
      break;
    case 'stub':
      width += 2;
      path = () => {
        c.beginPath();
        c.moveTo(ox, oy);
        c.lineTo(ox + 10, oy - 8);
      };
      break;
    case 'spiked':
      path = () => {
        c.beginPath();
        c.moveTo(ox, oy);
        c.quadraticCurveTo(ox + 26, oy - 4, ox + 42, oy - 18);
      };
      break;
  }
  stroke(width + 4.5, OUTLINE, path);
  stroke(width, L.fur, path);
  if (L.tail === 'spiked') {
    c.fillStyle = '#d9dde2';
    c.strokeStyle = OUTLINE;
    c.lineWidth = 1.4;
    for (const t of [0.35, 0.6, 0.85]) {
      const x = ox + 42 * t, y = oy - 18 * t * t - 3;
      poly(c, [[x - 3, y], [x + 1, y - 9], [x + 4, y + 1]]);
      c.fill();
      c.stroke();
    }
  }
  if (L.markings === 'flames') {
    c.fillStyle = radial(c, ox + 42, oy - 18, 0, 10, [[0, '#fff3a0'], [0.5, '#ff7a00'], [1, 'rgba(255,60,0,0)']]);
    ellipse(c, ox + 42, oy - 18, 10, 10);
    c.fill();
  }
  c.restore();
}
