import Phaser from 'phaser';
import { ellipse, linear, makeTexture, outlined, radial } from './canvas';

/** Textures for sore spots and the boss tricks. */
export const ENCOUNTER = {
  soreSpot: 'enc-sore-spot',
  soreRing: 'enc-sore-ring',
  lid: 'enc-bin-lid',
} as const;

const OUTLINE = 'rgba(30,12,10,0.92)';

export function createEncounterTextures(scene: Phaser.Scene): void {
  // A throbbing red sore spot, like in a cartoon: a hot core with a white shine and little pain marks.
  makeTexture(scene, ENCOUNTER.soreSpot, 84, 84, (c) => {
    c.fillStyle = radial(c, 42, 42, 0, 40, [[0, 'rgba(255,240,200,1)'], [0.25, 'rgba(255,90,60,1)'], [0.7, 'rgba(220,20,40,0.9)'], [1, 'rgba(200,0,30,0)']]);
    ellipse(c, 42, 42, 40, 40);
    c.fill();
    c.strokeStyle = '#fff6e0';
    c.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      c.beginPath();
      c.moveTo(42 + Math.cos(a) * 20, 42 + Math.sin(a) * 20);
      c.lineTo(42 + Math.cos(a) * 31, 42 + Math.sin(a) * 31);
      c.stroke();
    }
    c.fillStyle = 'rgba(255,255,255,0.85)';
    ellipse(c, 36, 35, 6, 4, -0.5);
    c.fill();
  });

  // The ring that shrinks around a sore spot: you have until it closes.
  makeTexture(scene, ENCOUNTER.soreRing, 120, 120, (c) => {
    c.strokeStyle = '#ffffff';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(60, 60, 54, 0, Math.PI * 2);
    c.stroke();
  });

  // A grey wheelie-bin lid with a handle, held up like a shield. Seen from the front, slightly from the side.
  makeTexture(scene, ENCOUNTER.lid, 150, 120, (c) => {
    outlined(c, [() => ellipse(c, 75, 62, 68, 52)], linear(c, 0, 10, 0, 114, [[0, '#9aa3ab'], [0.5, '#6d767e'], [1, '#4c545b']]), OUTLINE, 4);
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 3;
    for (const r of [0.72, 0.44]) {
      c.beginPath();
      c.ellipse(75, 62, 68 * r, 52 * r, 0, 0, Math.PI * 2);
      c.stroke();
    }
    outlined(c, [() => {
      c.beginPath();
      c.roundRect(52, 52, 46, 18, 8);
    }], '#3b4248', OUTLINE, 3);
    c.fillStyle = 'rgba(255,255,255,0.4)';
    ellipse(c, 52, 34, 22, 9, -0.35);
    c.fill();
    // A dent or two: he has used it before.
    c.fillStyle = 'rgba(30,30,30,0.25)';
    ellipse(c, 104, 82, 9, 5, 0.4);
    c.fill();
  });
}
