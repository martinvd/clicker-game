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
} as const;

const OUTLINE = 'rgba(30,12,10,0.92)';

export function createYardTextures(scene: Phaser.Scene): void {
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
