import Phaser from 'phaser';
import type { NeighborLook, ProjectileKind } from '../config/neighbor';
import { ellipse, linear, makeTexture, outlined, poly, radial, seeded, shade } from './canvas';

/**
 * The neighbor is a rig too: legs, torso, two arms and a head, facing left towards the dogs.
 * Each level gets fresh textures because his outfit, skin and face change as his rage grows.
 */
export const NEIGHBOR_PARTS = {
  torso: { w: 200, h: 180, ox: 100, oy: 172 },
  head: { w: 160, h: 170, ox: 80, oy: 160 },
  /** Upper arm, hanging from the shoulder; the elbow sits ELBOW below it. */
  arm: { w: 64, h: 80, ox: 32, oy: 16 },
  /** Forearm and fist, hanging from the elbow. Drawn in the same coordinates as the upper arm, shifted up by FOREARM_TOP. */
  forearm: { w: 64, h: 112, ox: 32, oy: 18 },
  /** Thigh from the hip; the knee sits KNEE below it. */
  leg: { w: 60, h: 76, ox: 30, oy: 6 },
  /** Shin and shoe, hanging from the knee. */
  shin: { w: 60, h: 92, ox: 30, oy: 18 },
} as const;

/** Joint distances in logical pixels: shoulder to elbow, and hip to knee. */
export const NEIGHBOR_JOINTS = { elbow: 46, knee: 52 } as const;
const FOREARM_TOP = 44;
const SHIN_TOP = 40;

/**
 * Head textures: three moods (0 grumpy, 1 angry, 2 furious) that follow his rage meter during the fight,
 * each plain and yelling; one scream; and two panting frames for when he is out of breath.
 */
export type NeighborHead = 'head' | 'head1' | 'head2' | 'headYell' | 'headYell1' | 'headYell2' | 'headScream' | 'headPant' | 'headPantIn';
export type NeighborPart = NeighborHead | 'torso' | 'arm' | 'forearm' | 'leg' | 'shin' | 'rip1' | 'rip2' | 'rip3';
const HEADS: ReadonlyArray<[NeighborHead, Face, Mood]> = [
  ['head', 'calm', 0], ['head1', 'calm', 1], ['head2', 'calm', 2],
  ['headYell', 'yell', 0], ['headYell1', 'yell', 1], ['headYell2', 'yell', 2],
  ['headScream', 'scream', 2], ['headPant', 'pant', 1], ['headPantIn', 'pantIn', 1],
];
type Face = 'calm' | 'yell' | 'scream' | 'pant' | 'pantIn';
type Mood = 0 | 1 | 2;
export const headKey = (level: number, face: 'calm' | 'yell', mood: number) =>
  neighborKey(level, face === 'calm' ? (mood <= 0 ? 'head' : mood === 1 ? 'head1' : 'head2') : mood <= 0 ? 'headYell' : mood === 1 ? 'headYell1' : 'headYell2');

/** Battle damage stuck on his face, shared by every level. Offsets are from his neck, in logical pixels. */
export const NEIGHBOR_DECALS = {
  bruise: 'neighbor-decal-bruise',
  blackEye: 'neighbor-decal-black-eye',
  bump: 'neighbor-decal-bump',
  scratch: 'neighbor-decal-scratch',
  sweat: 'neighbor-decal-sweat',
} as const;
export const neighborKey = (level: number, part: NeighborPart) => `neighbor-${level}-${part}`;
export const projectileKey = (kind: ProjectileKind) => `proj-${kind}`;
/** The fire hose nozzle he grabs for his spray attack. Points down (+y) so it lines up with his arm. */
export const HOSE_NOZZLE_KEY = 'prop-hose-nozzle';

const OUTLINE = 'rgba(30,12,10,0.92)';

interface OutfitColors {
  main: string;
  dark: string;
  accent: string;
  pants: string;
  pantsDark: string;
  shoe: string;
}

const OUTFITS: OutfitColors[] = [
  { main: '#8fb7e8', dark: '#557fb8', accent: '#f4f4f4', pants: '#a8c6ef', pantsDark: '#6f93c8', shoe: '#f7d9e8' }, // bathrobe
  { main: '#f2efe6', dark: '#c9c2ae', accent: '#c99a3a', pants: '#4f6fa5', pantsDark: '#344d7a', shoe: '#f0f0f0' }, // stained tank top
  { main: '#c0392b', dark: '#7d1f16', accent: '#1d1d1d', pants: '#3e5c8a', pantsDark: '#243a5e', shoe: '#5a3a22' }, // torn flannel
  { main: '#5f6b3a', dark: '#3a4223', accent: '#8b7a45', pants: '#4c5530', pantsDark: '#2f351d', shoe: '#2a2018' }, // camo
  { main: '#8d969f', dark: '#4c535a', accent: '#c9ced3', pants: '#3a3f44', pantsDark: '#202326', shoe: '#1c1c1c' }, // trash armor
  { main: '#f4f1ea', dark: '#c4bcab', accent: '#d33a2f', pants: '#3a3a3a', pantsDark: '#1e1e1e', shoe: '#1c1c1c' }, // furious cook
];

export function createNeighborTextures(scene: Phaser.Scene, level: number, look: NeighborLook): void {
  const P = NEIGHBOR_PARTS;
  const o = OUTFITS[look.outfit];
  makeTexture(scene, neighborKey(level, 'torso'), P.torso.w, P.torso.h, (c) => drawTorso(c, look, o, level));
  for (const [part, face, mood] of HEADS) {
    makeTexture(scene, neighborKey(level, part), P.head.w, P.head.h, (c) => drawHead(c, look, face, level, mood));
  }
  for (const stage of [1, 2, 3] as const) {
    makeTexture(scene, neighborKey(level, `rip${stage}`), 70, 60, (c) => drawRip(c, look, o, stage, level));
  }
  createDecalTextures(scene);
  makeTexture(scene, neighborKey(level, 'arm'), P.arm.w, P.arm.h, (c) => drawArm(c, look, o, 'upper'));
  makeTexture(scene, neighborKey(level, 'forearm'), P.forearm.w, P.forearm.h, (c) => {
    c.translate(0, -FOREARM_TOP);
    drawArm(c, look, o, 'lower');
  });
  makeTexture(scene, neighborKey(level, 'leg'), P.leg.w, P.leg.h, (c) => drawLeg(c, look, o, 'upper'));
  makeTexture(scene, neighborKey(level, 'shin'), P.shin.w, P.shin.h, (c) => {
    c.translate(0, -SHIN_TOP);
    drawLeg(c, look, o, 'lower');
  });
}

export function destroyNeighborTextures(scene: Phaser.Scene, level: number): void {
  for (const part of ['torso', ...HEADS.map((h) => h[0]), 'arm', 'forearm', 'leg', 'shin', 'rip1', 'rip2', 'rip3'] as const) {
    const key = neighborKey(level, part);
    if (scene.textures.exists(key)) scene.textures.remove(key);
  }
}

function drawTorso(c: CanvasRenderingContext2D, L: NeighborLook, o: OutfitColors, seed: number) {
  const cx = 100;
  const rnd = seeded(seed * 97 + 13);
  const shirtFill = linear(c, 0, 10, 0, 170, [[0, shade(o.main, 1.12)], [0.6, o.main], [1, o.dark]]);
  const bareShoulders = L.outfit === 1 || L.outfit === 3;
  const shapes = [
    // Shoulders / chest.
    () => {
      c.beginPath();
      c.roundRect(cx - 72, 14, 144, 92, 40);
    },
    // The belly.
    () => ellipse(c, cx - 4, 112, 82, 62),
  ];
  // Skin underneath for bare shoulders.
  if (bareShoulders) outlined(c, shapes, L.skin, OUTLINE, 3);
  else outlined(c, shapes, shirtFill, OUTLINE, 3);

  c.save();
  c.beginPath();
  c.roundRect(cx - 72, 14, 144, 92, 40);
  c.ellipse(cx - 4, 112, 82, 62, 0, 0, Math.PI * 2);
  c.clip();

  switch (L.outfit) {
    case 0: {
      // Bathrobe: stripes, open V with undershirt and chest hair, a belt.
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      c.lineWidth = 5;
      for (let x = cx - 90; x < cx + 100; x += 22) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + 12, 180);
        c.stroke();
      }
      c.fillStyle = '#fbfbf7';
      poly(c, [[cx - 30, 14], [cx + 20, 14], [cx + 2, 120], [cx - 16, 120]]);
      c.fill();
      c.strokeStyle = 'rgba(90,60,40,0.6)';
      c.lineWidth = 1.4;
      for (let i = 0; i < 26; i++) {
        const x = cx - 18 + rnd() * 30, y = 18 + rnd() * 30;
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + 3, y + 2, x + 1, y + 5);
        c.stroke();
      }
      c.fillStyle = o.dark;
      c.fillRect(cx - 100, 118, 200, 14);
      c.fillStyle = o.accent;
      ellipse(c, cx - 30, 125, 10, 7);
      c.fill();
      break;
    }
    case 1: {
      // Stained tank top over a hairy belly.
      c.fillStyle = shirtFill;
      c.beginPath();
      c.moveTo(cx - 40, 14);
      c.quadraticCurveTo(cx - 4, 50, cx + 34, 14);
      c.lineTo(cx + 74, 40);
      c.lineTo(cx + 90, 180);
      c.lineTo(cx - 95, 180);
      c.lineTo(cx - 72, 40);
      c.closePath();
      c.fill();
      for (let i = 0; i < 7; i++) {
        c.fillStyle = i % 2 ? 'rgba(201,154,58,0.55)' : 'rgba(150,90,40,0.4)';
        ellipse(c, cx - 60 + rnd() * 110, 60 + rnd() * 100, 6 + rnd() * 12, 4 + rnd() * 9, rnd() * 3);
        c.fill();
      }
      // Belly sticking out under the shirt.
      c.fillStyle = shade(L.skin, 0.95);
      ellipse(c, cx - 8, 168, 60, 18);
      c.fill();
      c.fillStyle = shade(L.skin, 0.6);
      ellipse(c, cx - 10, 162, 3, 4);
      c.fill();
      break;
    }
    case 2: {
      // Torn flannel: plaid lines plus rips showing skin.
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 7;
      for (let x = cx - 100; x < cx + 100; x += 26) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, 180);
        c.stroke();
      }
      for (let y = 10; y < 180; y += 26) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(200, y);
        c.stroke();
      }
      c.strokeStyle = 'rgba(255,230,120,0.35)';
      c.lineWidth = 2;
      for (let x = cx - 87; x < cx + 100; x += 26) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, 180);
        c.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const x = cx - 50 + rnd() * 90, y = 50 + rnd() * 90;
        c.fillStyle = L.skin;
        c.strokeStyle = OUTLINE;
        c.lineWidth = 1.5;
        poly(c, [[x - 12, y], [x - 4, y - 9], [x + 2, y - 3], [x + 10, y - 10], [x + 13, y + 4], [x + 2, y + 10], [x - 6, y + 6]]);
        c.fill();
        c.stroke();
      }
      break;
    }
    case 3: {
      // Camo tank, war paint, and a bandolier of beer cans.
      for (let i = 0; i < 18; i++) {
        c.fillStyle = [o.dark, o.accent, '#2d3018'][i % 3];
        ellipse(c, rnd() * 200, rnd() * 180, 10 + rnd() * 16, 6 + rnd() * 10, rnd() * 3);
        c.fill();
      }
      c.fillStyle = L.skin;
      poly(c, [[cx - 72, 14], [cx - 44, 14], [cx - 56, 50], [cx - 80, 50]]);
      c.fill();
      poly(c, [[cx + 72, 14], [cx + 44, 14], [cx + 56, 50], [cx + 80, 50]]);
      c.fill();
      c.save();
      c.translate(cx, 80);
      c.rotate(-0.6);
      c.fillStyle = '#4a3420';
      c.fillRect(-120, -9, 240, 18);
      for (let x = -80; x <= 80; x += 22) {
        c.fillStyle = linear(c, x - 6, 0, x + 6, 0, [[0, '#9aa0a6'], [0.5, '#f2f4f6'], [1, '#8a9096']]);
        c.fillRect(x - 6, -14, 12, 26);
        c.fillStyle = '#c0392b';
        c.fillRect(x - 6, -5, 12, 7);
      }
      c.restore();
      break;
    }
    case 4: {
      // Trash-can armour: dented plate, rivets, a tyre belt.
      c.fillStyle = linear(c, 30, 0, 170, 0, [[0, '#5a6168'], [0.45, '#c7ccd1'], [0.55, '#9aa1a8'], [1, '#41474d']]);
      c.fillRect(0, 0, 200, 180);
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 3;
      for (let y = 30; y < 180; y += 34) {
        c.beginPath();
        c.moveTo(0, y);
        c.quadraticCurveTo(100, y + 10, 200, y);
        c.stroke();
      }
      c.fillStyle = '#e6e9ec';
      for (let i = 0; i < 14; i++) {
        ellipse(c, 20 + (i % 7) * 26, 44 + Math.floor(i / 7) * 68, 3, 3);
        c.fill();
      }
      for (let i = 0; i < 3; i++) {
        c.fillStyle = 'rgba(0,0,0,0.25)';
        ellipse(c, 50 + rnd() * 100, 50 + rnd() * 80, 10, 6, rnd() * 3);
        c.fill();
      }
      c.fillStyle = '#1b1b1b';
      c.fillRect(0, 140, 200, 22);
      c.strokeStyle = '#3a3a3a';
      c.lineWidth = 3;
      for (let x = 0; x < 200; x += 12) {
        c.beginPath();
        c.moveTo(x, 142);
        c.lineTo(x + 6, 160);
        c.stroke();
      }
      break;
    }
    case 5: {
      // A cook boiling over: stained chef's jacket, double row of buttons, red neckerchief.
      for (let i = 0; i < 6; i++) {
        c.fillStyle = ['rgba(190,60,30,0.45)', 'rgba(120,80,30,0.35)', 'rgba(230,150,40,0.4)'][i % 3];
        ellipse(c, 30 + rnd() * 140, 50 + rnd() * 110, 7 + rnd() * 9, 5 + rnd() * 6, rnd() * 3);
        c.fill();
      }
      c.strokeStyle = 'rgba(0,0,0,0.18)';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(cx + 18, 20);
      c.lineTo(cx + 6, 178);
      c.stroke();
      for (let i = 0; i < 4; i++) {
        for (const dx of [-2, 34]) {
          outlined(c, [() => ellipse(c, cx + dx - i * 2, 50 + i * 26, 5, 5)], '#e8e2d2', 'rgba(60,50,40,0.8)', 1.2);
        }
      }
      outlined(c, [() => {
        c.beginPath();
        c.moveTo(cx - 40, 14);
        c.quadraticCurveTo(cx, 44, cx + 40, 14);
        c.lineTo(cx + 16, 40);
        c.lineTo(cx + 4, 62);
        c.lineTo(cx - 8, 40);
        c.closePath();
      }], linear(c, 0, 14, 0, 62, [[0, '#e5473b'], [1, '#a82a22']]), OUTLINE, 2);
      break;
    }
  }
  // Shading on the belly.
  c.fillStyle = radial(c, cx - 30, 90, 10, 120, [[0, 'rgba(255,255,255,0.18)'], [0.6, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,0.35)']]);
  c.fillRect(0, 0, 200, 180);
  c.restore();
}

function drawHead(c: CanvasRenderingContext2D, look: NeighborLook, face: Face, seed: number, mood: Mood) {
  const scream = face === 'scream';
  const yell = face === 'yell' || scream;
  const pant = face === 'pant' || face === 'pantIn';
  // His mood pushes the face further than his level alone: lower brows, redder skin, a vein.
  const L: NeighborLook = { ...look, rage: Math.min(1, look.rage + mood * 0.3), veins: look.veins || mood === 2 };
  const flush = mood * 0.11 + (pant ? 0.06 : 0);
  const rnd = seeded(seed * 31 + (yell ? 7 : 3));
  const cx = 80, cy = 92;
  const skin = linear(c, 0, 30, 0, 160, [[0, shade(L.skin, 1.08)], [1, shade(L.skin, 0.78)]]);

  // Neck, ear, head shape.
  outlined(c, [
    () => {
      c.beginPath();
      c.roundRect(cx - 26, 120, 52, 44, 14);
    },
    () => ellipse(c, cx + 42, cy + 4, 12, 17),
    () => ellipse(c, cx, cy, 48, 56),
    // Heavy jaw.
    () => ellipse(c, cx - 4, cy + 30, 46, 34),
    // Big nose sticking out to the left.
    () => ellipse(c, cx - 46, cy + 6, 16, 13),
  ], skin, OUTLINE, 3);

  // Red in the face: tinted over the skin only.
  if (flush > 0) {
    c.save();
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = radial(c, cx - 6, cy + 10, 10, 90, [[0, `rgba(235,40,30,${flush * 1.4})`], [1, `rgba(200,30,30,${flush * 0.6})`]]);
    c.fillRect(0, 0, 160, 170);
    c.restore();
  }

  // Ear detail.
  c.strokeStyle = shade(L.skin, 0.6);
  c.lineWidth = 2;
  ellipse(c, cx + 42, cy + 4, 6, 10);
  c.stroke();

  // Nose shading and nostril.
  c.fillStyle = 'rgba(200,60,60,' + (0.15 + L.rage * 0.35) + ')';
  ellipse(c, cx - 48, cy + 6, 13, 10);
  c.fill();
  c.fillStyle = 'rgba(60,20,20,0.8)';
  ellipse(c, cx - 50, cy + 13, 4, 2.5);
  c.fill();

  // Stubble.
  if (L.stubble > 0.05) {
    c.fillStyle = `rgba(40,30,30,${0.25 + L.stubble * 0.5})`;
    const n = Math.round(60 + L.stubble * 140);
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.05 + rnd() * 0.9);
      const r = 30 + rnd() * 28;
      const x = cx - 4 + Math.cos(a) * r * 1.1, y = cy + 14 + Math.sin(a) * r * 0.7;
      c.fillRect(x, y, 1.6, 1.6);
    }
  }

  // Mouth.
  const mx = cx - 22, my = cy + 34;
  if (pant) {
    // Out of breath: mouth hanging open, tongue lolling out.
    const open = face === 'pant' ? 1 : 0.55;
    c.fillStyle = '#3a0508';
    c.strokeStyle = OUTLINE;
    c.lineWidth = 3;
    ellipse(c, mx, my + 6, 15, 7 + open * 9);
    c.fill();
    c.stroke();
    c.fillStyle = '#fffbe8';
    c.fillRect(mx - 10, my - 1 - open * 8, 20, 4);
    outlined(c, [() => ellipse(c, mx - 3, my + 12 + open * 9, 9, 6 + open * 4)], '#ff6f7d', OUTLINE, 2);
    c.strokeStyle = 'rgba(160,30,50,0.7)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(mx - 3, my + 9 + open * 6);
    c.lineTo(mx - 3, my + 16 + open * 10);
    c.stroke();
  } else if (yell) {
    c.fillStyle = '#3a0508';
    c.strokeStyle = OUTLINE;
    c.lineWidth = 3;
    ellipse(c, mx, my + 4, 22 + L.rage * 6, 16 + L.rage * 8);
    c.fill();
    c.stroke();
    c.fillStyle = '#ff6f7d';
    ellipse(c, mx + 2, my + 14 + L.rage * 4, 12, 6);
    c.fill();
    c.fillStyle = '#fffbe8';
    c.fillRect(mx - 16, my - 10 - L.rage * 4, 32, 6);
    for (let i = 0; i < 4; i++) {
      poly(c, [[mx - 16 + i * 8, my + 14 + L.rage * 6], [mx - 12 + i * 8, my + 6], [mx - 8 + i * 8, my + 14 + L.rage * 6]]);
      c.fill();
    }
  } else {
    c.strokeStyle = OUTLINE;
    c.lineWidth = 3.5;
    c.beginPath();
    if (L.rage < 0.3) {
      // A grumpy frown.
      c.moveTo(mx - 18, my + 6);
      c.quadraticCurveTo(mx, my - 6, mx + 18, my + 6);
      c.stroke();
    } else {
      // A clenched grimace.
      c.fillStyle = '#fffbe8';
      c.beginPath();
      c.roundRect(mx - 20, my - 6, 40, 14, 5);
      c.fill();
      c.stroke();
      c.lineWidth = 1.5;
      for (let i = 1; i < 5; i++) {
        c.beginPath();
        c.moveTo(mx - 20 + i * 8, my - 6);
        c.lineTo(mx - 20 + i * 8, my + 8);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(mx - 20, my + 1);
      c.lineTo(mx + 20, my + 1);
      c.stroke();
    }
  }

  // Eyes: near eye (right, bigger) and far eye (left, smaller, by the nose).
  for (const [ex, ey, er] of [[cx - 26, cy - 14, 9], [cx + 6, cy - 16, 12]] as const) {
    if (L.glowingEyes) {
      c.fillStyle = radial(c, ex, ey, 0, er * 2.6, [[0, 'rgba(255,80,40,0.9)'], [1, 'rgba(255,0,0,0)']]);
      ellipse(c, ex, ey, er * 2.6, er * 2.2);
      c.fill();
    }
    c.fillStyle = L.glowingEyes ? '#ffd23a' : '#fffaf0';
    c.strokeStyle = OUTLINE;
    c.lineWidth = 2;
    ellipse(c, ex, ey, er, er * (yell ? 1.15 : 0.9));
    c.fill();
    c.stroke();
    if (!L.glowingEyes && L.rage > 0.15) {
      c.strokeStyle = 'rgba(220,30,30,0.7)';
      c.lineWidth = 1;
      for (let i = 0; i < 4 + L.rage * 6; i++) {
        const a = rnd() * Math.PI * 2;
        c.beginPath();
        c.moveTo(ex + Math.cos(a) * er, ey + Math.sin(a) * er * 0.9);
        c.lineTo(ex + Math.cos(a) * er * 0.45, ey + Math.sin(a) * er * 0.4);
        c.stroke();
      }
    }
    const pr = Math.max(1.6, er * (0.42 - L.rage * 0.22));
    c.fillStyle = L.glowingEyes ? '#7a0000' : '#1a1210';
    ellipse(c, ex - 2, ey + 1, pr, pr * (L.glowingEyes ? 1.6 : 1));
    c.fill();
    if (!L.glowingEyes) {
      c.fillStyle = '#ffffff';
      ellipse(c, ex - 3.5, ey - 1.5, 1.6, 1.6);
      c.fill();
    }
    // Eye bags.
    c.strokeStyle = 'rgba(90,40,60,0.45)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(ex, ey + 2, er * 1.05, Math.PI * 0.2, Math.PI * 0.8);
    c.stroke();
    if (pant) {
      // Heavy eyelids: he is exhausted.
      c.save();
      ellipse(c, ex, ey, er + 1, er * 0.9 + 1);
      c.clip();
      c.fillStyle = shade(L.skin, 0.92);
      c.fillRect(ex - er - 2, ey - er - 2, er * 2 + 4, er * 1.05 + 2);
      c.strokeStyle = OUTLINE;
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(ex - er - 2, ey + er * 0.05);
      c.lineTo(ex + er + 2, ey + er * 0.05);
      c.stroke();
      c.restore();
    }
  }

  // Brows: thick and angled down towards the nose, lower with rage.
  c.fillStyle = shade(L.hair, 0.8);
  const browDrop = 4 + L.rage * 8;
  poly(c, [[cx - 42, cy - 30 + browDrop], [cx - 14, cy - 34 + browDrop * 0.2], [cx - 14, cy - 26 + browDrop * 0.2], [cx - 40, cy - 22 + browDrop]]);
  c.fill();
  poly(c, [[cx - 8, cy - 26 + browDrop * 0.9], [cx + 24, cy - 40], [cx + 26, cy - 32], [cx - 6, cy - 18 + browDrop * 0.9]]);
  c.fill();

  // Forehead wrinkles and veins.
  c.strokeStyle = 'rgba(80,30,30,0.35)';
  c.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.moveTo(cx - 28, cy - 50 + i * 6);
    c.quadraticCurveTo(cx, cy - 54 + i * 6, cx + 24, cy - 50 + i * 6);
    c.stroke();
  }
  if (L.veins) {
    c.strokeStyle = '#7a1a6a';
    c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(cx + 18, cy - 62);
    c.lineTo(cx + 12, cy - 52);
    c.lineTo(cx + 20, cy - 46);
    c.lineTo(cx + 14, cy - 38);
    c.moveTo(cx + 12, cy - 52);
    c.lineTo(cx + 4, cy - 54);
    c.stroke();
  }

  // Hair.
  drawHair(c, L, cx, cy, rnd);

  // The rage scream: a mouth so wide it takes over the bottom of his face.
  if (scream) drawScreamMouth(c, cx - 18, cy + 36);

  // Sweat drop when he is still just grumpy, or out of breath.
  if (L.rage < 0.2 || pant) {
    c.fillStyle = 'rgba(140,200,255,0.9)';
    c.beginPath();
    c.moveTo(cx + 30, cy - 34);
    c.quadraticCurveTo(cx + 38, cy - 20, cx + 30, cy - 18);
    c.quadraticCurveTo(cx + 22, cy - 20, cx + 30, cy - 34);
    c.fill();
  }
}

function drawScreamMouth(c: CanvasRenderingContext2D, mx: number, my: number) {
  c.save();
  c.strokeStyle = OUTLINE;
  c.lineWidth = 3.5;
  c.fillStyle = radial(c, mx, my + 8, 2, 40, [[0, '#120002'], [0.7, '#4a050b'], [1, '#7a0d16']]);
  ellipse(c, mx, my + 4, 34, 32);
  c.fill();
  c.stroke();
  c.save();
  ellipse(c, mx, my + 4, 33, 31);
  c.clip();
  // Uvula and tongue.
  c.fillStyle = '#ff7f8c';
  ellipse(c, mx + 2, my - 12, 5, 9);
  c.fill();
  c.fillStyle = '#e0465a';
  ellipse(c, mx + 4, my + 30, 22, 12);
  c.fill();
  // Top and bottom rows of jagged teeth.
  c.fillStyle = '#fffbe8';
  for (let i = 0; i < 7; i++) {
    const x = mx - 30 + i * 9;
    poly(c, [[x, my - 30], [x + 4.5, my - 14 - (i % 2) * 5], [x + 9, my - 30]]);
    c.fill();
    poly(c, [[x, my + 38], [x + 4.5, my + 24 + (i % 2) * 4], [x + 9, my + 38]]);
    c.fill();
  }
  c.restore();
  // Spit flying out.
  c.fillStyle = 'rgba(200,235,255,0.9)';
  for (const [x, y, r] of [[-44, -6, 3.5], [-52, 8, 2.5], [-40, 20, 3], [-56, -16, 2]] as const) {
    ellipse(c, mx + x, my + y, r, r);
    c.fill();
  }
  c.restore();
}

function drawHair(c: CanvasRenderingContext2D, L: NeighborLook, cx: number, cy: number, rnd: () => number) {
  c.save();
  c.strokeStyle = OUTLINE;
  c.lineWidth = 2;
  c.fillStyle = L.hair;
  switch (L.hairStyle) {
    case 'combover':
      // A sad comb-over across a bald dome, tufts at the sides.
      ellipse(c, cx + 44, cy - 18, 9, 16, 0.3);
      c.fill();
      c.stroke();
      c.lineWidth = 3;
      c.strokeStyle = L.hair;
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.moveTo(cx + 38, cy - 36 - i * 4);
        c.quadraticCurveTo(cx, cy - 66 - i * 3, cx - 36, cy - 44 - i * 2);
        c.stroke();
      }
      break;
    case 'messy':
    case 'spikes': {
      const spikes = L.hairStyle === 'spikes' ? 9 : 12;
      const len = L.hairStyle === 'spikes' ? 26 : 14;
      c.beginPath();
      c.moveTo(cx - 44, cy - 24);
      for (let i = 0; i <= spikes; i++) {
        const a = Math.PI * (1.05 + (i / spikes) * 0.95);
        const r1 = 52, r2 = 52 + len * (0.6 + rnd() * 0.6);
        const a2 = a + 0.08;
        c.lineTo(cx + Math.cos(a) * r1, cy - 6 + Math.sin(a) * r1);
        c.lineTo(cx + Math.cos(a2) * r2, cy - 6 + Math.sin(a2) * r2);
      }
      c.lineTo(cx + 48, cy - 6);
      c.quadraticCurveTo(cx, cy - 46, cx - 44, cy - 24);
      c.closePath();
      c.fill();
      c.stroke();
      break;
    }
    case 'mohawk':
      c.beginPath();
      c.moveTo(cx - 30, cy - 44);
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const x = cx - 30 + t * 64;
        const y = cy - 52 - Math.sin(t * Math.PI) * 12;
        c.lineTo(x - 2, y);
        c.lineTo(x + 4, y - 34 - rnd() * 12);
      }
      c.lineTo(cx + 36, cy - 40);
      c.quadraticCurveTo(cx, cy - 58, cx - 30, cy - 44);
      c.closePath();
      c.fill();
      c.stroke();
      break;
  }
  c.restore();
}

/**
 * The arm in two pieces, so it can bend at the elbow: 'upper' is the rounded upper arm with the
 * sleeve, 'lower' the forearm and fist. Both share one coordinate system (shoulder at y=16).
 */
function drawArm(c: CanvasRenderingContext2D, L: NeighborLook, o: OutfitColors, part: 'upper' | 'lower') {
  const x = 32;
  const upper = part === 'upper';
  const bare = L.outfit === 1 || L.outfit === 3;
  const sleeve = bare ? L.skin : o.main;
  const armor = L.outfit === 4;
  outlined(c, upper
    ? [() => {
      c.beginPath();
      c.roundRect(x - 20, 4, 40, 70, 18);
    }]
    : [
      () => {
        c.beginPath();
        c.roundRect(x - 16, 48, 32, 78, 14);
      },
      () => ellipse(c, x, 132, 19, 18),
    ], L.skin, OUTLINE, 3);
  // Sleeve and stripes, painted only onto this piece.
  c.save();
  c.globalCompositeOperation = 'source-atop';
  const sleeveEnd = bare ? 0 : L.outfit === 2 ? 84 : 66;
  if (sleeveEnd > 0) {
    c.fillStyle = linear(c, x - 20, 0, x + 20, 0, [[0, shade(sleeve, 1.1)], [1, shade(sleeve, 0.8)]]);
    c.beginPath();
    c.roundRect(x - 20, upper ? 4 : 40, 40, upper ? sleeveEnd - 4 : sleeveEnd - 40, upper ? 18 : 4);
    c.fill();
  }
  if (L.outfit === 2) {
    c.strokeStyle = 'rgba(0,0,0,0.3)';
    c.lineWidth = 5;
    for (let y = 16; y < 84; y += 22) {
      c.beginPath();
      c.moveTo(x - 20, y);
      c.lineTo(x + 20, y);
      c.stroke();
    }
  }
  // Arm hair.
  if (bare && !upper) {
    c.strokeStyle = 'rgba(70,40,30,0.5)';
    c.lineWidth = 1.2;
    for (let i = 0; i < 18; i++) {
      const y = 70 + (i % 9) * 6, xx = x - 10 + Math.floor(i / 9) * 12;
      c.beginPath();
      c.moveTo(xx, y);
      c.lineTo(xx + 3, y + 3);
      c.stroke();
    }
  }
  c.restore();
  if (armor && upper) {
    c.fillStyle = linear(c, x - 20, 0, x + 20, 0, [[0, '#6b737b'], [0.5, '#d4d8dc'], [1, '#50575e']]);
    c.beginPath();
    c.roundRect(x - 26, 0, 52, 40, 20);
    c.fill();
    c.strokeStyle = OUTLINE;
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = '#d9dde2';
    for (let i = 0; i < 3; i++) {
      poly(c, [[x - 16 + i * 14, 4], [x - 12 + i * 14, -12 + 12], [x - 8 + i * 14, 4]]);
    }
  }
  if (upper) return;
  if (armor) {
    c.fillStyle = linear(c, x - 20, 0, x + 20, 0, [[0, '#6b737b'], [0.5, '#d4d8dc'], [1, '#50575e']]);
    c.beginPath();
    c.roundRect(x - 17, 92, 34, 30, 6);
    c.fill();
    c.strokeStyle = OUTLINE;
    c.lineWidth = 2;
    c.stroke();
  }
  // Knuckles.
  c.strokeStyle = shade(L.skin, 0.6);
  c.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.moveTo(x - 10 + i * 8, 140);
    c.lineTo(x - 8 + i * 8, 146);
    c.stroke();
  }
}

/** The leg in two pieces, so it can bend at the knee: 'upper' is the thigh, 'lower' the shin and shoe (hip at y=6). */
function drawLeg(c: CanvasRenderingContext2D, L: NeighborLook, o: OutfitColors, part: 'upper' | 'lower') {
  const x = 30;
  const upper = part === 'upper';
  const pants = linear(c, x - 20, 0, x + 20, 0, [[0, shade(o.pants, 1.1)], [1, o.pantsDark]]);
  outlined(c, [() => {
    c.beginPath();
    if (upper) c.roundRect(x - 21, 0, 42, 70, 16);
    else c.roundRect(x - 20, 44, 40, 64, 16);
  }], pants, OUTLINE, 3);
  c.save();
  c.globalCompositeOperation = 'source-atop';
  if (L.outfit === 0) {
    c.strokeStyle = 'rgba(255,255,255,0.4)';
    c.lineWidth = 4;
    for (let y = 14; y < 108; y += 18) {
      c.beginPath();
      c.moveTo(x - 20, y);
      c.lineTo(x + 20, y + 6);
      c.stroke();
    }
  }
  if (L.outfit === 5) {
    // Checked chef's trousers.
    c.fillStyle = 'rgba(255,255,255,0.55)';
    for (let y = 0; y < 108; y += 8) {
      for (let xx = x - 21 + ((y / 8) % 2) * 6; xx < x + 21; xx += 12) c.fillRect(xx, y, 6, 4);
    }
  }
  if (L.outfit === 2 && !upper) {
    // Ripped knee.
    c.fillStyle = L.skin;
    poly(c, [[x - 12, 56], [x - 2, 50], [x + 10, 58], [x + 4, 66], [x - 8, 64]]);
    c.fill();
  }
  c.restore();
  if (upper) return;
  // Shoe: fluffy slippers for the early neighbors, boots later.
  if (L.outfit <= 1) {
    outlined(c, [() => ellipse(c, x - 8, 118, 28, 12)], o.shoe, OUTLINE, 2.5);
    c.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 6; i++) {
      ellipse(c, x - 28 + i * 8, 110, 5, 5);
      c.fill();
    }
  } else {
    outlined(c, [
      () => {
        c.beginPath();
        c.roundRect(x - 22, 96, 44, 24, 8);
      },
      () => {
        c.beginPath();
        c.roundRect(x - 36, 108, 60, 18, 8);
      },
    ], o.shoe, OUTLINE, 2.5);
    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.fillRect(x - 36, 120, 60, 6);
  }
}

// ---------- battle damage ----------

/**
 * A tear in his shirt, worse at every stage: skin shows through, with frayed edges in the shirt colour.
 * The trash-can armour gets a dent with a crack instead.
 */
function drawRip(c: CanvasRenderingContext2D, L: NeighborLook, o: OutfitColors, stage: 1 | 2 | 3, seed: number) {
  const rnd = seeded(seed * 53 + stage * 11);
  const cx = 35, cy = 30;
  const size = 0.6 + stage * 0.2;
  const pts: Array<[number, number]> = [];
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = (i % 2 ? 9 : 18 + rnd() * 9) * size;
    pts.push([cx + Math.cos(a) * r * 1.25, cy + Math.sin(a) * r * 0.9]);
  }
  if (L.outfit === 4) {
    // A dent in the bin lid: dark hollow, bright rim, a crack running out of it.
    c.fillStyle = radial(c, cx + 4, cy + 4, 2, 28 * size, [[0, 'rgba(20,24,28,0.75)'], [0.7, 'rgba(60,66,72,0.4)'], [1, 'rgba(60,66,72,0)']]);
    ellipse(c, cx, cy, 28 * size, 20 * size);
    c.fill();
    c.strokeStyle = 'rgba(240,244,248,0.7)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, 18 * size, Math.PI * 1.05, Math.PI * 1.7);
    c.stroke();
    c.strokeStyle = 'rgba(15,15,18,0.9)';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(cx, cy);
    for (let i = 1; i <= 4; i++) c.lineTo(cx + i * 7 * size, cy - 4 + (i % 2 ? 5 : -3));
    c.stroke();
    return;
  }
  // Frayed fabric around the hole, then the skin and a little shading inside.
  c.strokeStyle = shade(o.dark, 0.8);
  c.lineWidth = 2;
  for (const [x, y] of pts) {
    const dx = x - cx, dy = y - cy;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + dx * 0.25 + (rnd() - 0.5) * 4, y + dy * 0.25 + 3);
    c.stroke();
  }
  outlined(c, [() => poly(c, pts)], L.skin, OUTLINE, 2);
  c.fillStyle = 'rgba(80,30,30,0.25)';
  poly(c, pts.map(([x, y]) => [cx + (x - cx) * 0.8, cy + (y - cy) * 0.8 - 3] as [number, number]));
  c.fill();
  c.fillStyle = shade(L.skin, 1.12);
  ellipse(c, cx + 2, cy + 4, 7 * size, 4 * size);
  c.fill();
  if (stage === 3) {
    // A scrape on the skin underneath.
    c.strokeStyle = 'rgba(200,40,40,0.7)';
    c.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(cx - 8 + i * 5, cy - 6);
      c.lineTo(cx - 2 + i * 5, cy + 8);
      c.stroke();
    }
  }
}

function createDecalTextures(scene: Phaser.Scene): void {
  const D = NEIGHBOR_DECALS;
  if (scene.textures.exists(D.bruise)) return;
  // A blue-purple bruise, yellowish at the edge.
  makeTexture(scene, D.bruise, 44, 36, (c) => {
    c.fillStyle = radial(c, 22, 18, 2, 20, [[0, 'rgba(70,30,110,0.85)'], [0.55, 'rgba(90,60,150,0.6)'], [0.85, 'rgba(170,160,60,0.3)'], [1, 'rgba(170,160,60,0)']]);
    ellipse(c, 22, 18, 20, 16);
    c.fill();
  });
  // A black eye: a soft, swollen shadow around the eye, darkest underneath. The eye itself still shows.
  makeTexture(scene, D.blackEye, 48, 44, (c) => {
    c.fillStyle = radial(c, 24, 24, 4, 21, [[0, 'rgba(70,25,100,0)'], [0.5, 'rgba(70,25,100,0)'], [0.68, 'rgba(70,25,100,0.6)'], [0.85, 'rgba(110,60,150,0.35)'], [1, 'rgba(150,140,70,0)']]);
    ellipse(c, 24, 24, 22, 20);
    c.fill();
  });
  // A bump on his forehead, with a shine.
  makeTexture(scene, D.bump, 40, 34, (c) => {
    outlined(c, [() => ellipse(c, 20, 20, 15, 12)], radial(c, 16, 15, 1, 16, [[0, '#ffb3a8'], [0.6, '#e2685e'], [1, '#b8403c']]), OUTLINE, 2.5);
    c.fillStyle = 'rgba(255,255,255,0.75)';
    ellipse(c, 14, 15, 4, 3, -0.5);
    c.fill();
  });
  // Three scratch marks from a paw.
  makeTexture(scene, D.scratch, 40, 34, (c) => {
    c.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      c.strokeStyle = 'rgba(150,20,30,0.85)';
      c.lineWidth = 2.6;
      c.beginPath();
      c.moveTo(8 + i * 9, 6);
      c.quadraticCurveTo(12 + i * 9, 16, 10 + i * 9, 28);
      c.stroke();
      c.strokeStyle = 'rgba(255,150,150,0.6)';
      c.lineWidth = 1;
      c.stroke();
    }
  });
  makeTexture(scene, D.sweat, 16, 22, (c) => {
    outlined(c, [() => {
      c.beginPath();
      c.moveTo(8, 1);
      c.quadraticCurveTo(15, 13, 8, 20);
      c.quadraticCurveTo(1, 13, 8, 1);
      c.closePath();
    }], 'rgba(150,210,255,0.95)', 'rgba(40,80,130,0.8)', 1.4);
    c.fillStyle = 'rgba(255,255,255,0.85)';
    ellipse(c, 6, 13, 1.8, 3);
    c.fill();
  });
}

// ---------- projectiles ----------

export function createProjectileTextures(scene: Phaser.Scene): void {
  makeTexture(scene, projectileKey('slipper'), 46, 26, (c) => {
    outlined(c, [() => ellipse(c, 23, 15, 20, 8)], '#f7c6dc', OUTLINE, 2);
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i++) {
      ellipse(c, 14 + i * 5, 9, 4, 4);
      c.fill();
    }
  });
  makeTexture(scene, projectileKey('gnome'), 38, 52, (c) => {
    outlined(c, [
      () => poly(c, [[19, 0], [32, 20], [6, 20]]),
      () => ellipse(c, 19, 24, 10, 8),
      () => {
        c.beginPath();
        c.roundRect(7, 30, 24, 20, 6);
      },
    ], '#3a6fd8', OUTLINE, 2);
    c.fillStyle = '#e03131';
    poly(c, [[19, 0], [32, 20], [6, 20]]);
    c.fill();
    c.fillStyle = '#f4c7a1';
    ellipse(c, 19, 23, 8, 6);
    c.fill();
    c.fillStyle = '#ffffff';
    poly(c, [[10, 25], [28, 25], [19, 40]]);
    c.fill();
  });
  makeTexture(scene, projectileKey('can'), 24, 38, (c) => {
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(3, 2, 18, 34, 4);
    }], linear(c, 3, 0, 21, 0, [[0, '#8e959c'], [0.45, '#f4f6f8'], [1, '#7c838a']]), OUTLINE, 2);
    c.fillStyle = '#d6336c';
    c.fillRect(3, 12, 18, 12);
    c.fillStyle = '#ffd43b';
    c.fillRect(3, 16, 18, 3);
  });
  // A real clay brick in three-quarter view: front, top and end faces, speckled clay, mortar crumbs and a chipped corner.
  makeTexture(scene, projectileKey('brick'), 56, 34, (c) => {
    const rnd = seeded(77);
    const front: Array<[number, number]> = [[4, 12], [44, 12], [44, 31], [4, 31]];
    const top: Array<[number, number]> = [[4, 12], [13, 3], [53, 3], [44, 12]];
    const end: Array<[number, number]> = [[44, 12], [53, 3], [53, 22], [44, 31]];
    outlined(c, [() => poly(c, front), () => poly(c, top), () => poly(c, end)], '#9a3a20', OUTLINE, 2);
    c.fillStyle = linear(c, 0, 12, 0, 31, [[0, '#c2552f'], [0.6, '#a8431f'], [1, '#7e2e14']]);
    poly(c, front);
    c.fill();
    c.fillStyle = linear(c, 4, 3, 53, 12, [[0, '#d9764a'], [1, '#c45f36']]);
    poly(c, top);
    c.fill();
    c.fillStyle = linear(c, 44, 0, 53, 0, [[0, '#7a2a12'], [1, '#5e1f0c']]);
    poly(c, end);
    c.fill();
    // Clay speckles and pits.
    for (let i = 0; i < 70; i++) {
      const onTop = i % 4 === 0;
      const x = onTop ? 8 + rnd() * 40 : 6 + rnd() * 37;
      const y = onTop ? 4 + rnd() * 7 : 14 + rnd() * 16;
      c.fillStyle = rnd() < 0.5 ? 'rgba(60,15,5,0.45)' : 'rgba(255,190,150,0.35)';
      ellipse(c, onTop ? x + (11 - y) * 0.9 : x, y, 0.5 + rnd() * 0.9, 0.5 + rnd() * 0.7);
      c.fill();
    }
    // Old mortar crumbs along the edges.
    c.fillStyle = '#d9d2c3';
    for (const [x, y, rx, ry] of [[10, 30, 4, 1.6], [24, 30.5, 6, 1.4], [38, 29.8, 3, 1.5], [20, 5, 5, 1.4], [44, 20, 1.4, 4]] as const) {
      ellipse(c, x, y, rx, ry);
      c.fill();
    }
    // Chipped top-front corner and a hairline crack.
    c.fillStyle = '#6a2410';
    poly(c, [[4, 12], [9, 7], [12, 12], [7, 16]]);
    c.fill();
    c.strokeStyle = 'rgba(50,12,4,0.8)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(30, 12);
    c.lineTo(28, 18);
    c.lineTo(31, 23);
    c.lineTo(29, 28);
    c.stroke();
    // Crisp edge highlights.
    c.strokeStyle = 'rgba(255,200,170,0.5)';
    c.beginPath();
    c.moveTo(12, 12.5);
    c.lineTo(43.5, 12.5);
    c.lineTo(52, 4);
    c.stroke();
  });
  makeTexture(scene, projectileKey('fireball'), 56, 56, (c) => {
    c.fillStyle = radial(c, 28, 28, 0, 28, [[0, '#ffffff'], [0.2, '#fff3a0'], [0.45, '#ff9a1a'], [0.75, 'rgba(255,40,0,0.6)'], [1, 'rgba(255,0,0,0)']]);
    ellipse(c, 28, 28, 28, 28);
    c.fill();
  });
  // Brass nozzle: grip on top, cone tip at the bottom.
  makeTexture(scene, HOSE_NOZZLE_KEY, 30, 64, (c) => {
    outlined(c, [
      () => {
        c.beginPath();
        c.roundRect(7, 0, 16, 22, 5);
      },
      () => poly(c, [[5, 20], [25, 20], [20, 56], [10, 56]]),
      () => {
        c.beginPath();
        c.roundRect(8, 54, 14, 8, 3);
      },
    ], linear(c, 4, 0, 26, 0, [[0, '#a8741a'], [0.4, '#ffe08a'], [1, '#8a5a10']]), OUTLINE, 2);
    c.fillStyle = '#d63a2a';
    c.fillRect(7, 6, 16, 8);
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.fillRect(11, 24, 3, 26);
  });
}
