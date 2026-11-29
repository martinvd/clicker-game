import Phaser from 'phaser';
import { ellipse, linear, makeTexture, outlined, poly, radial, roundRect } from './canvas';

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
  shovel: 'yard-shovel',
  rake: 'yard-rake',
  broom: 'yard-broom',
  courier: 'yard-courier',
  pizzaBoxClosed: 'yard-pizza-closed',
  pizzaBox: 'yard-pizza-box',
  slice: 'yard-pizza-slice',
  catRun1: 'yard-cat-run1',
  catRun2: 'yard-cat-run2',
  catHiss: 'yard-cat-hiss',
} as const;

/** Size of the cat textures (logical px); the cat faces left and stands on the bottom edge. */
export const CAT_SIZE = { w: 96, h: 78 };

/** Where a slice's tip sits in the slice texture, as an origin, so slices can be fanned around the pizza's centre. */
export const SLICE_ORIGIN = { x: 0.5, y: 0.94 };
/** Where the pizza's centre sits on the open box texture (logical px). */
export const PIZZA_CENTER = { x: 50, y: 46 };

/** Where the shed's doorway sits inside the shed texture (logical px), so the door can be placed on it. */
export const SHED_DOORWAY = { x: 14, y: 96, w: 50, h: 150 };
export const SHED_SIZE = { w: 150, h: 262 };

const OUTLINE = 'rgba(30,12,10,0.92)';

export function createYardTextures(scene: Phaser.Scene): void {
  createShedTextures(scene);
  createShedToolTextures(scene);
  createPizzaTextures(scene);
  createCatTextures(scene);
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

/** The pizza delivery: the courier, the closed box he carries, the open box on the lawn and one slice. */
export function createPizzaTextures(scene: Phaser.Scene): void {
  // Courier, walking to the left: red cap and polo, navy trousers, arms forward to carry the box.
  makeTexture(scene, YARD.courier, 70, 132, (c) => {
    // Legs and shoes.
    outlined(c, [
      () => roundRect(c, 24, 84, 11, 40, 4),
      () => roundRect(c, 38, 84, 11, 40, 4),
    ], linear(c, 0, 84, 0, 124, [[0, '#2b3557'], [1, '#1b2240']]), OUTLINE, 2);
    outlined(c, [
      () => roundRect(c, 16, 120, 20, 9, 4),
      () => roundRect(c, 32, 120, 20, 9, 4),
    ], '#f4f4f4', OUTLINE, 2);
    // Polo shirt.
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(18, 44, 36, 46, [12, 12, 6, 6]);
    }], linear(c, 0, 44, 0, 90, [[0, '#ee3b3b'], [1, '#b81f24']]), OUTLINE, 2.5);
    c.fillStyle = '#ffffff';
    poly(c, [[30, 45], [36, 52], [42, 45]]);
    c.fill();
    // Name badge.
    c.fillStyle = '#ffe066';
    c.fillRect(40, 56, 8, 5);
    // Arm reaching forward (he carries the box in front of him).
    outlined(c, [() => {
      c.beginPath();
      c.moveTo(26, 52);
      c.lineTo(8, 66);
      c.lineTo(12, 72);
      c.lineTo(32, 60);
      c.closePath();
    }], '#d92c30', OUTLINE, 2);
    c.fillStyle = '#f0c29a';
    ellipse(c, 8, 70, 5, 5);
    c.fill();
    // Head.
    outlined(c, [() => ellipse(c, 34, 28, 14, 15)], radial(c, 30, 24, 2, 16, [[0, '#f6d1ae'], [1, '#e2a984']]), OUTLINE, 2.5);
    c.fillStyle = '#2a1a12';
    ellipse(c, 26, 28, 2, 2.6);
    c.fill();
    // Big friendly smile.
    c.strokeStyle = '#7a2e22';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(26, 34, 6, 0.3, 1.9);
    c.stroke();
    // Cap with its brim to the front (left).
    outlined(c, [() => {
      c.beginPath();
      c.arc(35, 22, 14, Math.PI, 0);
      c.closePath();
    }, () => roundRect(c, 10, 18, 22, 5, 2)], '#e53030', OUTLINE, 2);
    // Little pizza badge on the cap.
    c.fillStyle = '#ffd35a';
    ellipse(c, 37, 14, 4, 4);
    c.fill();
    c.fillStyle = '#c8322e';
    ellipse(c, 36, 13, 1.2, 1.2);
    c.fill();
    ellipse(c, 38.5, 15.5, 1.2, 1.2);
    c.fill();
  });

  // The closed box he carries, seen from the side.
  makeTexture(scene, YARD.pizzaBoxClosed, 64, 16, (c) => {
    outlined(c, [() => roundRect(c, 2, 2, 60, 12, 2)], linear(c, 0, 2, 0, 14, [[0, '#e9c48d'], [1, '#c9975a']]), OUTLINE, 2);
    c.fillStyle = '#d33';
    c.fillRect(22, 5, 20, 6);
    c.fillStyle = '#fff';
    c.font = 'bold 5px sans-serif';
    c.textAlign = 'center';
    c.fillText('PIZZA', 32, 9.8);
  });

  // The open box on the lawn: lid standing up at the back, the tray in front (slices go on top).
  makeTexture(scene, YARD.pizzaBox, 100, 66, (c) => {
    // Lid.
    outlined(c, [() => poly(c, [[14, 4], [86, 4], [92, 34], [8, 34]])], linear(c, 0, 4, 0, 34, [[0, '#f0cf9c'], [1, '#d7a96b']]), OUTLINE, 2);
    c.fillStyle = '#d33';
    c.beginPath();
    c.arc(50, 18, 9, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fff';
    c.font = 'bold 7px sans-serif';
    c.textAlign = 'center';
    c.fillText('PIZZA', 50, 20.5);
    // Tray.
    outlined(c, [() => poly(c, [[8, 32], [92, 32], [98, 62], [2, 62]])], linear(c, 0, 32, 0, 62, [[0, '#e2b77d'], [1, '#c48f52']]), OUTLINE, 2);
    c.fillStyle = 'rgba(120,70,20,0.25)';
    ellipse(c, PIZZA_CENTER.x, PIZZA_CENTER.y + 1, 36, 12);
    c.fill();
  });

  // One slice, tip at the bottom: crust at the top, cheese and pepperoni.
  makeTexture(scene, YARD.slice, 32, 32, (c) => {
    const tipX = 16, tipY = 30, r = 28;
    const a0 = -Math.PI / 2 - Math.PI / 6, a1 = -Math.PI / 2 + Math.PI / 6;
    outlined(c, [() => {
      c.beginPath();
      c.moveTo(tipX, tipY);
      c.arc(tipX, tipY, r, a0, a1);
      c.closePath();
    }], linear(c, 0, 2, 0, 30, [[0, '#ffd35a'], [1, '#f6b93b']]), OUTLINE, 1.5);
    // Crust.
    c.strokeStyle = '#c47a35';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(tipX, tipY, r - 2, a0 + 0.04, a1 - 0.04);
    c.stroke();
    // Pepperoni.
    c.fillStyle = '#c8322e';
    for (const [x, y] of [[12, 11], [20, 13], [16, 20]] as const) {
      ellipse(c, x, y, 2.8, 2.8);
      c.fill();
    }
  });
}

/** A wooden handle down the middle of a 40-wide tool texture, from y0 to y1. */
function drawToolHandle(c: CanvasRenderingContext2D, y0: number, y1: number): void {
  outlined(c, [() => roundRect(c, 17, y0, 6, y1 - y0, 3)], linear(c, 17, 0, 23, 0, [[0, '#9a6a34'], [0.5, '#d8a868'], [1, '#7a4e22']]), OUTLINE, 1.5);
}

/** Other things he can grab from the shed instead of the bat. Same layout: grip at the top, business end at the bottom. */
export function createShedToolTextures(scene: Phaser.Scene): void {
  // Shovel: D-grip, long handle, steel blade.
  makeTexture(scene, YARD.shovel, 40, 132, (c) => {
    c.strokeStyle = OUTLINE;
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(11, 1, 18, 12, 5);
    c.stroke();
    c.strokeStyle = '#2a2a30';
    c.lineWidth = 2.5;
    c.beginPath();
    c.roundRect(11, 1, 18, 12, 5);
    c.stroke();
    drawToolHandle(c, 10, 92);
    outlined(c, [() => {
      c.beginPath();
      c.moveTo(8, 90);
      c.lineTo(32, 90);
      c.lineTo(33, 114);
      c.quadraticCurveTo(20, 132, 7, 114);
      c.closePath();
    }], linear(c, 8, 0, 32, 0, [[0, '#7c8590'], [0.45, '#dfe5ea'], [1, '#6b7480']]), OUTLINE, 2);
    c.fillStyle = 'rgba(120,70,30,0.35)';
    ellipse(c, 15, 112, 4, 3);
    c.fill();
  });

  // Rake: handle and a row of steel tines.
  makeTexture(scene, YARD.rake, 40, 132, (c) => {
    drawToolHandle(c, 2, 112);
    outlined(c, [() => roundRect(c, 2, 108, 36, 7, 3)], linear(c, 0, 108, 0, 115, [[0, '#9aa3ad'], [1, '#5c646e']]), OUTLINE, 1.8);
    c.strokeStyle = OUTLINE;
    c.lineWidth = 3.6;
    for (let x = 5; x <= 35; x += 6) {
      c.beginPath();
      c.moveTo(x, 114);
      c.lineTo(x, 129);
      c.stroke();
    }
    c.strokeStyle = '#b9c1c9';
    c.lineWidth = 1.8;
    for (let x = 5; x <= 35; x += 6) {
      c.beginPath();
      c.moveTo(x, 114);
      c.lineTo(x, 129);
      c.stroke();
    }
  });

  // Broom: handle, red band and a bushy head of bristles.
  makeTexture(scene, YARD.broom, 40, 132, (c) => {
    drawToolHandle(c, 2, 96);
    outlined(c, [() => {
      c.beginPath();
      c.moveTo(12, 94);
      c.lineTo(28, 94);
      c.lineTo(37, 129);
      c.lineTo(3, 129);
      c.closePath();
    }], linear(c, 0, 94, 0, 129, [[0, '#e8c25a'], [1, '#b8862e']]), OUTLINE, 2);
    c.strokeStyle = 'rgba(110,70,20,0.55)';
    c.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      const x = 14 + i * 1.6;
      c.beginPath();
      c.moveTo(x, 100);
      c.lineTo(5 + i * 3.8, 128);
      c.stroke();
    }
    outlined(c, [() => roundRect(c, 11, 92, 18, 7, 2)], '#d33a2f', OUTLINE, 1.5);
  });
}

type CatPose = 'stretch' | 'tuck' | 'hiss';

/** The ginger tomcat that lives in his shed. Faces left; two gallop frames and a hissing, arched-back pose. */
export function createCatTextures(scene: Phaser.Scene): void {
  makeTexture(scene, YARD.catRun1, CAT_SIZE.w, CAT_SIZE.h, (c) => drawCat(c, 'stretch'));
  makeTexture(scene, YARD.catRun2, CAT_SIZE.w, CAT_SIZE.h, (c) => drawCat(c, 'tuck'));
  makeTexture(scene, YARD.catHiss, CAT_SIZE.w, CAT_SIZE.h, (c) => drawCat(c, 'hiss'));
}

function drawCat(c: CanvasRenderingContext2D, pose: CatPose): void {
  const fur = '#f29a3f';
  const furDark = '#c96a1c';
  const belly = '#fde2bd';
  const hiss = pose === 'hiss';
  const ground = CAT_SIZE.h - 3;
  // Body centre and height: hissing, the back arches up high.
  const bx = 52;
  const by = hiss ? 40 : 46;
  const leg = (x0: number, y0: number, x1: number, y1: number) => () => {
    c.beginPath();
    c.moveTo(x0 - 4, y0);
    c.lineTo(x1 - 3.5, y1);
    c.lineTo(x1 + 3.5, y1);
    c.lineTo(x0 + 4, y0);
    c.closePath();
  };
  const legs =
    pose === 'stretch'
      ? [leg(34, by + 4, 12, ground - 6), leg(40, by + 4, 22, ground), leg(66, by + 4, 88, ground - 4), leg(70, by + 2, 92, ground - 10)]
      : pose === 'tuck'
        ? [leg(36, by + 4, 44, ground), leg(42, by + 4, 50, ground - 4), leg(64, by + 4, 54, ground), leg(68, by + 4, 60, ground - 4)]
        : [leg(32, by + 6, 28, ground), leg(38, by + 6, 36, ground), leg(68, by + 6, 70, ground), leg(74, by + 6, 78, ground)];
  // Tail: streaming out behind when running, puffed up straight when hissing.
  const tail = () => {
    c.beginPath();
    if (hiss) {
      c.moveTo(74, by - 2);
      c.quadraticCurveTo(92, by - 10, 88, 6);
      c.quadraticCurveTo(80, 2, 78, 10);
      c.quadraticCurveTo(82, by - 14, 70, by - 6);
    } else {
      c.moveTo(72, by - 4);
      c.quadraticCurveTo(88, by - 22, 94, by - 30 + (pose === 'tuck' ? 8 : 0));
      c.lineTo(90, by - 34 + (pose === 'tuck' ? 8 : 0));
      c.quadraticCurveTo(82, by - 22, 70, by - 10);
    }
    c.closePath();
  };
  const body = () => {
    c.beginPath();
    if (hiss) {
      // Arched back.
      c.moveTo(28, by + 8);
      c.quadraticCurveTo(26, by - 8, 36, by - 14);
      c.quadraticCurveTo(54, by - 34, 72, by - 12);
      c.quadraticCurveTo(82, by - 2, 76, by + 10);
      c.quadraticCurveTo(52, by + 16, 28, by + 8);
    } else {
      c.ellipse(bx, by, 26, 12, pose === 'stretch' ? -0.05 : 0.08, 0, Math.PI * 2);
    }
    c.closePath();
  };
  const hx = hiss ? 22 : 24;
  const hy = hiss ? by - 8 : by - 12;
  const head = () => {
    c.beginPath();
    c.ellipse(hx, hy, 14, 12, 0, 0, Math.PI * 2);
    c.moveTo(hx - 12, hy - 4);
    c.lineTo(hx - 12, hy - 22);
    c.lineTo(hx - 2, hy - 10);
    c.closePath();
    c.moveTo(hx + 2, hy - 10);
    c.lineTo(hx + 10, hy - 23);
    c.lineTo(hx + 13, hy - 4);
    c.closePath();
  };
  outlined(c, [...legs, tail, body, head], fur, OUTLINE, 2.4);
  // Stripes on the back and tail.
  c.strokeStyle = furDark;
  c.lineWidth = 3;
  const stripeTop = hiss ? by - 22 : by - 11;
  for (const x of [42, 52, 62]) {
    c.beginPath();
    c.moveTo(x, stripeTop + (hiss ? Math.abs(x - 52) * 0.5 : 0));
    c.lineTo(x + 3, stripeTop + 9 + (hiss ? Math.abs(x - 52) * 0.5 : 0));
    c.stroke();
  }
  c.beginPath();
  c.moveTo(hx - 4, hy - 10);
  c.lineTo(hx - 3, hy - 4);
  c.moveTo(hx + 2, hy - 10);
  c.lineTo(hx + 1, hy - 4);
  c.stroke();
  // Pale belly, muzzle and paws.
  c.fillStyle = belly;
  ellipse(c, hiss ? 52 : bx, by + (hiss ? 8 : 6), 16, 4);
  c.fill();
  ellipse(c, hx - 6, hy + 5, 6, 4.5);
  c.fill();
  // Pink inner ears.
  c.fillStyle = '#f2a0a8';
  poly(c, [[hx - 10, hy - 7], [hx - 10, hy - 17], [hx - 4, hy - 10]]);
  c.fill();
  poly(c, [[hx + 4, hy - 10], [hx + 9, hy - 18], [hx + 11, hy - 7]]);
  c.fill();
  // Big startled eyes.
  for (const ex of [hx - 7, hx + 3]) {
    c.fillStyle = '#d8f56a';
    ellipse(c, ex, hy - 2, 3.6, 4);
    c.fill();
    c.fillStyle = '#1a1a10';
    ellipse(c, ex - 0.6, hy - 2, 1.2, 3);
    c.fill();
  }
  // Nose and mouth: open in a hiss, with two little fangs.
  c.fillStyle = '#e0607a';
  poly(c, [[hx - 9, hy + 2], [hx - 5, hy + 2], [hx - 7, hy + 4.5]]);
  c.fill();
  if (hiss) {
    c.fillStyle = '#5a1420';
    ellipse(c, hx - 7, hy + 8.5, 4.5, 3.2);
    c.fill();
    c.fillStyle = '#ffffff';
    poly(c, [[hx - 10, hy + 6], [hx - 9, hy + 9.5], [hx - 8, hy + 6]]);
    c.fill();
    poly(c, [[hx - 6, hy + 6], [hx - 5, hy + 9.5], [hx - 4, hy + 6]]);
    c.fill();
  }
  // Whiskers.
  c.strokeStyle = 'rgba(255,255,255,0.9)';
  c.lineWidth = 1.2;
  for (const dy of [-1, 2]) {
    c.beginPath();
    c.moveTo(hx - 10, hy + 4);
    c.lineTo(hx - 22, hy + 3 + dy * 2);
    c.stroke();
  }
}
