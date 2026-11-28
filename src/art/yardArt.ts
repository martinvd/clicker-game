import Phaser from 'phaser';
import { ellipse, linear, makeTexture, outlined, poly, radial } from './canvas';

/**
 * Props from the neighbor's yard that help him get his health back:
 * his wife with the first-aid kit, the barbecue and its sausages, and the plasters on his face.
 */
export const YARD = {
  wife: 'yard-wife',
  kit: 'yard-kit',
  plaster: 'yard-plaster',
  bbq: 'yard-bbq',
  sausage: 'yard-sausage',
  shed: 'yard-shed',
  shedDoor: 'yard-shed-door',
  bat: 'yard-bat',
} as const;

/** Where the shed's doorway sits inside the shed texture (logical px), so the door can be placed on it. */
export const SHED_DOORWAY = { x: 14, y: 96, w: 50, h: 150 };
export const SHED_SIZE = { w: 150, h: 262 };

const OUTLINE = 'rgba(30,12,10,0.92)';

export function createYardTextures(scene: Phaser.Scene): void {
  createShedTextures(scene);
  // The neighbor's wife: curlers, cat-eye glasses, flowery dressing gown, waving a plaster.
  makeTexture(scene, YARD.wife, 96, 92, (c) => {
    // Gown and shoulders.
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(16, 58, 64, 40, [22, 22, 0, 0]);
    }], linear(c, 0, 58, 0, 92, [[0, '#e86fb0'], [1, '#a83a78']]), OUTLINE, 2.5);
    c.fillStyle = '#ffd6ea';
    for (const [x, y] of [[28, 72], [52, 66], [66, 80], [38, 86]] as const) {
      ellipse(c, x, y, 4, 4);
      c.fill();
    }
    // Raised arm holding a plaster.
    outlined(c, [
      () => poly(c, [[70, 66], [80, 62], [90, 30], [82, 26]]),
      () => ellipse(c, 87, 24, 7, 7),
    ], '#f1c3a0', OUTLINE, 2);
    c.save();
    c.translate(88, 14);
    c.rotate(-0.4);
    c.fillStyle = '#f2c48a';
    c.fillRect(-10, -4, 20, 8);
    c.fillStyle = '#d9a466';
    c.fillRect(-3, -4, 6, 8);
    c.restore();
    // Head.
    outlined(c, [() => ellipse(c, 46, 40, 20, 22)], '#f1c3a0', OUTLINE, 2.5);
    // Hair net and curlers.
    c.fillStyle = '#c9c9d6';
    ellipse(c, 46, 22, 21, 10);
    c.fill();
    for (let i = 0; i < 5; i++) {
      c.fillStyle = i % 2 ? '#7ad0ff' : '#ff8fc7';
      c.beginPath();
      c.roundRect(26 + i * 8, 12 + Math.abs(i - 2) * 3, 8, 12, 3);
      c.fill();
      c.strokeStyle = OUTLINE;
      c.lineWidth = 1.2;
      c.stroke();
    }
    // Cat-eye glasses.
    c.strokeStyle = '#7a2a8a';
    c.lineWidth = 2.5;
    for (const x of [38, 55]) {
      c.beginPath();
      c.moveTo(x - 7, 38);
      c.quadraticCurveTo(x, 31, x + 8, 34);
      c.quadraticCurveTo(x + 6, 45, x - 3, 44);
      c.closePath();
      c.stroke();
      c.fillStyle = '#ffffff';
      c.fill();
      c.fillStyle = '#2a1a1a';
      ellipse(c, x + 1, 39, 2, 2.2);
      c.fill();
    }
    // Worried mouth and rosy cheeks.
    c.strokeStyle = OUTLINE;
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(46, 54, 5, 3.5, 0, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = 'rgba(255,90,110,0.35)';
    ellipse(c, 32, 48, 4, 3);
    c.fill();
    ellipse(c, 61, 48, 4, 3);
    c.fill();
  });

  // First-aid kit: white tin with a red cross and a handle.
  makeTexture(scene, YARD.kit, 44, 36, (c) => {
    c.strokeStyle = OUTLINE;
    c.lineWidth = 3;
    c.beginPath();
    c.roundRect(14, 2, 16, 10, 4);
    c.stroke();
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(3, 8, 38, 26, 5);
    }], linear(c, 0, 8, 0, 34, [[0, '#ffffff'], [1, '#d8dde3']]), OUTLINE, 2.5);
    c.fillStyle = '#e03131';
    c.fillRect(18, 13, 8, 17);
    c.fillRect(13.5, 17.5, 17, 8);
  });

  // A single plaster, stuck on his face after a heal.
  makeTexture(scene, YARD.plaster, 34, 14, (c) => {
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(2, 2, 30, 10, 5);
    }], '#f2c48a', 'rgba(80,40,20,0.7)', 1.5);
    c.fillStyle = '#d9a466';
    c.fillRect(13, 3, 8, 8);
    c.fillStyle = 'rgba(120,70,30,0.5)';
    for (const x of [6, 9, 25, 28]) {
      ellipse(c, x, 7, 0.8, 0.8);
      c.fill();
    }
  });

  // Kettle barbecue on three legs, with a glowing grill.
  makeTexture(scene, YARD.bbq, 92, 110, (c) => {
    c.strokeStyle = OUTLINE;
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(30, 60);
    c.lineTo(16, 106);
    c.moveTo(62, 60);
    c.lineTo(76, 106);
    c.moveTo(46, 64);
    c.lineTo(46, 104);
    c.stroke();
    c.strokeStyle = '#3a3a40';
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = '#22222a';
    ellipse(c, 16, 106, 5, 3);
    c.fill();
    ellipse(c, 76, 106, 5, 3);
    c.fill();
    // Bowl.
    outlined(c, [() => {
      c.beginPath();
      c.moveTo(6, 38);
      c.quadraticCurveTo(46, 96, 86, 38);
      c.closePath();
    }], linear(c, 0, 38, 0, 80, [[0, '#d63a2a'], [1, '#7a1a12']]), OUTLINE, 2.5);
    c.fillStyle = 'rgba(255,255,255,0.25)';
    ellipse(c, 26, 50, 6, 3, 0.5);
    c.fill();
    // Coals and grill.
    c.fillStyle = radial(c, 46, 38, 2, 40, [[0, '#fff0a0'], [0.4, '#ff8a1a'], [1, '#7a1a00']]);
    ellipse(c, 46, 38, 40, 7);
    c.fill();
    c.strokeStyle = '#2a2a30';
    c.lineWidth = 1.5;
    for (let x = 12; x <= 80; x += 7) {
      c.beginPath();
      c.moveTo(x, 33);
      c.lineTo(x, 43);
      c.stroke();
    }
    c.strokeStyle = OUTLINE;
    c.lineWidth = 2;
    ellipse(c, 46, 38, 40, 7);
    c.stroke();
    // Two sausages already sizzling.
    for (const [x, r] of [[34, -0.15], [58, 0.1]] as const) {
      c.save();
      c.translate(x, 34);
      c.rotate(r);
      drawSausage(c);
      c.restore();
    }
  });

  makeTexture(scene, YARD.sausage, 40, 16, (c) => {
    c.translate(20, 8);
    drawSausage(c);
  });
}

function drawPlanks(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, base: string, skewTop = 0): void {
  const w = 12;
  for (let x = x0, i = 0; x < x1; x += w, i++) {
    c.fillStyle = i % 3 === 0 ? base : i % 3 === 1 ? shadeHex(base, 0.9) : shadeHex(base, 1.06);
    const top = y0 + ((x - x0) / (x1 - x0)) * skewTop;
    c.fillRect(x, top, Math.min(w, x1 - x), y1 - top);
    c.strokeStyle = 'rgba(30,12,6,0.55)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(x, top);
    c.lineTo(x, y1);
    c.stroke();
    // Knots and grain.
    c.strokeStyle = 'rgba(40,18,8,0.25)';
    c.beginPath();
    c.moveTo(x + 4, top + 20 + i * 13 % 60);
    c.lineTo(x + 5, top + 70 + i * 17 % 80);
    c.stroke();
  }
}

function shadeHex(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

/** The garden shed in three-quarter view: the side wall with the doorway faces the lawn. */
export function createShedTextures(scene: Phaser.Scene): void {
  const { w, h } = SHED_SIZE;
  makeTexture(scene, YARD.shed, w, h, (c) => {
    // Side wall (with the doorway) and the front gable end.
    const side: Array<[number, number]> = [[4, 70], [78, 52], [78, 258], [4, 258]];
    const front: Array<[number, number]> = [[78, 52], [146, 70], [146, 258], [78, 258]];
    outlined(c, [() => poly(c, side), () => poly(c, front)], '#6b4a2e', OUTLINE, 2.5);
    c.save();
    poly(c, side);
    c.clip();
    drawPlanks(c, 4, 52, 78, 258, '#8a6038');
    c.restore();
    c.save();
    poly(c, front);
    c.clip();
    drawPlanks(c, 78, 52, 146, 258, '#6e4a2a');
    c.restore();
    // Roof: tar paper with a crooked edge.
    outlined(c, [() => poly(c, [[0, 74], [40, 18], [112, 4], [150, 70], [78, 54]])], linear(c, 0, 4, 0, 74, [[0, '#3a3a44'], [1, '#22222a']]), OUTLINE, 2.5);
    c.strokeStyle = 'rgba(255,255,255,0.08)';
    c.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      c.beginPath();
      c.moveTo(i * 18, 74 - i * 16);
      c.lineTo(78 + i * 10, 54 - i * 14);
      c.stroke();
    }
    // Dark doorway.
    const d = SHED_DOORWAY;
    c.fillStyle = '#140c08';
    c.fillRect(d.x, d.y, d.w, d.h);
    c.strokeStyle = OUTLINE;
    c.lineWidth = 3;
    c.strokeRect(d.x, d.y, d.w, d.h);
    // A dusty little window on the front.
    outlined(c, [() => c.rect(96, 110, 34, 30)], '#2a3a40', OUTLINE, 2);
    c.fillStyle = 'rgba(200,220,210,0.2)';
    c.fillRect(98, 112, 14, 12);
    c.strokeStyle = OUTLINE;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(113, 110);
    c.lineTo(113, 140);
    c.moveTo(96, 125);
    c.lineTo(130, 125);
    c.stroke();
    // A rake leaning on the wall.
    c.strokeStyle = '#a07a40';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(136, 256);
    c.lineTo(126, 160);
    c.stroke();
    c.strokeStyle = '#7a7a80';
    c.beginPath();
    c.moveTo(118, 162);
    c.lineTo(134, 158);
    c.stroke();
  });

  // The door, hinged on its left edge.
  makeTexture(scene, YARD.shedDoor, SHED_DOORWAY.w, SHED_DOORWAY.h, (c, dw, dh) => {
    outlined(c, [() => c.rect(1, 1, dw - 2, dh - 2)], '#9a6c3e', OUTLINE, 2);
    c.save();
    c.beginPath();
    c.rect(1, 1, dw - 2, dh - 2);
    c.clip();
    drawPlanks(c, 1, 1, dw - 1, dh - 1, '#9a6c3e');
    c.restore();
    // Z-brace and a handle.
    c.strokeStyle = '#5a3a1e';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(4, 24);
    c.lineTo(dw - 4, 24);
    c.lineTo(4, dh - 24);
    c.lineTo(dw - 4, dh - 24);
    c.stroke();
    c.fillStyle = '#c8c8d0';
    ellipse(c, dw - 9, dh / 2, 3.5, 3.5);
    c.fill();
  });

  // Wooden baseball bat, pointing down: knob and taped grip at the top, barrel at the bottom.
  makeTexture(scene, YARD.bat, 22, 132, (c) => {
    outlined(c, [
      () => ellipse(c, 11, 5, 7, 4),
      () => {
        c.beginPath();
        c.moveTo(8, 6);
        c.lineTo(14, 6);
        c.lineTo(15.5, 50);
        c.quadraticCurveTo(20, 80, 20, 118);
        c.quadraticCurveTo(20, 129, 11, 129);
        c.quadraticCurveTo(2, 129, 2, 118);
        c.quadraticCurveTo(2, 80, 6.5, 50);
        c.closePath();
      },
    ], linear(c, 2, 0, 20, 0, [[0, '#b07a3c'], [0.35, '#f0c88a'], [0.6, '#d9a25c'], [1, '#8a5a26']]), OUTLINE, 2);
    // Grip tape.
    c.fillStyle = '#2a2a30';
    c.fillRect(7.6, 8, 6.8, 32);
    c.strokeStyle = 'rgba(255,255,255,0.25)';
    c.lineWidth = 1;
    for (let y = 10; y < 40; y += 4) {
      c.beginPath();
      c.moveTo(7.6, y);
      c.lineTo(14.4, y + 2);
      c.stroke();
    }
    // Scuffs on the barrel.
    c.strokeStyle = 'rgba(80,40,10,0.45)';
    for (const [y, l] of [[90, 5], [104, 7], [116, 4]] as const) {
      c.beginPath();
      c.moveTo(8, y);
      c.lineTo(8 + l, y + 1);
      c.stroke();
    }
  });
}

function drawSausage(c: CanvasRenderingContext2D): void {
  outlined(c, [() => {
    c.beginPath();
    c.roundRect(-16, -5, 32, 10, 5);
  }], linear(c, 0, -5, 0, 5, [[0, '#d0703a'], [1, '#7a3412']]), OUTLINE, 1.5);
  c.strokeStyle = 'rgba(40,10,0,0.7)';
  c.lineWidth = 1.5;
  for (const x of [-8, 0, 8]) {
    c.beginPath();
    c.moveTo(x - 2, -4);
    c.lineTo(x + 2, 4);
    c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,0.35)';
  c.fillRect(-12, -3, 18, 2);
}
