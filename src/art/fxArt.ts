import Phaser from 'phaser';
import { ellipse, makeTexture, poly, radial } from './canvas';

/** Particle and effect textures. Kept white where possible so particles can be tinted freely. */
export const FX = {
  spark: 'fx-spark',
  glow: 'fx-glow',
  star: 'fx-star',
  bone: 'fx-bone',
  puff: 'fx-puff',
  ring: 'fx-ring',
  confetti: 'fx-confetti',
  flame: 'fx-flame',
  shard: 'fx-shard',
  streak: 'fx-streak',
  heart: 'fx-heart',
  ghost: 'fx-ghost',
  pixel: 'fx-pixel',
} as const;

export function drawBone(ctx: CanvasRenderingContext2D, cx: number, cy: number, len: number, thick: number, fill: string, outline?: string) {
  const r = thick * 0.62;
  const shapes = () => {
    ctx.beginPath();
    ctx.roundRect(cx - len / 2, cy - thick / 2.6, len, thick / 1.3, thick / 3);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.moveTo(cx + sx * len / 2 + r, cy + sy * r * 0.75);
        ctx.arc(cx + sx * len / 2, cy + sy * r * 0.75, r, 0, Math.PI * 2);
      }
    }
  };
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3;
    shapes();
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  shapes();
  ctx.fill();
}

export function createFxTextures(scene: Phaser.Scene): void {
  const res = 1;
  makeTexture(scene, FX.spark, 16, 16, (c) => {
    c.fillStyle = radial(c, 8, 8, 0, 8, [[0, '#ffffff'], [0.4, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]);
    c.fillRect(0, 0, 16, 16);
  }, res);
  makeTexture(scene, FX.glow, 128, 128, (c) => {
    c.fillStyle = radial(c, 64, 64, 0, 64, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]);
    c.fillRect(0, 0, 128, 128);
  }, res);
  makeTexture(scene, FX.star, 40, 40, (c) => {
    c.fillStyle = radial(c, 20, 20, 0, 20, [[0, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]);
    c.fillRect(0, 0, 40, 40);
    c.fillStyle = '#ffffff';
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 19 : 4;
      c.lineTo(20 + Math.cos(a) * r, 20 + Math.sin(a) * r);
    }
    c.closePath();
    c.fill();
  }, res);
  makeTexture(scene, FX.bone, 34, 18, (c) => drawBone(c, 17, 9, 20, 10, '#fff6e0', '#7a5a33'), 2);
  makeTexture(scene, FX.puff, 64, 64, (c) => {
    for (const [x, y, r] of [[32, 34, 20], [22, 28, 14], [42, 28, 14], [32, 22, 13]] as const) {
      c.fillStyle = radial(c, x, y, 0, r + 6, [[0, 'rgba(255,255,255,0.85)'], [0.7, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
      ellipse(c, x, y, r + 6, r + 6);
      c.fill();
    }
  }, res);
  makeTexture(scene, FX.ring, 128, 128, (c) => {
    c.strokeStyle = '#ffffff';
    c.lineWidth = 6;
    c.shadowColor = '#ffffff';
    c.shadowBlur = 10;
    ellipse(c, 64, 64, 52, 52);
    c.stroke();
  }, res);
  makeTexture(scene, FX.confetti, 10, 6, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 10, 6);
  }, res);
  makeTexture(scene, FX.flame, 32, 48, (c) => {
    c.fillStyle = radial(c, 16, 32, 0, 18, [[0, 'rgba(255,255,255,1)'], [0.5, 'rgba(255,255,255,0.7)'], [1, 'rgba(255,255,255,0)']]);
    c.beginPath();
    c.moveTo(16, 2);
    c.bezierCurveTo(26, 18, 30, 30, 16, 46);
    c.bezierCurveTo(2, 30, 6, 18, 16, 2);
    c.fill();
  }, res);
  makeTexture(scene, FX.shard, 16, 16, (c) => {
    c.fillStyle = '#ffffff';
    poly(c, [[8, 0], [16, 10], [6, 16], [0, 6]]);
    c.fill();
  }, res);
  makeTexture(scene, FX.streak, 64, 8, (c) => {
    c.fillStyle = radial(c, 48, 4, 0, 40, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
    c.beginPath();
    c.moveTo(0, 4);
    c.lineTo(56, 0.5);
    c.lineTo(64, 4);
    c.lineTo(56, 7.5);
    c.closePath();
    c.fill();
  }, res);
  makeTexture(scene, FX.heart, 32, 30, (c) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(16, 28);
    c.bezierCurveTo(-6, 12, 6, -6, 16, 8);
    c.bezierCurveTo(26, -6, 38, 12, 16, 28);
    c.fill();
  }, res);
  makeTexture(scene, FX.ghost, 30, 36, (c) => {
    c.fillStyle = 'rgba(255,255,255,0.92)';
    c.beginPath();
    c.arc(15, 14, 12, Math.PI, 0);
    c.lineTo(27, 32);
    for (let i = 0; i < 4; i++) c.quadraticCurveTo(24 - i * 6, 26 + (i % 2) * 8, 21 - i * 6, 32);
    c.lineTo(3, 14);
    c.fill();
    c.fillStyle = '#334';
    ellipse(c, 11, 14, 2.2, 3);
    c.fill();
    ellipse(c, 19, 14, 2.2, 3);
    c.fill();
    // little halo
    c.strokeStyle = '#ffe680';
    c.lineWidth = 2;
    ellipse(c, 15, 2.5, 7, 2);
    c.stroke();
  }, 2);
  makeTexture(scene, FX.pixel, 4, 4, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 4, 4);
  }, res);
}
