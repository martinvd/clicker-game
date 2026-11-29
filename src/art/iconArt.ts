import Phaser from 'phaser';
import type { UpgradeId } from '../config/upgrades';
import { ellipse, linear, makeTexture, outlined, poly, radial } from './canvas';
import { drawBone } from './fxArt';

/** Upgrade card icons, one per upgrade. */
export const iconKey = (id: UpgradeId) => `icon-${id}`;

const OUTLINE = 'rgba(20,10,10,0.9)';
const S = 64;

type IconDraw = (c: CanvasRenderingContext2D) => void;

function pupFace(c: CanvasRenderingContext2D, x: number, y: number, r: number, fur: string, angry = false) {
  outlined(c, [
    () => ellipse(c, x, y, r, r * 0.92),
    () => ellipse(c, x - r * 0.85, y - r * 0.1, r * 0.35, r * 0.6, 0.4),
    () => ellipse(c, x + r * 0.85, y - r * 0.1, r * 0.35, r * 0.6, -0.4),
  ], fur, OUTLINE, 2);
  c.fillStyle = '#fff3dc';
  ellipse(c, x, y + r * 0.35, r * 0.5, r * 0.38);
  c.fill();
  c.fillStyle = '#1a1010';
  ellipse(c, x, y + r * 0.15, r * 0.18, r * 0.13);
  c.fill();
  for (const s of [-1, 1]) {
    ellipse(c, x + s * r * 0.38, y - r * 0.18, r * 0.12, r * 0.15);
    c.fill();
    if (angry) {
      c.strokeStyle = '#1a1010';
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(x + s * r * 0.62, y - r * 0.5);
      c.lineTo(x + s * r * 0.15, y - r * 0.32);
      c.stroke();
    }
  }
}

const ICONS: Record<UpgradeId, IconDraw> = {
  kennel: (c) => {
    outlined(c, [() => c.rect(14, 28, 36, 28)], linear(c, 0, 28, 0, 56, [[0, '#d38b4a'], [1, '#8a4f22']]), OUTLINE, 2);
    outlined(c, [() => poly(c, [[8, 32], [32, 10], [56, 32]])], '#e0413f', OUTLINE, 2);
    c.fillStyle = '#1a0a04';
    c.beginPath();
    c.arc(32, 48, 9, Math.PI, 0);
    c.lineTo(41, 56);
    c.lineTo(23, 56);
    c.fill();
    // Plus badge.
    outlined(c, [() => ellipse(c, 50, 16, 10, 10)], '#3ddc84', OUTLINE, 2);
    c.fillStyle = '#fff';
    c.fillRect(45, 14.5, 10, 3);
    c.fillRect(48.5, 11, 3, 10);
  },
  litter: (c) => {
    pupFace(c, 20, 40, 12, '#f3d9a8');
    pupFace(c, 44, 40, 12, '#c98a4b');
    pupFace(c, 32, 26, 13, '#e7e2da');
  },
  breeding: (c) => {
    outlined(c, [() => ellipse(c, 32, 36, 22, 22)], radial(c, 28, 30, 2, 24, [[0, '#ffffff'], [1, '#b9e6ff']]), OUTLINE, 2.5);
    c.fillStyle = '#2d6cdf';
    c.fillRect(28, 6, 8, 8);
    c.strokeStyle = OUTLINE;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(32, 36);
    c.lineTo(32, 20);
    c.moveTo(32, 36);
    c.lineTo(44, 42);
    c.stroke();
    c.strokeStyle = '#2d6cdf';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(32, 36, 17, -Math.PI / 2, Math.PI * 0.4);
    c.stroke();
  },
  food: (c) => {
    outlined(c, [() => {
      c.beginPath();
      c.ellipse(32, 40, 24, 16, 0, 0, Math.PI);
      c.closePath();
    }], linear(c, 0, 40, 0, 56, [[0, '#ff6b6b'], [1, '#b02a37']]), OUTLINE, 2);
    // A juicy steak on top.
    outlined(c, [() => ellipse(c, 32, 34, 18, 10, -0.2)], '#c0392b', OUTLINE, 2);
    c.fillStyle = '#f8d7c4';
    ellipse(c, 28, 32, 7, 4, -0.2);
    c.fill();
    drawBone(c, 40, 22, 14, 7, '#fff3dc', OUTLINE);
    c.fillStyle = 'rgba(255,255,255,0.7)';
    for (const [x, y] of [[14, 14], [52, 12], [10, 30]] as const) {
      ellipse(c, x, y, 2, 2);
      c.fill();
    }
  },
  fur: (c) => {
    outlined(c, [() => {
      c.beginPath();
      c.moveTo(32, 6);
      c.lineTo(54, 14);
      c.quadraticCurveTo(54, 44, 32, 58);
      c.quadraticCurveTo(10, 44, 10, 14);
      c.closePath();
    }], linear(c, 0, 6, 0, 58, [[0, '#d9c2ff'], [1, '#7a4fd1']]), OUTLINE, 2.5);
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(32, 46);
    c.bezierCurveTo(14, 34, 22, 18, 32, 28);
    c.bezierCurveTo(42, 18, 50, 34, 32, 46);
    c.fill();
  },
  teeth: (c) => {
    outlined(c, [() => {
      c.beginPath();
      c.moveTo(18, 10);
      c.quadraticCurveTo(32, 4, 46, 10);
      c.quadraticCurveTo(52, 30, 40, 58);
      c.lineTo(32, 40);
      c.lineTo(24, 58);
      c.quadraticCurveTo(12, 30, 18, 10);
      c.closePath();
    }], linear(c, 0, 6, 0, 58, [[0, '#ffffff'], [1, '#e3dcc7']]), OUTLINE, 2.5);
    c.fillStyle = '#ffe066';
    c.shadowColor = '#ffe066';
    c.shadowBlur = 6;
    poly(c, [[48, 6], [51, 13], [58, 14], [52, 18], [54, 25], [48, 21], [42, 25], [44, 18], [38, 14], [45, 13]]);
    c.fill();
  },
  zoomies: (c) => {
    c.strokeStyle = '#4dd6c4';
    c.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(4, 22 + i * 12);
      c.lineTo(22 - i * 4, 22 + i * 12);
      c.stroke();
    }
    // A paw print.
    outlined(c, [
      () => ellipse(c, 40, 40, 13, 11),
      () => ellipse(c, 27, 24, 5, 6),
      () => ellipse(c, 36, 17, 5, 6),
      () => ellipse(c, 46, 17, 5, 6),
      () => ellipse(c, 54, 25, 5, 6),
    ], '#4dd6c4', OUTLINE, 2);
  },
  frenzy: (c) => {
    c.fillStyle = radial(c, 32, 36, 4, 30, [[0, '#fff3a0'], [0.5, '#ff6a00'], [1, 'rgba(255,0,60,0)']]);
    c.beginPath();
    c.moveTo(32, 2);
    c.bezierCurveTo(46, 16, 60, 30, 52, 50);
    c.bezierCurveTo(44, 64, 20, 64, 12, 50);
    c.bezierCurveTo(4, 30, 18, 16, 32, 2);
    c.fill();
    pupFace(c, 32, 40, 13, '#2a2124', true);
    c.fillStyle = '#ff2a2a';
    for (const s of [-1, 1]) {
      ellipse(c, 32 + s * 5, 38, 2.2, 2.4);
      c.fill();
    }
  },
  hoarder: (c) => {
    drawBone(c, 24, 46, 26, 12, '#fff1cf', OUTLINE);
    drawBone(c, 40, 46, 26, 12, '#ffe7b0', OUTLINE);
    drawBone(c, 32, 32, 28, 13, '#fff6e0', OUTLINE);
    c.fillStyle = '#ffd43b';
    c.shadowColor = '#ffd43b';
    c.shadowBlur = 8;
    poly(c, [[50, 6], [53, 13], [60, 14], [54, 18], [56, 25], [50, 21], [44, 25], [46, 18], [40, 14], [47, 13]]);
    c.fill();
  },
  breed: (c) => {
    pupFace(c, 32, 38, 18, '#3a2a2a', true);
    c.fillStyle = '#ff4a2a';
    for (const s of [-1, 1]) {
      ellipse(c, 32 + s * 7, 35, 3, 3.4);
      c.fill();
    }
    outlined(c, [() => poly(c, [[16, 18], [20, 4], [26, 12], [32, 2], [38, 12], [44, 4], [48, 18]])], linear(c, 0, 2, 0, 18, [[0, '#fff3a0'], [1, '#f0a020']]), OUTLINE, 2);
  },
  collar: (c) => {
    c.lineWidth = 9;
    c.strokeStyle = OUTLINE;
    c.beginPath();
    c.ellipse(32, 30, 22, 16, 0, 0.15 * Math.PI, 0.85 * Math.PI, true);
    c.stroke();
    c.lineWidth = 6;
    c.strokeStyle = linear(c, 10, 0, 54, 0, [[0, '#c98a12'], [0.5, '#ffe27a'], [1, '#c98a12']]);
    c.stroke();
    for (const [x, y] of [[14, 24], [24, 15], [40, 15], [50, 24]]) {
      outlined(c, [() => ellipse(c, x, y, 3, 3)], '#fff6c8', OUTLINE, 1.5);
    }
    outlined(c, [() => ellipse(c, 32, 50, 9, 9)], radial(c, 30, 47, 1, 10, [[0, '#fff6c8'], [1, '#e0a020']]), OUTLINE, 2);
    c.fillStyle = '#ffffff';
    c.shadowColor = '#ffe066';
    c.shadowBlur = 8;
    poly(c, [[50, 40], [52, 45], [57, 46], [52, 48], [50, 53], [48, 48], [43, 46], [48, 45]]);
    c.fill();
  },
  twins: (c) => {
    pupFace(c, 22, 36, 14, '#f3d9a8');
    pupFace(c, 42, 36, 14, '#f3d9a8');
    outlined(c, [() => ellipse(c, 32, 12, 9, 7)], '#9be36d', OUTLINE, 2);
    c.fillStyle = '#1b3a10';
    c.font = 'bold 10px sans-serif';
    c.textAlign = 'center';
    c.fillText('x2', 32, 16);
  },
  vet: (c) => {
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(10, 20, 44, 34, 6);
    }], linear(c, 0, 20, 0, 54, [[0, '#ffffff'], [1, '#d6dde4']]), OUTLINE, 2);
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(24, 12, 16, 10, 3);
    }], '#9aa3ab', OUTLINE, 2);
    c.fillStyle = '#e03131';
    c.fillRect(28, 27, 8, 22);
    c.fillRect(21, 34, 22, 8);
  },
  carpenter: (c) => {
    // A hammer over a plank.
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(6, 42, 52, 12, 3);
    }], linear(c, 0, 42, 0, 54, [[0, '#e0a868'], [1, '#a8682e']]), OUTLINE, 2);
    c.save();
    c.translate(34, 28);
    c.rotate(-0.6);
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(-3, -4, 6, 30, 2);
    }], '#b8763a', OUTLINE, 2);
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(-12, -12, 24, 10, 2);
    }], linear(c, -12, 0, 12, 0, [[0, '#7c838a'], [0.5, '#e8ecef'], [1, '#7c838a']]), OUTLINE, 2);
    c.restore();
  },
  music: (c) => {
    c.fillStyle = '#b69cff';
    c.strokeStyle = OUTLINE;
    c.lineWidth = 2;
    for (const [x, y] of [[18, 46], [42, 40]] as const) {
      ellipse(c, x, y, 8, 6, -0.4);
      c.fill();
      c.stroke();
    }
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(25, 44);
    c.lineTo(25, 14);
    c.lineTo(49, 8);
    c.lineTo(49, 38);
    c.stroke();
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(25, 16);
    c.lineTo(49, 10);
    c.stroke();
  },
  school: (c) => {
    pupFace(c, 32, 40, 16, '#c98a4b');
    outlined(c, [() => poly(c, [[10, 18], [32, 8], [54, 18], [32, 28]])], '#2a2a3a', OUTLINE, 2);
    c.strokeStyle = '#ffd23f';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(48, 20);
    c.lineTo(50, 32);
    c.stroke();
    c.fillStyle = '#ffd23f';
    ellipse(c, 50, 33, 2.5, 2.5);
    c.fill();
  },
  binoculars: (c) => {
    for (const x of [20, 44]) {
      outlined(c, [() => {
        c.beginPath();
        c.roundRect(x - 10, 14, 20, 26, 5);
      }], '#3a3f46', OUTLINE, 2);
      outlined(c, [() => ellipse(c, x, 44, 12, 12)], '#2a2e34', OUTLINE, 2);
      c.fillStyle = radial(c, x - 3, 41, 1, 10, [[0, '#d8f8ff'], [1, '#3aa8c8']]);
      ellipse(c, x, 44, 8, 8);
      c.fill();
    }
    outlined(c, [() => c.rect(28, 22, 8, 10)], '#5a6068', OUTLINE, 2);
  },
};

export function createIconTextures(scene: Phaser.Scene): void {
  for (const id of Object.keys(ICONS) as UpgradeId[]) {
    makeTexture(scene, iconKey(id), S, S, (c) => ICONS[id](c));
  }
}
