import type Phaser from 'phaser';
import { ellipse, linear, makeTexture, outlined, poly, radial, roundRect, shade, type Ctx } from './canvas';

/**
 * People on the street behind the back fence: neighbors who come to watch, a postman and a cyclist.
 * Walkers are drawn facing the viewer so the same texture works for walking either way and for watching.
 */
export const STREET = {
  person: (i: number) => `street-person-${i}`,
  postman: 'street-postman',
  parcel: 'street-parcel',
  umbrella: 'street-umbrella',
  cyclist: 'street-cyclist',
  wheel: 'street-wheel',
} as const;

const OUTLINE = 'rgba(30,12,10,0.92)';

/** Logical size of a standing person; the feet are at the bottom middle. */
export const PERSON_SIZE = { w: 52, h: 104 } as const;
/** Where the mouth is in a person texture, for speech balloons. */
export const PERSON_MOUTH = { x: 26, y: 30 } as const;
/** Where the hand is that holds an umbrella or a parcel. */
export const PERSON_HAND = { x: 44, y: 76 } as const;

interface PersonLook {
  skin: string;
  hair: string;
  hairStyle: 'cap' | 'bun' | 'bald' | 'curly' | 'ponytail' | 'postcap';
  top: string;
  bottom: string;
  shoes: string;
  /** Small extra: glasses, a scarf, a mustache or a mail bag. */
  extra?: 'glasses' | 'scarf' | 'mustache' | 'bag';
}

/** The neighbors who come out to watch. Kept to a handful so the same faces come back. */
export const PERSON_LOOKS: readonly PersonLook[] = [
  // Old Henk with his flat cap and cardigan.
  { skin: '#f0c4a0', hair: '#6b5a4a', hairStyle: 'cap', top: '#8a6a3a', bottom: '#4a4a52', shoes: '#3a2a20', extra: 'mustache' },
  // Ria with her hair in a bun and a green coat.
  { skin: '#f6d2b4', hair: '#c9c2bc', hairStyle: 'bun', top: '#3f8a5a', bottom: '#2f3a5a', shoes: '#5a2a2a', extra: 'glasses' },
  // A young dad in a hoodie.
  { skin: '#c68a5e', hair: '#2a1a12', hairStyle: 'curly', top: '#e0702a', bottom: '#2a3550', shoes: '#f2f2f2' },
  // A student with a ponytail and a long scarf.
  { skin: '#f3c9a8', hair: '#a8502a', hairStyle: 'ponytail', top: '#6a5ac8', bottom: '#3a3040', shoes: '#2a2a2a', extra: 'scarf' },
  // Bald Kees in his polo.
  { skin: '#e8b48c', hair: '#8a6a50', hairStyle: 'bald', top: '#d8d4c8', bottom: '#6a5a40', shoes: '#4a3020', extra: 'glasses' },
];

export const PERSON_COUNT = PERSON_LOOKS.length;

/** The umbrella texture, and the point of its handle that sits in the hand. */
export const UMBRELLA_SIZE = { w: 76, h: 106 } as const;
export const UMBRELLA_GRIP = { x: 38, y: 100 } as const;

export function createStreetTextures(scene: Phaser.Scene): void {
  PERSON_LOOKS.forEach((look, i) => makeTexture(scene, STREET.person(i), PERSON_SIZE.w, PERSON_SIZE.h, (c) => drawPerson(c, look)));
  makeTexture(scene, STREET.postman, PERSON_SIZE.w, PERSON_SIZE.h, (c) =>
    drawPerson(c, { skin: '#eebd96', hair: '#3a2a20', hairStyle: 'postcap', top: '#f08a1a', bottom: '#2a3a6a', shoes: '#1a1a1a', extra: 'bag' }),
  );

  // A parcel with tape and a label.
  makeTexture(scene, STREET.parcel, 30, 24, (c) => {
    outlined(c, [() => roundRect(c, 2, 3, 26, 19, 2)], linear(c, 0, 3, 0, 22, [[0, '#e2b77d'], [1, '#b8834a']]), OUTLINE, 1.8);
    c.fillStyle = '#d9c9a0';
    c.fillRect(13, 3, 4, 19);
    c.fillStyle = '#ffffff';
    c.fillRect(4, 13, 8, 6);
    c.fillStyle = '#c03030';
    c.fillRect(5, 14, 6, 1.5);
  });

  // A big black umbrella, seen from the front, with its handle hanging down to the hand.
  makeTexture(scene, STREET.umbrella, UMBRELLA_SIZE.w, UMBRELLA_SIZE.h, (c) => {
    c.strokeStyle = '#2a2020';
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(38, 26);
    c.lineTo(38, UMBRELLA_GRIP.y - 4);
    c.arc(34, UMBRELLA_GRIP.y - 4, 4, 0, Math.PI);
    c.stroke();
    outlined(c, [() => {
      c.beginPath();
      c.moveTo(4, 30);
      c.quadraticCurveTo(8, 4, 38, 4);
      c.quadraticCurveTo(68, 4, 72, 30);
      // Scalloped edge between the ribs.
      for (let i = 4; i > 0; i--) {
        const x0 = 4 + (68 * i) / 4;
        const x1 = 4 + (68 * (i - 1)) / 4;
        c.quadraticCurveTo((x0 + x1) / 2, 22, x1, 30);
      }
      c.closePath();
    }], linear(c, 0, 4, 0, 30, [[0, '#4a4a6a'], [1, '#22223a']]), OUTLINE, 2);
    c.strokeStyle = 'rgba(255,255,255,0.18)';
    c.lineWidth = 1.5;
    for (const x of [21, 38, 55]) {
      c.beginPath();
      c.moveTo(38, 5);
      c.quadraticCurveTo(x, 12, x, 26);
      c.stroke();
    }
    c.fillStyle = '#2a2020';
    ellipse(c, 38, 3, 2, 2);
    c.fill();
  });

  // A spoked wheel, turned as the bike rolls.
  makeTexture(scene, STREET.wheel, 36, 36, (c) => {
    c.strokeStyle = '#1a1a1a';
    c.lineWidth = 3.5;
    ellipse(c, 18, 18, 15.5, 15.5);
    c.stroke();
    c.strokeStyle = '#b8b8c0';
    c.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      c.beginPath();
      c.moveTo(18, 18);
      c.lineTo(18 + Math.cos(a) * 14, 18 + Math.sin(a) * 14);
      c.stroke();
    }
    c.fillStyle = '#555';
    ellipse(c, 18, 18, 2.5, 2.5);
    c.fill();
  });

  // Cyclist riding to the right, without wheels (those are separate images so they can spin).
  makeTexture(scene, STREET.cyclist, 96, 104, drawCyclist);
}

function drawPerson(c: Ctx, look: PersonLook): void {
  const { skin, top, bottom, shoes } = look;
  const skinShade = shade(skin, 0.82);

  // Legs and shoes.
  outlined(c, [() => roundRect(c, 16, 68, 9, 30, 3), () => roundRect(c, 27, 68, 9, 30, 3)], linear(c, 0, 68, 0, 98, [[0, bottom], [1, shade(bottom, 0.7)]]), OUTLINE, 1.8);
  outlined(c, [() => roundRect(c, 12, 95, 13, 7, 3), () => roundRect(c, 27, 95, 13, 7, 3)], shoes, OUTLINE, 1.8);

  // Arms, then the torso over them.
  outlined(c, [() => roundRect(c, 6, 44, 9, 32, 4), () => roundRect(c, 37, 44, 9, 32, 4)], shade(top, 0.85), OUTLINE, 1.8);
  c.fillStyle = skin;
  for (const x of [10.5, 41.5]) {
    ellipse(c, x, 77, 4.5, 4.5);
    c.fill();
  }
  outlined(c, [() => {
    c.beginPath();
    c.roundRect(12, 40, 28, 34, [11, 11, 4, 4]);
  }], linear(c, 0, 40, 0, 74, [[0, top], [1, shade(top, 0.75)]]), OUTLINE, 2);

  if (look.extra === 'bag') {
    // Shoulder strap across the chest and a fat mail bag on the hip.
    c.strokeStyle = '#3a2a1a';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(16, 42);
    c.lineTo(38, 66);
    c.stroke();
    outlined(c, [() => roundRect(c, 32, 60, 18, 16, 3)], linear(c, 0, 60, 0, 76, [[0, '#2a4a9a'], [1, '#1a2a6a']]), OUTLINE, 1.8);
    c.fillStyle = '#f08a1a';
    c.fillRect(34, 64, 14, 2.5);
    // Reflective stripes on the jacket.
    c.fillStyle = 'rgba(255,255,220,0.8)';
    c.fillRect(13, 62, 26, 2.5);
  }
  if (look.extra === 'scarf') {
    outlined(c, [() => roundRect(c, 14, 36, 24, 7, 3), () => roundRect(c, 30, 38, 7, 22, 3)], '#e84a5a', OUTLINE, 1.5);
    c.fillStyle = '#ffd0d6';
    c.fillRect(31, 46, 5, 2);
    c.fillRect(31, 52, 5, 2);
  }

  // Neck and head.
  c.fillStyle = skinShade;
  c.fillRect(22, 34, 8, 8);
  outlined(c, [() => ellipse(c, 26, 23, 12, 13)], radial(c, 23, 19, 2, 15, [[0, shade(skin, 1.08)], [1, skin]]), OUTLINE, 2);
  // Ears.
  c.fillStyle = skinShade;
  for (const x of [14, 38]) {
    ellipse(c, x, 24, 2.5, 3.5);
    c.fill();
  }

  // Hair and hats.
  switch (look.hairStyle) {
    case 'cap':
      outlined(c, [() => {
        c.beginPath();
        c.ellipse(26, 14, 13.5, 6.5, 0, Math.PI, 0);
        c.lineTo(36, 16);
        c.lineTo(14, 16);
        c.closePath();
      }, () => roundRect(c, 13, 13, 26, 5, 2)], '#7a6a5a', OUTLINE, 1.6);
      c.fillStyle = look.hair;
      c.fillRect(14, 18, 3, 6);
      c.fillRect(35, 18, 3, 6);
      break;
    case 'postcap':
      outlined(c, [() => {
        c.beginPath();
        c.ellipse(26, 14, 13, 7, 0, Math.PI, 0);
        c.closePath();
      }, () => roundRect(c, 12, 12, 28, 5, 2)], '#2a3a6a', OUTLINE, 1.6);
      c.fillStyle = '#f08a1a';
      c.fillRect(22, 8, 8, 4);
      break;
    case 'bun':
      c.fillStyle = look.hair;
      ellipse(c, 26, 14, 13, 8);
      c.fill();
      outlined(c, [() => ellipse(c, 26, 5, 7, 6)], look.hair, OUTLINE, 1.5);
      break;
    case 'curly':
      c.fillStyle = look.hair;
      for (let i = 0; i < 7; i++) {
        ellipse(c, 15 + i * 3.7, 12 + Math.abs(i - 3) * 1.2, 5, 5);
        c.fill();
      }
      break;
    case 'ponytail':
      outlined(c, [() => ellipse(c, 39, 24, 4.5, 10, -0.3)], look.hair, OUTLINE, 1.5);
      c.fillStyle = look.hair;
      ellipse(c, 26, 14, 13, 7.5);
      c.fill();
      c.fillRect(14, 14, 3, 9);
      break;
    case 'bald':
      c.fillStyle = look.hair;
      c.fillRect(14, 19, 3, 7);
      c.fillRect(35, 19, 3, 7);
      c.fillStyle = 'rgba(255,255,255,0.35)';
      ellipse(c, 22, 14, 4, 2.5, -0.3);
      c.fill();
      break;
  }

  // Face: eyes, brows, nose, mouth.
  c.fillStyle = '#2a1a12';
  for (const x of [21, 31]) {
    ellipse(c, x, 23, 1.8, 2.2);
    c.fill();
  }
  c.strokeStyle = shade(look.hair, 0.7);
  c.lineWidth = 1.5;
  for (const x of [21, 31]) {
    c.beginPath();
    c.moveTo(x - 3, 18.5);
    c.lineTo(x + 3, 18);
    c.stroke();
  }
  c.fillStyle = skinShade;
  ellipse(c, 26, 27, 2, 1.8);
  c.fill();
  if (look.extra === 'mustache') {
    c.fillStyle = '#d8d0c8';
    poly(c, [[20, 30], [26, 28.5], [32, 30], [29, 32], [26, 30.5], [23, 32]]);
    c.fill();
  } else {
    c.strokeStyle = '#7a2e22';
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(26, 29, 3.5, 0.4, Math.PI - 0.4);
    c.stroke();
  }
  if (look.extra === 'glasses') {
    c.strokeStyle = '#2a2a3a';
    c.lineWidth = 1.4;
    for (const x of [21, 31]) {
      ellipse(c, x, 23, 4, 3.5);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(25, 23);
    c.lineTo(27, 23);
    c.stroke();
  }
  c.fillStyle = 'rgba(255,90,110,0.25)';
  for (const x of [18, 34]) {
    ellipse(c, x, 28, 3, 2);
    c.fill();
  }
}

/** Wheel centers in the cyclist texture, logical px. */
export const CYCLIST_WHEELS = [
  { x: 20, y: 86 },
  { x: 76, y: 86 },
] as const;
/** Where the bike lamp sits on the handlebars. */
export const CYCLIST_LAMP = { x: 84, y: 64 } as const;
export const CYCLIST_SIZE = { w: 96, h: 104 } as const;
export const CYCLIST_MOUTH = { x: 62, y: 26 } as const;

function drawCyclist(c: Ctx): void {
  const [rear, front] = CYCLIST_WHEELS;
  const seat = { x: 38, y: 58 };
  const crank = { x: 44, y: 84 };
  const bar = { x: 70, y: 56 };

  // Frame: a classic Dutch city bike in deep red.
  c.strokeStyle = OUTLINE;
  c.lineWidth = 6;
  const frame = () => {
    c.beginPath();
    c.moveTo(rear.x, rear.y);
    c.lineTo(crank.x, crank.y);
    c.lineTo(bar.x - 4, bar.y + 10);
    c.lineTo(front.x, front.y);
    c.moveTo(rear.x, rear.y);
    c.lineTo(seat.x, seat.y + 6);
    c.lineTo(crank.x, crank.y);
    c.moveTo(bar.x - 4, bar.y + 10);
    c.lineTo(bar.x, bar.y);
  };
  frame();
  c.stroke();
  c.strokeStyle = '#b8282e';
  c.lineWidth = 3.2;
  frame();
  c.stroke();
  // Mudguards, rack, chain guard, saddle and handlebar.
  c.strokeStyle = '#2a2a2a';
  c.lineWidth = 2.5;
  for (const w of CYCLIST_WHEELS) {
    c.beginPath();
    c.arc(w.x, w.y, 19, Math.PI * 1.05, Math.PI * 1.75);
    c.stroke();
  }
  c.fillStyle = '#2a2a2a';
  c.fillRect(8, 64, 24, 3);
  outlined(c, [() => roundRect(c, 30, 80, 22, 7, 3)], '#2a2a2a', OUTLINE, 1);
  outlined(c, [() => roundRect(c, seat.x - 8, seat.y - 2, 16, 5, 2)], '#3a2a20', OUTLINE, 1.2);
  c.strokeStyle = '#8a8a92';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(bar.x, bar.y);
  c.quadraticCurveTo(bar.x + 4, bar.y - 8, bar.x - 6, bar.y - 8);
  c.stroke();
  // Lamp.
  outlined(c, [() => roundRect(c, CYCLIST_LAMP.x - 4, CYCLIST_LAMP.y - 3, 7, 6, 2)], '#fff2a0', OUTLINE, 1.2);

  // Rider: leg on the pedal, upright Dutch posture, rain jacket and a helmet.
  outlined(c, [() => {
    c.beginPath();
    c.moveTo(seat.x - 2, seat.y);
    c.lineTo(seat.x + 14, seat.y + 8);
    c.lineTo(crank.x + 6, crank.y + 2);
    c.lineTo(crank.x + 1, crank.y + 4);
    c.lineTo(seat.x + 6, seat.y + 12);
    c.lineTo(seat.x - 6, seat.y + 4);
    c.closePath();
  }], '#2a3550', OUTLINE, 1.6);
  outlined(c, [() => roundRect(c, crank.x - 1, crank.y + 1, 11, 5, 2)], '#1a1a1a', OUTLINE, 1.2);
  outlined(c, [() => {
    c.beginPath();
    c.roundRect(seat.x - 9, 30, 22, 30, [9, 9, 4, 4]);
  }], linear(c, 0, 30, 0, 60, [[0, '#2aa8a0'], [1, '#1a7a74']]), OUTLINE, 1.8);
  // Arm reaching to the handlebar.
  outlined(c, [() => {
    c.beginPath();
    c.moveTo(seat.x + 4, 36);
    c.lineTo(bar.x - 6, bar.y - 9);
    c.lineTo(bar.x - 8, bar.y - 4);
    c.lineTo(seat.x + 2, 44);
    c.closePath();
  }], '#1f8f88', OUTLINE, 1.5);
  c.fillStyle = '#f0c4a0';
  ellipse(c, bar.x - 6, bar.y - 7, 3.5, 3.5);
  c.fill();
  // Head in profile, facing right.
  outlined(c, [() => ellipse(c, 52, 22, 10, 11)], '#f0c4a0', OUTLINE, 1.8);
  c.fillStyle = '#2a1a12';
  ellipse(c, 57, 21, 1.6, 2);
  c.fill();
  c.strokeStyle = '#7a2e22';
  c.lineWidth = 1.4;
  c.beginPath();
  c.arc(57, 26, 3, 0.2, 1.6);
  c.stroke();
  outlined(c, [() => {
    c.beginPath();
    c.ellipse(51, 16, 12, 8, -0.1, Math.PI, 0);
    c.closePath();
  }], '#f2d23a', OUTLINE, 1.5);
}
