import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { SPRINKLER_KEYS } from '../art/neighborArt';
import type { NeighborStats } from '../config/neighbor';
import type { BattleContext } from '../systems/BattleContext';

type SprinklerMode = 'flying' | 'spraying' | 'leaving' | 'done';

const FLIGHT_MS = 520;
const JETS = 2;

/**
 * The neighbor's lawn sprinkler. It is lobbed onto the lawn, spins and sprays a ring of water,
 * and keeps every dog around it sliding backwards. It does no damage at all.
 */
export class Sprinkler extends Phaser.GameObjects.Container {
  private mode: SprinklerMode = 'flying';
  private readonly arm: Phaser.GameObjects.Image;
  private readonly spray: Phaser.GameObjects.Graphics;
  private readonly startX: number;
  private readonly startY: number;
  private readonly landX: number;
  private readonly landY: number;
  private readonly radius: number;
  private readonly push: number;
  private msLeft: number;
  private t = 0;
  private spin = 0;
  private splashTimer = 0;

  constructor(scene: Phaser.Scene, fromX: number, fromY: number, landX: number, landY: number, stats: NeighborStats) {
    super(scene, fromX, fromY);
    this.startX = fromX;
    this.startY = fromY;
    this.landX = landX;
    this.landY = landY;
    this.radius = stats.sprinklerRadius;
    this.push = stats.sprinklerPushSpeed;
    this.msLeft = stats.sprinklerDurationMs;

    const shadow = scene.add.ellipse(0, 4, 56, 14, 0x000000, 0.3);
    const base = scene.add.image(0, 0, SPRINKLER_KEYS.base).setOrigin(0.5, 0.95).setScale(artScale());
    this.arm = scene.add.image(0, -34, SPRINKLER_KEYS.arm).setScale(artScale());
    this.add([shadow, base, this.arm]);
    // The water is drawn in world space, above the dogs.
    this.spray = scene.add.graphics().setDepth(1900);
    scene.add.existing(this);
    this.setDepth(landY);
  }

  get done(): boolean {
    return this.mode === 'done';
  }

  /** Switch off early (when the neighbor is evicted). */
  stop(): void {
    if (this.mode === 'flying' || this.mode === 'spraying') this.leave();
  }

  update(dtMs: number, ctx: BattleContext): void {
    if (this.mode === 'done') return;
    this.t += dtMs;
    if (this.mode === 'flying') {
      const k = Math.min(1, this.t / FLIGHT_MS);
      this.x = Phaser.Math.Linear(this.startX, this.landX, k);
      this.y = Phaser.Math.Linear(this.startY, this.landY, k) - Math.sin(k * Math.PI) * 160;
      this.rotation = k * Math.PI * 2;
      if (k >= 1) {
        this.mode = 'spraying';
        this.rotation = 0;
        ctx.fx.dust(this.x, this.y, 10);
        ctx.fx.waterSplash(this.x, this.y - 20, -90, 12);
        ctx.fx.ring(this.x, this.y, 0x9fdcff, 0.2, this.radius / 64, 500, 0.3);
        this.scene.cameras.main.shake(120, 0.004);
      }
      return;
    }
    if (this.mode === 'spraying') this.updateSpray(dtMs, ctx);
  }

  private updateSpray(dtMs: number, ctx: BattleContext): void {
    const dt = dtMs / 1000;
    this.msLeft -= dtMs;
    // Spins up quickly, then turns at a steady pace.
    this.spin += dt * Math.min(9, 2 + this.t / 120);
    this.arm.scaleX = artScale(Math.cos(this.spin));
    this.arm.y = -34 + Math.sin(this.t / 40) * 0.6;

    // Two jets fan out from the arm tips in an arc; draw them as dotted, falling streams.
    const g = this.spray;
    g.clear();
    const ox = this.x;
    const oy = this.y - 36;
    for (let j = 0; j < JETS; j++) {
      const a = this.spin + j * Math.PI;
      const dx = Math.cos(a);
      // Squash the circle into the ground plane.
      const reachX = dx * this.radius;
      const reachY = Math.sin(a) * this.radius * 0.28;
      for (let i = 1; i <= 14; i++) {
        const k = i / 14;
        const px = ox + reachX * k;
        const py = oy + reachY * k + 36 * k * k - Math.sin(k * Math.PI) * 70;
        g.fillStyle(0x6ec6ff, 0.55 - k * 0.25);
        g.fillCircle(px, py, 6 + k * 7);
        g.fillStyle(0xffffff, 0.95 - k * 0.4);
        g.fillCircle(px, py, 3 + k * 2.5);
      }
    }
    // A faint wet circle on the lawn.
    g.fillStyle(0x6ec6ff, 0.12 + Math.sin(this.t / 90) * 0.03);
    g.fillEllipse(ox, this.y, this.radius * 2, this.radius * 0.56);

    this.splashTimer -= dtMs;
    if (this.splashTimer <= 0) {
      this.splashTimer = 60;
      for (let j = 0; j < JETS; j++) {
        const a = this.spin + j * Math.PI;
        ctx.fx.waterSplash(ox + Math.cos(a) * this.radius, this.y + Math.sin(a) * this.radius * 0.28, -90, 4);
      }
    }

    for (const dog of ctx.dogs) {
      if (!dog.alive) continue;
      const dx = dog.x - this.x;
      const dy = (dog.y - this.y) / 0.45;
      const dist = Math.hypot(dx, dy);
      if (dist > this.radius) continue;
      // Strongest right next to it; never any damage.
      dog.soak(0, this.push * (1 - (dist / this.radius) * 0.5), ctx);
    }

    if (this.msLeft <= 0) this.leave();
  }

  private leave(): void {
    this.mode = 'leaving';
    this.spray.clear();
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scale: 0.6,
      duration: 300,
      onComplete: () => {
        this.mode = 'done';
        this.destroy();
      },
    });
  }

  override destroy(fromScene?: boolean): void {
    this.spray?.destroy();
    super.destroy(fromScene);
  }
}
