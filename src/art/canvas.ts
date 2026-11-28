import Phaser from 'phaser';

/**
 * All art in the game is drawn at runtime with the Canvas 2D API and uploaded as textures.
 * Textures are drawn at ART_RES times their logical size so they stay crisp when the game is scaled up;
 * objects using them are scaled by 1 / ART_RES (see `artScale`).
 */
export const ART_RES = 2;
export const artScale = (s = 1) => s / ART_RES;

export type Ctx = CanvasRenderingContext2D;

/** Create (or replace) a canvas texture of the given logical size and draw into it. */
export function makeTexture(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: Ctx, w: number, h: number) => void,
  res = ART_RES,
): string {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, Math.ceil(width * res), Math.ceil(height * res));
  if (!tex) throw new Error(`Could not create texture ${key}`);
  const ctx = tex.getContext();
  ctx.save();
  ctx.scale(res, res);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  draw(ctx, width, height);
  ctx.restore();
  tex.refresh();
  return key;
}

// ---------- small drawing helpers ----------

export function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function poly(ctx: Ctx, pts: ReadonlyArray<readonly [number, number]>): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

export function linear(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: Array<[number, string]>) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}

export function radial(ctx: Ctx, x: number, y: number, r0: number, r1: number, stops: Array<[number, string]>) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}

/**
 * Draw a group of shapes as one silhouette with a single outer outline:
 * every shape is stroked thickly first, then all are filled on top, hiding the inner strokes.
 */
export function outlined(ctx: Ctx, shapes: Array<() => void>, fill: string | CanvasGradient, outline = 'rgba(20,10,10,0.85)', width = 3): void {
  ctx.save();
  ctx.strokeStyle = outline;
  ctx.lineWidth = width * 2;
  for (const s of shapes) {
    s();
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  for (const s of shapes) {
    s();
    ctx.fill();
  }
  ctx.restore();
}

/** Shade a colour by a factor (<1 darker, >1 lighter). */
export function shade(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(factor > 1 ? v + (255 - v) * (factor - 1) : v * factor)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** A tiny deterministic PRNG, so procedural details (stains, spots, stars) are stable per seed. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
