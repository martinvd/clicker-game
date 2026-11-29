import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { sfx } from '../audio/Sfx';
import { FX } from '../art/fxArt';
import { createNeighborTextures, destroyNeighborTextures, headKey, HOSE_NOZZLE_KEY, NEIGHBOR_DECALS, NEIGHBOR_JOINTS, NEIGHBOR_PARTS, neighborKey, projectileKey } from '../art/neighborArt';
import { YARD } from '../art/yardArt';
import { MELEE_LINE_X } from '../config/layout';
import { neighborLook, neighborStats, type NeighborLook, type NeighborStats } from '../config/neighbor';
import type { BattleContext } from '../systems/BattleContext';
import type { Dog } from './Dog';
import { PizzaDelivery } from './PizzaDelivery';
import { moveToward, PoseBlender, Spring, wobble, wrapAngle } from '../fx/motion';
import { SpeechBubble, type BubbleTone } from '../fx/SpeechBubble';

type NeighborState = 'rising' | 'idle' | 'throwing' | 'kicking' | 'slamming' | 'roaring' | 'hosing' | 'grilling' | 'pizza' | 'shedTrip' | 'batting' | 'raging' | 'dying' | 'gone';

/** Rig anchor points, in logical pixels relative to his feet. */
const RIG = {
  hipY: -112,
  legX: 28,
  shoulderFront: { x: -66, y: -238 },
  shoulderBack: { x: 64, y: -236 },
  neck: { x: -6, y: -250 },
  hand: 128, // shoulder -> fist distance
  mouth: { x: -52, y: -292 },
};

/** Roar timing: the breath in, then the roar itself. */
const ROAR_MS = 1100;
const ROAR_RELEASE = 0.32;
/** Fire hose: grab the hose, spray, put it away. */
const HOSE_WINDUP_MS = 450;
const HOSE_RECOVER_MS = 350;
/** Dogs this far behind the nozzle tip (right at his feet) still get the full jet. */
const HOSE_UNDER_NOZZLE = 90;
/** Dogs this close to where the jet hits the lawn are blasted too. */
const HOSE_SPLASH_RADIUS = 100;
/** Eating a sausage off the barbecue, and catching the first-aid kit his wife throws. */
const GRILL_MS = 2600;
const PIZZA_EAT_MS = 1900;
/** Food heals like a potion: spread over this long. */
const HEAL_OVER_TIME_MS = 4000;
const KIT_FLIGHT_MS = 700;
/** Where plasters end up on his face, relative to his neck (x, y, rotation). */
const PLASTER_SPOTS = [[-44, -52, 0.5], [-14, -88, -0.4], [-58, -24, 0.15], [10, -40, -0.7]] as const;

/**
 * Visible battle damage. Each time his health first drops below a threshold he gets another tear in his
 * shirt and another mark on his face. It stays when he heals: food does not fix a black eye.
 */
const DAMAGE_STAGES = [
  { hp: 0.75, rip: [-30, -100], face: [[NEIGHBOR_DECALS.bruise, 8, -54, 0.2]] },
  { hp: 0.5, rip: [30, -55], face: [[NEIGHBOR_DECALS.blackEye, 6, -84, 0]] },
  { hp: 0.25, rip: [-50, -36], face: [[NEIGHBOR_DECALS.bump, -4, -116, 0.2], [NEIGHBOR_DECALS.scratch, 26, -50, -0.3]] },
] as const;
/** Below this much health he runs out of breath, and for a while after a fit of rage. */
const TIRED_HP = 0.3;
const EXHAUSTED_AFTER_RAGE_MS = 3200;
/** Least time between two lines he says on his own (bitten, idle grumbling). */
const CHAT_COOLDOWN_MS = 3800;

/** A sticker that moves with his head or torso: an offset from that part's pivot, in logical pixels. */
interface Decal {
  img: Phaser.GameObjects.Image;
  on: Phaser.GameObjects.Image;
  ox: number;
  oy: number;
  r: number;
  scale: number;
}

interface Kit {
  img: Phaser.GameObjects.Image;
  from: Phaser.Math.Vector2;
  t: number;
}

/** How far from his spot he can be and still get bitten by the dogs at the melee line. */
const BITE_REACH_FROM_HOME = 40;
/** Walking speed on his way to and from the shed. */
const WALK_SPEED = 230;
/** Half-width of the area a two-handed bat slam hits around the impact point. */
const BAT_SLAM_RADIUS = 230;
/**
 * Dogs closer than this (before his size scale) count as "close": he fights them hand to hand
 * (kick, stomp, a weapon from the shed) instead of throwing junk over their heads.
 */
const CLOSE_RANGE = 300;
/** How far in front of him a kick lands, before his size scale. */
const KICK_REACH = 250;
const KICK_MS = 620;

/** Stream is drawn above the actors (450..620) but below floating text. */
const STREAM_DEPTH = 1900;
/** The jet splashes down onto the lawn here at the latest. */
const GROUND_Y = 640;

/**
 * The bad neighbor. He throws junk at the dogs, stomps the ones biting his ankles,
 * flinches when bitten, and gets visibly more unhinged every level.
 */
export class Neighbor extends Phaser.GameObjects.Container {
  readonly stats: NeighborStats;
  readonly look: NeighborLook;
  hp: number;
  private mode: NeighborState = 'rising';

  private readonly rig: Phaser.GameObjects.Container;
  private readonly torso: Phaser.GameObjects.Image;
  private readonly head: Phaser.GameObjects.Image;
  private readonly armFront: Phaser.GameObjects.Image;
  private readonly armBack: Phaser.GameObjects.Image;
  private readonly legs: Phaser.GameObjects.Image[];
  /** Forearms (front, back) and shins (front, back): they hang from the elbows and knees and trail behind the limbs. */
  private readonly forearms: Phaser.GameObjects.Image[];
  private readonly shins: Phaser.GameObjects.Image[];
  private readonly joints = [0, 1, 2, 3].map(() => ({ angle: 0, vel: 0 }));
  private readonly parts: Phaser.GameObjects.Image[];
  private readonly held: Phaser.GameObjects.Image;
  private readonly rageGlow: Phaser.GameObjects.Image;

  private throwTimer: number;
  private slamTimer: number;
  private actionT = 0;
  /** Sound cues already played for the current action. */
  private swooshed = false;
  private hoseOn = false;
  private released = false;
  private flashMs = 0;
  private yellMs = 0;
  private squash = 0;
  private steamTimer = 0;
  private time = 0;
  /** Rage meter, 0..1. Fills from damage and time; when full he goes berserk. */
  private rage = 0;
  private rageMsLeft = 0;
  private swingTimer = 0;
  private reportedRage = -1;
  private reportedRaging = false;
  private shoutTimer = 0;
  private lastFlashAt = -1;
  private roarTimer: number;
  private hoseTimer: number;
  private wifeTimer: number;
  private bbqTimer: number;
  private kit: Kit | null = null;
  private plasters = 0;
  private grillFlared = false;
  private grillHealed = 0;
  /** Food heals like a potion: this much health still to come, at hotRate per ms. */
  private hotPool = 0;
  private hotRate = 0;
  private hotFxMs = 0;
  private pizzaTimer: number;
  private pizza: PizzaDelivery | null = null;
  private pizzaEatTimer = 0;
  private pizzaHealed = 0;
  private pizzaGrabbed = false;
  /** Set when a dog steals from him: he stamps as soon as he is free. */
  private stampQueued = false;
  private hasBat = false;
  /** What he grabbed from the shed this time; it is swung the same way whatever it is. */
  private weapon: ShedWeapon = SHED_WEAPONS[0];
  private batTimer: number;
  private batAttacksLeft = 0;
  private batAttackTimer = 0;
  private batMove: 'swing' | 'slam' | 'whirl' = 'swing';
  private whirlTick = 0;
  private smearFrom = 0;
  private tripPhase: 'walkOut' | 'inside' | 'walkBack' = 'walkOut';
  private tripReturning = false;
  private tripMs = 0;
  /** 1 facing left (towards the dogs), -1 facing right; in between while spinning. */
  private turn = 1;
  private readonly homeX: number;
  private readonly homeY: number;
  private hoseMs = 0;
  private hoseTarget: Dog | null = null;
  /** Current spray direction (arm rotation), eased towards the target. */
  private hoseAim = 0;
  private splashTimer = 0;
  private readonly stream: Phaser.GameObjects.Graphics;
  private readonly hoseTube: Phaser.GameObjects.Graphics;

  /** Eases every switch from one action to the next instead of snapping into the new pose. */
  private readonly blender: PoseBlender;
  /** Head snaps back and the body rocks a little when he is bitten. */
  private readonly flinch = new Spring(200, 11);
  /** Facing as shown: turns through a quick squeeze instead of flipping on one frame. */
  private turnShown = 1;
  /** How far into a walk he is, so the stride starts and stops softly. */
  private walkW = 0;
  private readonly bubble: SpeechBubble;
  private chatCooldown = 2500;
  private idleChatTimer = 6000 + Math.random() * 4000;
  private bitten = false;
  private damageStage = 0;
  private readonly decals: Decal[] = [];
  private exhaustedMs = 0;
  private tiredW = 0;
  private wasTired = false;
  private breathPhase = 0;
  private lastExhale = false;
  private sweatTimer = 0;
  private moodShown = 0;

  constructor(scene: Phaser.Scene, x: number, y: number, level: number) {
    super(scene, x, y);
    this.stats = neighborStats(level);
    this.look = neighborLook(level);
    this.hp = this.stats.maxHp;
    this.throwTimer = 1400;
    this.slamTimer = this.stats.slamIntervalMs;
    // The first special attacks come a bit sooner so every level shows them off.
    this.roarTimer = this.stats.roarIntervalMs * 0.6;
    this.hoseTimer = this.stats.hoseIntervalMs * 0.75;
    this.wifeTimer = this.stats.wifeIntervalMs * 0.3;
    this.bbqTimer = this.stats.bbqIntervalMs * 0.4;
    this.batTimer = this.stats.batIntervalMs * 0.5;
    this.pizzaTimer = this.stats.pizzaIntervalMs * 0.5;
    this.homeX = x;
    this.homeY = y;

    createNeighborTextures(scene, level, this.look);
    const P = NEIGHBOR_PARTS;
    const img = (part: Parameters<typeof neighborKey>[1], px: number, py: number, o: { w: number; h: number; ox: number; oy: number }) =>
      scene.add.image(px, py, neighborKey(level, part)).setOrigin(o.ox / o.w, o.oy / o.h).setScale(artScale());

    const shadow = scene.add.ellipse(0, 0, 220, 34, 0x000000, 0.35);
    this.rageGlow = scene.add.image(0, -170, FX.glow).setBlendMode(Phaser.BlendModes.ADD).setScale(4.2, 5).setTint(this.look.outfit >= 5 ? 0xff4a00 : 0xff2050).setAlpha(0.12 + this.look.rage * 0.3);
    this.armBack = img('arm', RIG.shoulderBack.x, RIG.shoulderBack.y, P.arm).setTint(0xb0a0a0);
    const forearmBack = img('forearm', RIG.shoulderBack.x, RIG.shoulderBack.y + NEIGHBOR_JOINTS.elbow, P.forearm).setTint(0xb0a0a0);
    const legBack = img('leg', RIG.legX, RIG.hipY, P.leg).setTint(0xc8bcbc);
    const shinBack = img('shin', RIG.legX, RIG.hipY + NEIGHBOR_JOINTS.knee, P.shin).setTint(0xc8bcbc);
    const legFront = img('leg', -RIG.legX, RIG.hipY, P.leg);
    const shinFront = img('shin', -RIG.legX, RIG.hipY + NEIGHBOR_JOINTS.knee, P.shin);
    this.torso = img('torso', 0, RIG.hipY + 8, P.torso);
    this.head = img('head', RIG.neck.x, RIG.neck.y, P.head);
    this.armFront = img('arm', RIG.shoulderFront.x, RIG.shoulderFront.y, P.arm);
    const forearmFront = img('forearm', RIG.shoulderFront.x, RIG.shoulderFront.y + NEIGHBOR_JOINTS.elbow, P.forearm);
    this.forearms = [forearmFront, forearmBack];
    this.shins = [shinFront, shinBack];
    this.held = scene.add.image(0, 0, projectileKey(this.stats.projectile)).setScale(artScale(1.1)).setVisible(false);
    this.legs = [legFront, legBack];
    this.parts = [forearmBack, this.armBack, shinBack, legBack, shinFront, legFront, this.torso, this.head, forearmFront, this.armFront];

    this.hoseTube = scene.add.graphics().setVisible(false);
    this.stream = scene.add.graphics().setDepth(STREAM_DEPTH).setVisible(false);
    this.rig = scene.add.container(0, 0, [this.rageGlow, forearmBack, this.armBack, shinBack, legBack, shinFront, legFront, this.hoseTube, this.torso, this.head, this.held, forearmFront, this.armFront]);
    this.add([shadow, this.rig]);
    const rot = (o: Phaser.GameObjects.Components.Transform) => ({ get: () => o.rotation, set: (v: number) => (o.rotation = v), angle: true });
    const num = <K extends 'x' | 'y' | 'scaleX' | 'scaleY'>(o: Record<K, number>, k: K) => ({ get: () => o[k], set: (v: number) => (o[k] = v) });
    this.blender = new PoseBlender([
      num(this.rig, 'y'),
      rot(this.rig),
      num(this.rig, 'scaleX'),
      num(this.rig, 'scaleY'),
      rot(this.armFront),
      rot(this.armBack),
      num(this.armFront, 'scaleY'),
      rot(legFront),
      rot(legBack),
      num(this.torso, 'scaleY'),
      num(this.head, 'scaleX'),
      num(this.head, 'scaleY'),
      rot(this.head),
      num(this.head, 'y'),
    ]);
    this.setScale(this.stats.scale);
    this.setDepth(y + 5);
    scene.add.existing(this);
    this.bubble = new SpeechBubble(scene);
  }

  get alive(): boolean {
    return this.mode !== 'dying' && this.mode !== 'gone';
  }

  /** Dogs may only bite once he is on his feet. */
  get targetable(): boolean {
    return this.alive && this.mode !== 'rising' && !(this.mode === 'shedTrip' && this.tripPhase === 'inside');
  }

  /**
   * Dogs at the melee line can only bite him while he stands at his spot, not while he walks
   * to the shed and back.
   */
  get inBiteReach(): boolean {
    return this.targetable && Math.abs(this.x - this.homeX) < BITE_REACH_FROM_HOME;
  }

  get isGone(): boolean {
    return this.mode === 'gone';
  }

  get centerY(): number {
    return this.y - 170 * this.scaleY;
  }

  /** Stand up from the ground: the new, angrier version of him. */
  rise(ctx: BattleContext, onReady: () => void): void {
    this.mode = 'rising';
    this.rig.setAngle(84).setY(20);
    this.setAlpha(0);
    this.scene.tweens.add({ targets: this, alpha: 1, duration: 300 });
    this.scene.tweens.add({
      targets: this.rig,
      angle: 0,
      y: 0,
      delay: 350,
      duration: 900,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.yellMs = 900;
        sfx.riseBoom(this.x);
        ctx.fx.shockwave(this.x, this.y, 0xff3d3d);
        this.scene.cameras.main.shake(380, 0.012);
        this.mode = 'idle';
        this.say(pick(this.stats.level === 1 ? FIRST_WORDS : GREETINGS), 'angry', true);
        onReady();
      },
    });
    ctx.fx.dust(this.x, this.y, 20);
    sfx.rise(this.x);
  }

  /** How fast his rage fills from damage (Rustige Muziek slows it). */
  rageGain = 1;

  takeDamage(amount: number): boolean {
    if (!this.targetable) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.mode !== 'raging') this.rage = Math.min(1, this.rage + (amount / this.stats.maxHp) * this.stats.rageFromDamage * this.rageGain);
    if (this.time - this.lastFlashAt > 0.14) {
      this.lastFlashAt = this.time;
      this.flashMs = 45;
    }
    this.squash = Math.min(1, this.squash + 0.25);
    if (Math.abs(this.flinch.value) < 0.6) this.flinch.kick(-2.2 - Math.random() * 1.6);
    if (Math.random() < 0.04) {
      this.yellMs = 350;
      sfx.hurt(this.x);
    }
    this.bitten = true;
    return this.hp <= 0;
  }

  /** Fall over and blow up. Calls back once he has left the stage. */
  die(ctx: BattleContext, onGone: () => void): void {
    this.blender.release();
    this.say(pick(LAST_WORDS), 'angry', true, 1300);
    this.mode = 'dying';
    this.stampQueued = false;
    this.rage = 0;
    this.head.setScale(artScale());
    this.yellMs = 99_999;
    this.armFront.rotation = this.armBack.rotation = 0;
    this.armFront.scaleY = artScale();
    this.legs[0].rotation = this.legs[1].rotation = 0;
    this.endHose();
    this.clearYardProps();
    this.hasBat = false;
    this.hideBat();
    this.turn = 1;
    this.stream.clear();
    const flicker = this.scene.time.addEvent({
      delay: 70,
      repeat: 12,
      callback: () => {
        const on = flicker.getRepeatCount() % 2 === 0;
        for (const p of this.parts) {
          if (on) p.setTintMode(Phaser.TintModes.FILL).setTint(0xffffff);
          else p.setTintMode(Phaser.TintModes.MULTIPLY).clearTint();
        }
        ctx.fx.sparkle(this.x + Phaser.Math.Between(-90, 90), this.y - Phaser.Math.Between(40, 300) * this.scaleY, 0xffe066, 4);
      },
    });
    this.scene.time.delayedCall(380, () => sfx.bodyFall(this.x));
    this.scene.tweens.add({
      targets: this.rig,
      angle: 78,
      y: 10,
      duration: 900,
      ease: 'Bounce.easeOut',
    });
    this.scene.time.delayedCall(950, () => {
      sfx.explosion(this.x, 1);
      sfx.bones();
      ctx.fx.explosion(this.x + 40, this.y - 90, 1.4);
      ctx.fx.confetti(this.x, this.y - 150, 120);
      this.scene.tweens.add({
        targets: this,
        alpha: 0,
        duration: 260,
        onComplete: () => {
          this.mode = 'gone';
          destroyNeighborTextures(this.scene, this.stats.level);
          onGone();
          this.destroy();
        },
      });
    });
  }

  update(dtMs: number, ctx: BattleContext): void {
    const dt = dtMs / 1000;
    this.time += dt;
    const posed = this.mode !== 'rising' && this.alive;
    if (posed) this.blender.begin();
    const modeBefore = this.mode;
    const moveBefore = this.batMove;

    if (this.mode === 'idle' && !ctx.intermission) {
      if (this.rage >= 1) this.startRage(ctx);
      else if (this.stampQueued) this.startStamp();
      else if (this.pizza?.ready && this.pizzaEatTimer <= 0 && !this.hasBat) this.startPizzaSlice();
      else this.think(dtMs, ctx);
    }
    if (this.mode === 'throwing') this.updateThrow(dtMs, ctx);
    if (this.mode === 'kicking') this.updateKick(dtMs, ctx);
    if (this.mode === 'slamming') this.updateSlam(dtMs, ctx);
    if (this.mode === 'roaring') this.updateRoar(dtMs, ctx);
    if (this.mode === 'hosing') this.updateHose(dtMs, ctx);
    if (this.mode === 'grilling') this.updateGrill(dtMs, ctx);
    if (this.mode === 'pizza') this.updatePizzaSlice(dtMs, ctx);
    if (this.mode === 'shedTrip') this.updateShedTrip(dtMs, ctx);
    if (this.mode === 'batting') this.updateBatting(dtMs, ctx);
    if (this.alive) {
      this.updateKit(dtMs, ctx);
      this.updatePizza(dtMs, ctx);
      this.updateHealOverTime(dtMs, ctx);
    }
    if (this.mode === 'raging') this.updateRage(dtMs, ctx);
    this.reportRage(ctx);
    if (this.alive) {
      this.updateDamageStage(ctx);
      this.updateChatter(dtMs);
    }

    // Every change of action blends over from the pose he was in.
    if (this.mode !== modeBefore || (this.mode === 'batting' && this.batMove !== moveBefore)) {
      this.blender.transition(this.mode === 'raging' ? 140 : this.mode === 'idle' ? 260 : 200);
    }
    this.animate(dt, ctx, posed && this.alive);
    this.syncDecals();
    this.bubble.follow(this.x + RIG.mouth.x * this.scaleX, this.y + (RIG.mouth.y - 40 + this.rig.y) * this.scaleY, dtMs);
  }

  // ---------- character: talking, battle damage, getting tired ----------

  /**
   * Say a line in a speech balloon. Chatter (`important` false) waits for a quiet moment;
   * important lines (reactions to something that just happened) always come through.
   */
  private say(text: string, tone: BubbleTone, important = false, ms?: number): void {
    if (!important && (this.chatCooldown > 0 || this.bubble.showing)) return;
    this.bubble.say(text, tone, ms);
    this.chatCooldown = CHAT_COOLDOWN_MS;
    this.idleChatTimer = 7000 + Math.random() * 5000;
  }

  /** His balloon is up. */
  get speaking(): boolean {
    return this.bubble.showing;
  }

  /** Answer someone (his wife at the window): goes through unless he is already talking. */
  answer(text: string, tone: BubbleTone = 'grumble'): void {
    if (!this.alive || this.bubble.showing) return;
    this.say(text, tone, true);
  }

  private get mood(): number {
    if (this.mode === 'raging') return 2;
    const hurt = this.hp / this.stats.maxHp < 0.25 ? 1 : 0;
    return Math.max(hurt, this.rage >= 0.66 ? 2 : this.rage >= 0.33 ? 1 : 0);
  }

  private get tired(): boolean {
    return this.alive && this.mode !== 'raging' && this.mode !== 'rising' && (this.hp / this.stats.maxHp < TIRED_HP || this.exhaustedMs > 0);
  }

  private updateChatter(dtMs: number): void {
    this.chatCooldown -= dtMs;
    this.idleChatTimer -= dtMs;
    if (this.bitten) {
      this.bitten = false;
      if (Math.random() < 0.1) this.say(pick(OUCH), this.mood === 2 ? 'angry' : 'grumble');
    }
    if (this.idleChatTimer <= 0 && this.mode === 'idle') {
      this.idleChatTimer = 7000 + Math.random() * 5000;
      if (this.tired) this.say(pick(TIRED_WORDS), 'tired');
      else if (this.mood === 2) this.say(pick(FURIOUS_WORDS), 'angry');
      else this.say(pick(GRUMBLES), 'grumble');
    }
    // Getting properly angry shows on his face; say so the first time.
    const mood = this.mood;
    if (mood > this.moodShown && this.mode !== 'raging') {
      if (mood === 2) this.say(pick(FURIOUS_WORDS), 'angry');
      this.flinch.kick(-1.5);
    }
    this.moodShown = mood;
  }

  private updateDamageStage(ctx: BattleContext): void {
    const health = this.hp / this.stats.maxHp;
    while (this.damageStage < DAMAGE_STAGES.length && health < DAMAGE_STAGES[this.damageStage].hp) {
      const stage = DAMAGE_STAGES[this.damageStage++];
      const [rx, ry] = stage.rip;
      const ripKey = neighborKey(this.stats.level, `rip${this.damageStage}` as 'rip1' | 'rip2' | 'rip3');
      this.addDecal(ripKey, this.torso, rx, ry, (Math.random() - 0.5) * 0.6);
      for (const [key, ox, oy, r] of stage.face) this.addDecal(key, this.head, ox, oy, r);
      ctx.fx.sparkle(this.x + RIG.neck.x * this.scaleX, this.y + (RIG.neck.y - 60) * this.scaleY, 0xffffff, 6);
      sfx.hurt(this.x);
      this.yellMs = Math.max(this.yellMs, 450);
      this.say(DAMAGE_WORDS[this.damageStage - 1], 'angry', true);
    }
  }

  /** Stick something on his head or torso; it pops on and moves with that part from now on. */
  private addDecal(key: string, on: Phaser.GameObjects.Image, ox: number, oy: number, r: number, scale = 1): void {
    const img = this.scene.add.image(0, 0, key);
    // Face marks go just above the head; tears just above the torso, so the arms and head still cover them.
    this.rig.addAt(img, this.rig.getIndex(on) + 1);
    const decal: Decal = { img, on, ox, oy, r, scale: artScale(scale) };
    this.decals.push(decal);
    this.parts.push(img);
    const grow = { k: 2 };
    this.scene.tweens.add({ targets: grow, k: 1, duration: 220, ease: 'Back.easeOut', onUpdate: () => (decal.scale = artScale(scale * grow.k)), onComplete: () => (decal.scale = artScale(scale)) });
    this.syncDecals();
  }

  private syncDecals(): void {
    for (const d of this.decals) {
      const sx = d.on.scaleX / artScale(), sy = d.on.scaleY / artScale();
      const cos = Math.cos(d.on.rotation), sin = Math.sin(d.on.rotation);
      const x = d.ox * sx, y = d.oy * sy;
      d.img.setPosition(d.on.x + x * cos - y * sin, d.on.y + x * sin + y * cos);
      d.img.setRotation(d.on.rotation + d.r).setScale(d.scale * sx, d.scale * sy);
    }
  }

  /** Out of breath: heaving shoulders, puffs from his mouth, a hijg now and then, and sweat. */
  private updateTired(dt: number, ctx: BattleContext): void {
    this.exhaustedMs = Math.max(0, this.exhaustedMs - dt * 1000);
    const tired = this.tired;
    this.tiredW += ((tired ? 1 : 0) - this.tiredW) * Math.min(1, dt * 3);
    if (tired && !this.wasTired) this.say(pick(TIRED_WORDS), 'tired', this.exhaustedMs > 0);
    this.wasTired = tired;
    if (this.tiredW < 0.05) return;
    this.breathPhase += dt * Phaser.Math.Linear(2.4, 6.5, this.tiredW);
    const exhale = Math.sin(this.breathPhase) < 0;
    if (exhale && !this.lastExhale && tired) {
      const mx = this.x + RIG.mouth.x * this.scaleX, my = this.y + (RIG.mouth.y + 30) * this.scaleY;
      ctx.fx.breathPuff(mx, my, this.scaleX < 0 ? 0 : 180);
      sfx.pant(this.x, false);
    } else if (!exhale && this.lastExhale && tired) {
      sfx.pant(this.x, true);
    }
    this.lastExhale = exhale;
    this.sweatTimer -= dt * 1000;
    if (tired && this.sweatTimer <= 0) {
      this.sweatTimer = 500 + Math.random() * 500;
      this.dripSweat();
    }
  }

  private dripSweat(): void {
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = this.x + (RIG.neck.x + side * 30 + 4) * this.scaleX;
    const y = this.y + (RIG.neck.y - 120 + Math.random() * 30) * this.scaleY;
    const drop = this.scene.add.image(x, y, NEIGHBOR_DECALS.sweat).setScale(artScale(this.stats.scale * 1.1)).setDepth(this.depth + 1);
    this.scene.tweens.add({
      targets: drop,
      x: x + side * Phaser.Math.Between(14, 30) * this.stats.scale,
      y: y + Phaser.Math.Between(50, 80) * this.stats.scale,
      alpha: 0,
      duration: 650,
      ease: 'Quad.easeIn',
      onComplete: () => drop.destroy(),
    });
  }

  private think(dtMs: number, ctx: BattleContext): void {
    this.throwTimer -= dtMs;
    this.slamTimer -= dtMs;
    this.roarTimer -= dtMs;
    this.hoseTimer -= dtMs;
    this.wifeTimer -= dtMs;
    this.bbqTimer -= dtMs;
    this.pizzaTimer -= dtMs;
    const health = this.hp / this.stats.maxHp;
    // The pizza courier also comes by without interrupting him.
    if (this.pizzaTimer <= 0 && health < this.stats.pizzaHpThreshold && !this.pizza) {
      this.pizzaTimer = this.stats.pizzaIntervalMs;
      const spot = new Phaser.Math.Vector2(ctx.yard.pizzaSpot.x, ctx.yard.pizzaSpot.y);
      this.pizza = new PizzaDelivery(this.scene, spot, this.stats.pizzaSlices);
      this.pizzaEatTimer = 0;
    }
    // His wife helps without interrupting him.
    if (this.wifeTimer <= 0 && health < this.stats.wifeHpThreshold && !this.kit && ctx.yard.wifeAvailable) {
      this.wifeTimer = this.stats.wifeIntervalMs;
      ctx.yard.callWife((x, y) => this.catchKitThrow(x, y));
    }
    if (this.bbqTimer <= 0 && health < this.stats.bbqHpThreshold && !this.hasBat) {
      this.bbqTimer = this.stats.bbqIntervalMs;
      this.mode = 'grilling';
      this.actionT = 0;
      this.released = false;
      this.swooshed = false;
      this.grillFlared = false;
      this.grillHealed = 0;
      return;
    }
    // Read the battlefield: who is up close, who is still out on the lawn.
    const field = this.readField(ctx);
    if (this.roarTimer <= 0 && this.wantsToRoar(field, health)) {
      this.mode = 'roaring';
      sfx.inhale(this.x);
      this.actionT = 0;
      this.released = false;
      this.swooshed = false;
      this.roarTimer = this.stats.roarIntervalMs;
      return;
    }
    // With the bat in hand he only fights with the bat.
    if (this.hasBat) {
      this.batAttackTimer -= dtMs;
      if (this.batAttackTimer <= 0 && this.dogsInBatRange(ctx).length > 0) this.startBatMove(ctx);
      return;
    }
    this.batTimer -= dtMs;
    // Dogs up close: hand to hand. Stomp the biters, fetch a weapon, or kick.
    if (field.close > 0) {
      if (this.slamTimer <= 0 && field.biters >= 3) {
        this.startStamp();
        return;
      }
      // A weapon is only worth the walk to the shed when there is something to hit.
      if (this.batTimer <= 0 && (field.close >= 2 || field.biters >= 1)) {
        this.batTimer = this.stats.batIntervalMs;
        this.startShedTrip(false);
        return;
      }
    }
    // The hose is for keeping a pack at a distance: he uses it when dogs are still coming at him,
    // and only turns it on dogs at his feet if it has been waiting a long time.
    const hoseOverdue = this.hoseTimer <= -this.stats.hoseIntervalMs * 0.5;
    const hoseWanted = field.far >= 2 || field.close === 0 || hoseOverdue;
    const target = this.hoseTimer <= 0 && hoseWanted ? pickHoseTarget(ctx.dogs, this.x) : null;
    if (target) {
      this.startHose(target);
      return;
    }
    if (this.throwTimer <= 0 && field.alive > 0) {
      this.throwTimer = this.stats.throwIntervalMs;
      // Nobody kicks at a dog across the lawn, and nobody throws a slipper at the dog on his foot.
      if (field.close > 0) {
        this.startKick();
        return;
      }
      this.mode = 'throwing';
      this.actionT = 0;
      this.released = false;
      this.swooshed = false;
      this.held.setVisible(true);
    }
  }

  /** How the fight stands right now: how many dogs are close, far, biting, and could be dazed by a roar. */
  private readField(ctx: BattleContext): { alive: number; close: number; far: number; biters: number; roarable: number } {
    const closeX = this.x - CLOSE_RANGE * this.stats.scale;
    let alive = 0, close = 0, far = 0, biters = 0, roarable = 0;
    for (const d of ctx.dogs) {
      if (!d.alive || d.isHidden) continue;
      alive++;
      if (d.isEngaged) biters++;
      // A dog off chasing something else is no threat for now.
      if (d.isLured || d.isChasingCat) continue;
      if (d.x > closeX) close++;
      else far++;
      if (!d.isStunned && Math.hypot(d.x - this.x, d.y - this.y) < this.stats.roarRadius) roarable++;
    }
    return { alive, close, far, biters, roarable };
  }

  /**
   * The roar works at any distance, but he saves it for when it counts: a crowd of dogs at once,
   * several at his ankles, or when he is hurt and needs a breather. He doesn't waste it on dogs
   * that are already dazed.
   */
  private wantsToRoar(field: { biters: number; roarable: number }, health: number): boolean {
    if (field.roarable === 0) return false;
    if (field.biters >= 2 || field.roarable >= 3) return true;
    if (field.roarable >= 2 && health < 0.5) return true;
    // Long overdue: two dogs will do.
    return field.roarable >= 2 && this.roarTimer <= -this.stats.roarIntervalMs * 0.5;
  }

  private startKick(): void {
    this.mode = 'kicking';
    this.actionT = 0;
    this.released = false;
    this.swooshed = false;
  }

  /** Schoppen: weight on the back leg, knee up, and the front foot snaps out at the dogs in front of him. */
  private updateKick(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / KICK_MS);
    const E = Phaser.Math.Easing;
    const CHAMBER = 0.38, HIT = 0.5;
    let leg: number;
    let lean: number;
    if (t < CHAMBER) {
      // Pull the foot back, lean back for balance.
      const k = E.Quadratic.Out(t / CHAMBER);
      leg = -0.45 * k;
      lean = 0.08 * k;
    } else if (t < HIT) {
      const k = E.Cubic.In((t - CHAMBER) / (HIT - CHAMBER));
      leg = -0.45 + k * 1.75;
      lean = 0.08 + k * 0.06;
    } else {
      const k = E.Cubic.Out((t - HIT) / (1 - HIT));
      leg = 1.3 * (1 - k);
      lean = 0.14 * (1 - k);
    }
    this.legs[0].rotation = leg;
    this.legs[1].rotation = -0.1 * Math.sin(Math.min(1, t) * Math.PI);
    this.rig.rotation = lean;
    this.rig.y = -6 * Math.sin(Math.min(1, t) * Math.PI);
    // Arms out for balance.
    this.armFront.rotation = 0.6 * Math.sin(Math.min(1, t) * Math.PI);
    this.armBack.rotation = -0.7 * Math.sin(Math.min(1, t) * Math.PI);
    if (!this.swooshed && t > CHAMBER * 0.5) {
      this.swooshed = true;
      sfx.grunt(this.x);
    }

    if (!this.released && t >= HIT) {
      this.released = true;
      this.yellMs = 220;
      const reachX = this.x - KICK_REACH * this.stats.scale;
      const hit = ctx.dogs
        .filter((d) => d.alive && !d.isHidden && !d.isLured && d.x > reachX && d.x < this.x + 60)
        .sort((a, b) => b.x - a.x)
        .slice(0, this.stats.kickTargets);
      const fx = this.x - 170 * this.stats.scale;
      if (hit.length) {
        sfx.rageHit(fx);
        this.scene.cameras.main.shake(110, 0.005);
        ctx.fx.floatText(fx, this.y - 200, 'TRAP!', '#ffe066', 28, true);
        if (Math.random() < 0.3) this.say(pick(KICK_WORDS), 'shout');
      }
      ctx.fx.dust(fx, this.y, 5);
      for (const dog of hit) {
        dog.takeDamage(this.stats.kickDamage, ctx, 380 + Math.random() * 160, 1.1);
        ctx.fx.biteImpact(dog.x, dog.y - 30, true, true);
      }
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.rig.setRotation(0).setY(0);
      this.armFront.rotation = this.armBack.rotation = 0;
      this.legs[0].rotation = this.legs[1].rotation = 0;
    }
  }

  /** The meter is full: he snaps. */
  private startRage(ctx: BattleContext): void {
    this.mode = 'raging';
    this.rageMsLeft = this.stats.rageDurationMs;
    this.swingTimer = 250;
    this.held.setVisible(false);
    this.yellMs = this.stats.rageDurationMs;
    this.scene.cameras.main.shake(400, 0.014);
    this.scene.cameras.main.flash(160, 255, 40, 40);
    sfx.rageStart(this.x);
    this.say(pick(RAGE_WORDS), 'shout', true, 1400);
    ctx.fx.shockwave(this.x, this.y, 0xff1a1a);
    ctx.state.events.emit('banner', { title: 'WOEDE!!!', subtitle: `${this.stats.name} ontploft`, color: 0xff2a2a });
  }

  /** Arms windmilling, hopping and spinning, swatting away every dog in reach. */
  private updateRage(dtMs: number, ctx: BattleContext): void {
    this.rageMsLeft -= dtMs;
    this.rage = Math.max(0, this.rageMsLeft / this.stats.rageDurationMs);
    const t = this.time;
    this.armFront.rotation = t * 15;
    this.armBack.rotation = -t * 13 + Math.PI;
    this.rig.y = -Math.abs(Math.sin(t * 9)) * 26;
    this.rig.rotation = Math.sin(t * 7) * 0.16;
    this.legs[0].rotation = Math.sin(t * 18) * 0.35;
    this.legs[1].rotation = -Math.sin(t * 18) * 0.35;

    // His head swells while he screams.
    this.head.setScale(artScale(1.18 + Math.sin(t * 30) * 0.04));
    this.shoutTimer -= dtMs;
    if (this.shoutTimer <= 0) {
      this.shoutTimer = 650;
      // Shouts go in his balloon, each one popping in over the last; the first line of the fit stays up a bit longer.
      if (this.rageMsLeft < this.stats.rageDurationMs - 1100) this.say(pick(SHOUTS), 'shout', true, 900);
      sfx.shout(this.x);
    }

    this.swingTimer -= dtMs;
    if (this.swingTimer <= 0) {
      this.swingTimer = this.stats.rageSwingIntervalMs;
      const reachX = this.x - 300 * this.scaleX;
      const hitX = this.x - Phaser.Math.Between(120, 220) * this.scaleX;
      const hitY = this.y - Phaser.Math.Between(20, 120);
      sfx.rageHit(hitX);
      ctx.fx.ring(hitX, hitY, 0xff3d1a, 0.2, 1.6, 260);
      ctx.fx.sparkle(hitX, hitY, 0xffb02e, 6);
      ctx.fx.dust(hitX, this.y, 6);
      this.scene.cameras.main.shake(120, 0.006);
      for (const dog of ctx.dogs) {
        if (!dog.alive || dog.x < reachX) continue;
        // Dogs get swatted across the lawn: further and higher than a ground slam.
        dog.takeDamage(this.stats.rageSwingDamage, ctx, 520 + Math.random() * 380, 1.5 + Math.random() * 0.6);
        ctx.fx.biteImpact(dog.x, dog.y - 30, true, true);
      }
    }

    if (this.rageMsLeft <= 0) {
      this.rage = 0;
      this.mode = 'idle';
      this.exhaustedMs = EXHAUSTED_AFTER_RAGE_MS;
      this.yellMs = 0;
      this.head.setScale(artScale());
      this.rig.setY(0).setRotation(0);
      this.armFront.rotation = this.armBack.rotation = 0;
      this.throwTimer = 900;
      if (this.hasBat) this.showBat();
      ctx.fx.dust(this.x, this.y, 16);
    }
  }

  /** Brul: inhale, then a roar so loud that every dog nearby is dazed for a moment. */
  private updateRoar(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / ROAR_MS);
    if (t < ROAR_RELEASE) {
      // Deep breath: lean back, chest up, arms pulled back.
      const k = Phaser.Math.Easing.Quadratic.Out(t / ROAR_RELEASE);
      this.rig.rotation = k * 0.1;
      this.torso.scaleY = artScale(1 + k * 0.06);
      this.head.setScale(artScale(1 - k * 0.04));
      this.armFront.rotation = -k * 0.5;
      this.armBack.rotation = k * 0.5;
    } else {
      // The roar: lunge forward, arms flung wide, head swollen.
      const k = Math.min(1, (t - ROAR_RELEASE) / 0.12);
      const fade = t > 0.85 ? Math.max(0, (1 - t) / 0.15) : 1;
      this.rig.rotation = (0.1 - k * 0.22) * fade;
      this.torso.scaleY = artScale(1 + 0.06 * fade);
      this.head.setScale(artScale(1 + (0.32 + Math.sin(this.time * 40) * 0.03) * k * fade));
      this.armFront.rotation = (1.3 + Math.sin(this.time * 30) * 0.08) * k * fade;
      this.armBack.rotation = -1.1 * k * fade;
    }

    if (!this.released && t >= ROAR_RELEASE) {
      this.released = true;
      const mx = this.x + RIG.mouth.x * this.scaleX;
      const my = this.y + RIG.mouth.y * this.scaleY;
      sfx.roar(this.x);
      ctx.fx.roarBlast(mx, my, this.stats.roarRadius);
      ctx.fx.ring(this.x - 60, this.y, 0xfff0c0, 0.3, (this.stats.roarRadius / 64) * 1.1, 700, 0.3);
      ctx.fx.dust(this.x - 120, this.y, 14);
      ctx.fx.floatText(mx - 40, my - 50, 'BRUUUUL!!', '#fff3b0', 46, true);
      this.scene.cameras.main.shake(520, 0.013);
      for (const dog of ctx.dogs) {
        if (!dog.alive || Math.hypot(dog.x - this.x, dog.y - this.y) > this.stats.roarRadius) continue;
        dog.stun(this.stats.roarStunMs);
        sfx.whimper(dog.x);
        ctx.fx.sparkle(dog.x, dog.y - 60, 0xffe066, 3);
      }
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.rig.setRotation(0);
      this.head.setScale(artScale());
      this.torso.scaleY = artScale();
      this.armFront.rotation = this.armBack.rotation = 0;
    }
  }

  private startHose(target: Dog): void {
    this.mode = 'hosing';
    this.hoseMs = 0;
    this.hoseTarget = target;
    this.hoseAim = 0;
    this.hoseTimer = this.stats.hoseIntervalMs;
    this.held.setTexture(HOSE_NOZZLE_KEY).setScale(artScale(1.15)).setVisible(true);
    this.hoseTube.setVisible(true);
    this.yellMs = 400;
    this.say(pick(HOSE_WORDS), 'shout', true);
    sfx.shout(this.x);
  }

  /** Brandslang: aim at a dog and sweep a jet of water over that part of the lawn. */
  private updateHose(dtMs: number, ctx: BattleContext): void {
    this.hoseMs += dtMs;
    const dt = dtMs / 1000;
    const sprayEnd = HOSE_WINDUP_MS + this.stats.hoseDurationMs;
    const spraying = this.hoseMs >= HOSE_WINDUP_MS && this.hoseMs < sprayEnd;

    // Keep aiming at whichever dog is at the front right now (the aim itself eases over).
    this.hoseTarget = pickHoseTarget(ctx.dogs, this.x) ?? this.hoseTarget;
    const sx = this.x + RIG.shoulderFront.x * this.scaleX;
    const sy = this.y + RIG.shoulderFront.y * this.scaleY;
    let desired = this.hoseAim;
    if (this.hoseTarget) desired = Math.atan2(-(this.hoseTarget.x - sx), this.hoseTarget.y - 30 - sy);
    // A slow sweep around the target makes it a proper area attack.
    if (spraying) desired += Math.sin((this.hoseMs - HOSE_WINDUP_MS) / 260) * 0.16;
    this.hoseAim += (desired - this.hoseAim) * Math.min(1, dt * (spraying ? 6 : 10));

    const out = this.hoseMs < HOSE_WINDUP_MS ? Phaser.Math.Easing.Back.Out(this.hoseMs / HOSE_WINDUP_MS) : 1;
    const back = this.hoseMs > sprayEnd ? Math.min(1, (this.hoseMs - sprayEnd) / HOSE_RECOVER_MS) : 0;
    this.armFront.rotation = this.hoseAim * out * (1 - back) + (spraying ? (Math.random() - 0.5) * 0.04 : 0);
    this.armBack.rotation = -0.5 * out * (1 - back);
    // Braced against the kick of the hose.
    this.rig.rotation = (spraying ? 0.07 : 0.03 * out) * (1 - back);
    this.drawHoseTube();

    this.stream.clear();
    this.stream.setVisible(spraying);
    if (spraying) {
      if (!this.hoseOn) sfx.hoseStart(this.x);
      sfx.hose(this.x - 150);
      this.sprayWater(dtMs, ctx);
    }
    this.hoseOn = spraying;

    if (this.hoseMs >= sprayEnd + HOSE_RECOVER_MS) {
      this.endHose();
      this.mode = 'idle';
      this.rig.setRotation(0);
      this.armFront.rotation = this.armBack.rotation = 0;
      this.throwTimer = Math.max(this.throwTimer, 700);
    }
  }

  /** Draw the jet from the nozzle and soak every dog inside the spray cone. */
  private sprayWater(dtMs: number, ctx: BattleContext): void {
    const a = this.forearms[0].rotation;
    const dirX = -Math.sin(a);
    const dirY = Math.cos(a);
    const tip = this.handWorld(RIG.hand + 58);
    // Length until it hits the lawn or runs out of pressure.
    let len = this.stats.hoseRange;
    if (dirY > 0.01) len = Math.min(len, (GROUND_Y - tip.y) / dirY);
    len = Math.max(80, len);
    const spread = Math.tan(this.stats.hoseConeHalfAngle);

    const g = this.stream;
    const nx = -dirY;
    const ny = dirX;
    const now = this.time;
    const SEG = 10;
    const band = (widthAt: (k: number) => number, wobble: number) => {
      const left: Phaser.Math.Vector2[] = [];
      const right: Phaser.Math.Vector2[] = [];
      for (let i = 0; i <= SEG; i++) {
        const k = i / SEG;
        const w = widthAt(k);
        const off = Math.sin(now * 28 - k * 9) * wobble * k;
        const cx = tip.x + dirX * len * k + nx * off;
        const cy = tip.y + dirY * len * k + ny * off;
        left.push(new Phaser.Math.Vector2(cx + nx * w, cy + ny * w));
        right.push(new Phaser.Math.Vector2(cx - nx * w, cy - ny * w));
      }
      return left.concat(right.reverse());
    };
    g.fillStyle(0x4dabf7, 0.35);
    g.fillPoints(band((k) => 7 + spread * len * k * 0.85, 10), true);
    g.fillStyle(0x9fdcff, 0.6);
    g.fillPoints(band((k) => 5 + spread * len * k * 0.45, 7), true);
    g.fillStyle(0xffffff, 0.75);
    g.fillPoints(band((k) => 2.5 + 6 * k, 4), true);

    const endX = tip.x + dirX * len;
    const endY = tip.y + dirY * len;
    const angleDeg = Phaser.Math.RadToDeg(Math.atan2(dirY, dirX));
    this.splashTimer -= dtMs;
    const splashNow = this.splashTimer <= 0;
    if (splashNow) {
      this.splashTimer = 45;
      ctx.fx.waterSplash(endX, endY, angleDeg, 4);
    }

    const dt = dtMs / 1000;
    for (const dog of ctx.dogs) {
      if (!dog.alive) continue;
      const dx = dog.x - tip.x;
      const dy = dog.y - 30 - tip.y;
      const along = dx * dirX + dy * dirY;
      const across = Math.abs(dx * nx + dy * ny);
      // In the jet (dogs right under the nozzle count too), or in the splash where it hits the lawn.
      const inJet = along > -HOSE_UNDER_NOZZLE && along <= len + 60 && across <= Math.max(55, 30 + spread * along);
      const inSplash = Math.hypot(dog.x - endX, dog.y - 30 - endY) < HOSE_SPLASH_RADIUS;
      if (!inJet && !inSplash) continue;
      // Every dog it hits gets blasted well back across the lawn.
      dog.soak(this.stats.hoseDps * dt * ctx.world.hoseFactor, this.stats.hosePushSpeed * ctx.world.hoseFactor, ctx);
      if (splashNow) ctx.fx.waterSplash(dog.x + 10, dog.y - 30, angleDeg, 3);
    }
  }

  /** The garden hose runs from his fist back to a tap behind him. */
  private drawHoseTube(): void {
    const hand = this.handLocal(RIG.hand - 4);
    const hx = hand.x;
    const hy = hand.y;
    const g = this.hoseTube;
    g.clear();
    const curve = new Phaser.Curves.CubicBezier(
      new Phaser.Math.Vector2(hx, hy),
      new Phaser.Math.Vector2(hx + 40, hy + 120),
      new Phaser.Math.Vector2(150, -20),
      new Phaser.Math.Vector2(190, 0),
    );
    g.lineStyle(13, 0x1e3a14, 1);
    curve.draw(g, 24);
    g.lineStyle(8, 0x3fae3a, 1);
    curve.draw(g, 24);
    g.lineStyle(2, 0xa6f08a, 0.8);
    curve.draw(g, 24);
  }

  private endHose(): void {
    this.held.setTexture(projectileKey(this.stats.projectile)).setScale(artScale(1.1)).setVisible(false);
    this.hoseTube.clear().setVisible(false);
    this.stream.clear().setVisible(false);
    this.hoseTarget = null;
  }

  // ---------- the baseball bat ----------

  private showBat(): void {
    this.held.setTexture(this.weapon.key).setOrigin(0.5, 0.08).setScale(artScale(1.25)).setVisible(true);
  }

  private hideBat(): void {
    this.held.setTexture(projectileKey(this.stats.projectile)).setOrigin(0.5).setScale(artScale(1.1)).setVisible(false);
  }

  /** Off to the shed: to fetch the bat, or (returning) to put it back. */
  private startShedTrip(returning: boolean): void {
    this.mode = 'shedTrip';
    this.tripPhase = 'walkOut';
    this.tripReturning = returning;
    this.tripMs = 0;
  }

  private updateShedTrip(dtMs: number, ctx: BattleContext): void {
    const dt = dtMs / 1000;
    const door = ctx.yard.shedDoorway;
    if (this.tripPhase === 'walkOut' || this.tripPhase === 'walkBack') {
      const out = this.tripPhase === 'walkOut';
      const tx = out ? door.x : this.homeX;
      const ty = out ? door.y : this.homeY;
      const dx = tx - this.x;
      const step = WALK_SPEED * dt;
      this.turn = dx > 0 ? -1 : 1;
      this.x += Math.sign(dx) * Math.min(Math.abs(dx), step);
      this.y += (ty - this.y) * Math.min(1, dt * 4);
      this.setDepth(this.y + 5);
      // A stomping walk: legs swing, the body is highest as the legs pass each other and drops
      // onto each step, he leans into the walk and the arms pump against the legs.
      const w = this.time * 11;
      const ease = Math.min(1, Math.abs(dx) / 40);
      this.legs[0].rotation = Math.sin(w) * 0.36 * ease;
      this.legs[1].rotation = -Math.sin(w) * 0.36 * ease;
      this.rig.y = (-Math.abs(Math.cos(w)) * 9 + 3) * ease;
      this.rig.rotation = (-0.06 + Math.sin(w * 2) * 0.012) * ease;
      this.armBack.rotation = Math.sin(w) * 0.4 * ease;
      if (!this.hasBat) this.armFront.rotation = -Math.sin(w) * 0.4 * ease;
      else this.armFront.rotation = -0.5 + Math.sin(w) * 0.08;
      if (Math.abs(dx) < 2) {
        this.rig.y = 0;
        this.rig.rotation = 0;
        this.legs[0].rotation = this.legs[1].rotation = 0;
        if (out) {
          this.tripPhase = 'inside';
          this.tripMs = this.tripReturning ? 600 : 1500;
          ctx.yard.openShed();
          this.scene.tweens.add({ targets: this, alpha: 0, duration: 220 });
          if (!this.tripReturning) {
            ctx.yard.rattleShed(1300);
            sfx.grunt(door.x);
            if (Math.random() < this.stats.shedCatChance) ctx.releaseCat(door.x - 20, door.y, this.stats.maxHp * this.stats.shedCatHpFrac);
          }
        } else {
          this.turn = 1;
          this.mode = 'idle';
          this.armFront.rotation = this.armBack.rotation = 0;
          this.throwTimer = Math.max(this.throwTimer, 500);
        }
      }
      return;
    }
    // Inside the shed.
    this.tripMs -= dtMs;
    if (this.tripMs <= 0) {
      if (this.tripReturning) {
        this.hasBat = false;
        this.hideBat();
      } else {
        this.hasBat = true;
        this.weapon = SHED_WEAPONS[Phaser.Math.Between(0, SHED_WEAPONS.length - 1)];
        this.showBat();
        this.batAttacksLeft = this.stats.batAttacks;
        this.batAttackTimer = 500;
        this.say(`Haha, mijn ${this.weapon.name.toLowerCase()}!`, 'happy', true);
        sfx.laugh(door.x);
        this.yellMs = 700;
      }
      this.scene.tweens.add({ targets: this, alpha: 1, duration: 200 });
      this.scene.time.delayedCall(350, () => ctx.yard.closeShed());
      this.tripPhase = 'walkBack';
    }
  }

  /** Dogs close enough to be reached with the bat. */
  private dogsInBatRange(ctx: BattleContext): Dog[] {
    const reach = this.stats.batReach * this.stats.scale;
    return ctx.dogs.filter((d) => d.alive && !d.isLured && d.x > this.x - reach && d.x < this.x + 60);
  }

  private startBatMove(ctx: BattleContext): void {
    const inRange = this.dogsInBatRange(ctx);
    // A dog in range might snatch the bat right out of his hands before he swings.
    if (Math.random() < this.stats.batStealChance) {
      this.loseBat(inRange.sort((a, b) => b.x - a.x)[0], ctx);
      return;
    }
    const near = inRange.length;
    const r = Math.random();
    this.batMove = near >= 4 && r < 0.35 ? 'whirl' : near >= 2 && r < 0.7 ? 'slam' : 'swing';
    this.mode = 'batting';
    this.actionT = 0;
    this.released = false;
    this.swooshed = false;
    this.whirlTick = 0;
    this.smearFrom = this.armFront.rotation;
    if (this.batMove !== 'whirl') sfx.grunt(this.x);
    if (this.batMove === 'whirl') ctx.fx.floatText(this.x - 60, this.y - 360 * this.stats.scale, 'WOEOESJ!', '#ffe066', 30, true);
  }

  private updateBatting(dtMs: number, ctx: BattleContext): void {
    if (this.batMove === 'swing') this.updateBatSwing(dtMs, ctx);
    else if (this.batMove === 'slam') this.updateBatSlam(dtMs, ctx);
    else this.updateWhirlwind(dtMs, ctx);
    if (this.actionT >= 1) this.finishBatMove();
  }

  /** A full baseball swing: load up behind the shoulder, rotate through, follow through. */
  private updateBatSwing(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 950);
    const WIND = 0.42, HIT = 0.56;
    let a: number;
    if (t < WIND) {
      const k = Phaser.Math.Easing.Cubic.Out(t / WIND);
      a = -2.35 * k;
      this.rig.rotation = 0.12 * k;
      this.armBack.rotation = 0.5 * k;
      this.legs[0].rotation = -0.1 * k;
    } else if (t < HIT) {
      const k = Phaser.Math.Easing.Cubic.In((t - WIND) / (HIT - WIND));
      a = -2.35 + 4.45 * k;
      this.rig.rotation = 0.12 - 0.28 * k;
      this.armBack.rotation = 0.5 - 1.6 * k;
      this.legs[0].rotation = -0.1 - 0.15 * k;
    } else {
      const k = (t - HIT) / (1 - HIT);
      a = k < 0.3 ? 2.1 + 0.4 * (k / 0.3) : 2.5 * (1 - Phaser.Math.Easing.Quadratic.InOut((k - 0.3) / 0.7));
      this.rig.rotation = -0.16 * (1 - k);
      this.armBack.rotation = -1.1 * (1 - k);
      this.legs[0].rotation = -0.25 * (1 - k);
    }
    this.armFront.rotation = a;
    if (t >= WIND && !this.swooshed) {
      this.swooshed = true;
      sfx.swing(this.x - 100);
    }
    if (t >= WIND && t < HIT + 0.04) this.drawSmear(this.smearFrom, a);
    else this.stream.clear().setVisible(false);
    this.smearFrom = a;
    if (t > WIND - 0.08 && t < WIND) this.yellMs = Math.max(this.yellMs, 80);

    if (!this.released && a >= 0.9) {
      this.released = true;
      const reach = this.stats.batReach * this.stats.scale;
      let hit = 0;
      for (const dog of ctx.dogs) {
        if (!dog.alive || dog.x < this.x - reach || dog.x > this.x + 60) continue;
        hit++;
        dog.takeDamage(this.stats.batSwingDamage, ctx, 620 + Math.random() * 200, 1 + Math.random() * 0.3);
        ctx.fx.biteImpact(dog.x + 10, dog.y - 40, true, false);
      }
      if (hit) {
        sfx.batHit(this.x - reach * 0.6, 3);
        ctx.fx.floatText(this.x - reach * 0.6, this.y - 220, 'BONK!', '#ffffff', 40, true);
        this.scene.cameras.main.shake(200, 0.011);
        ctx.fx.hitStop(70);
      } else {
        this.scene.cameras.main.shake(80, 0.003);
      }
    }
  }

  /** Both hands on the bat, high over his head, and down into the lawn. */
  private updateBatSlam(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 1250);
    const UP = 0.46, DOWN = 0.56;
    if (t < UP) {
      const k = Phaser.Math.Easing.Cubic.Out(t / UP);
      this.armFront.rotation = -2.95 * k;
      this.armBack.rotation = 2.95 * k;
      this.rig.rotation = 0.08 * k;
      this.rig.y = -10 * k;
      this.yellMs = Math.max(this.yellMs, t > UP - 0.1 ? 80 : 0);
    } else if (t < DOWN) {
      const k = Phaser.Math.Easing.Cubic.In((t - UP) / (DOWN - UP));
      const a = -2.95 + 3.75 * k;
      if (!this.swooshed) {
        this.swooshed = true;
        sfx.swing(this.x - 100);
      }
      this.drawSmear(this.armFront.rotation, a);
      this.armFront.rotation = a;
      this.armBack.rotation = 2.95 - 2.2 * k;
      this.rig.rotation = 0.08 - 0.3 * k;
      this.rig.y = -10 + 22 * k;
    } else {
      this.stream.clear().setVisible(false);
      const k = Math.max(0, (t - 0.8) / 0.2);
      this.armFront.rotation = 0.8 * (1 - k);
      this.armBack.rotation = 0.75 * (1 - k);
      this.rig.rotation = -0.22 * (1 - k);
      this.rig.y = 12 * (1 - k);
    }

    if (!this.released && t >= DOWN) {
      this.released = true;
      const tip = this.handWorld(RIG.hand + 150);
      const ix = tip.x;
      const iy = this.y;
      sfx.groundSlam(ix);
      ctx.fx.shockwave(ix, iy, 0xffd23f);
      ctx.fx.ring(ix, iy, 0xffffff, 0.2, 3.4, 420, 0.3);
      ctx.fx.dust(ix, iy, 24);
      ctx.fx.floatText(ix, iy - 140, 'KRAK!', '#ffe066', 46, true);
      this.scene.cameras.main.shake(340, 0.018);
      ctx.fx.hitStop(90);
      for (const dog of ctx.dogs) {
        if (!dog.alive) continue;
        if (Math.abs(dog.x - ix) > BAT_SLAM_RADIUS || Math.abs(dog.y - iy) > 110) continue;
        dog.takeDamage(this.stats.batSlamDamage, ctx, 340 + Math.random() * 160, 1.8 + Math.random() * 0.4);
      }
    }
  }

  /** Spinning on the spot with the bat held out: everything in reach gets swatted, again and again. */
  private updateWhirlwind(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 1900);
    const spin = Phaser.Math.Easing.Sine.InOut(Math.min(1, t)) * Math.PI * 2 * 4;
    this.turn = Math.cos(spin);
    const k = Math.min(1, t / 0.12, (1 - t) / 0.12);
    this.armFront.rotation = 1.6 * k;
    this.armBack.rotation = -1.4 * k;
    this.rig.y = -Math.abs(Math.sin(spin * 2)) * 10 * k;
    this.legs[0].rotation = Math.sin(spin * 2) * 0.25 * k;
    this.legs[1].rotation = -Math.sin(spin * 2) * 0.25 * k;
    this.yellMs = Math.max(this.yellMs, 60);
    if (Math.random() < dtMs / 50) ctx.fx.dust(this.x + Phaser.Math.Between(-120, 120), this.y, 1);
    if (t < 0.95) sfx.whirlwind(this.x);

    this.whirlTick -= dtMs;
    if (t > 0.1 && t < 0.92 && this.whirlTick <= 0) {
      this.whirlTick = 220;
      const reach = this.stats.batReach * this.stats.scale;
      ctx.fx.ring(this.x, this.y - 10, 0xfff0c0, 0.4, (reach / 64) * 1.2, 260, 0.3);
      for (const dog of ctx.dogs) {
        if (!dog.alive || Math.abs(dog.x - this.x) > reach || Math.abs(dog.y - this.y) > 120) continue;
        dog.takeDamage(this.stats.batWhirlDamage, ctx, 480 + Math.random() * 160, 0.9);
        sfx.whirlHit(dog.x);
        ctx.fx.biteImpact(dog.x + 10, dog.y - 40, false, false);
      }
    }
  }

  /** A motion smear behind the bat during the fast part of a swing. */
  private drawSmear(fromA: number, toA: number): void {
    const g = this.stream;
    g.clear().setVisible(true);
    const sx = this.x + RIG.shoulderFront.x * this.scaleX;
    const sy = this.y + (this.rig.y + RIG.shoulderFront.y) * this.scaleY;
    const inner = (RIG.hand + 20) * this.stats.scale;
    const outer = (RIG.hand + 165) * this.stats.scale;
    const steps = 8;
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = fromA + ((toA - fromA) * i) / steps;
      pts.push(new Phaser.Math.Vector2(sx - Math.sin(a) * outer * this.turn, sy + Math.cos(a) * outer));
    }
    for (let i = steps; i >= 0; i--) {
      const a = fromA + ((toA - fromA) * i) / steps;
      pts.push(new Phaser.Math.Vector2(sx - Math.sin(a) * inner * this.turn, sy + Math.cos(a) * inner));
    }
    g.fillStyle(0xffffff, 0.35);
    g.fillPoints(pts, true);
  }

  private finishBatMove(): void {
    this.mode = 'idle';
    this.turn = 1;
    this.stream.clear().setVisible(false);
    this.rig.setRotation(0).setY(0);
    this.armFront.rotation = this.armBack.rotation = 0;
    this.legs[0].rotation = this.legs[1].rotation = 0;
    this.batAttacksLeft--;
    this.batAttackTimer = this.stats.batAttackIntervalMs;
    if (this.batAttacksLeft <= 0) this.startShedTrip(true);
  }

  /** A dog snatches the bat and runs home with it. That makes him furious. */
  private loseBat(thief: Dog, ctx: BattleContext): void {
    const hand = this.handWorld(RIG.hand + 60);
    this.hasBat = false;
    this.hideBat();
    this.batTimer = this.stats.batIntervalMs;
    const bat = this.scene.add.image(hand.x, hand.y, this.weapon.key).setScale(artScale(0.9));
    const door = ctx.kennelDoorNear(thief.y);
    thief.runHome(door.x, door.y, bat);
    bat.setRotation(-1.45);
    sfx.disarm(thief.x);
    sfx.shout(this.x);
    ctx.fx.floatText(thief.x, thief.y - 90, 'GEJAT!', '#ffe066', 32, true);
    this.say(`MIJN ${this.weapon.name}!!`, 'shout', true);
    ctx.fx.sparkle(thief.x, thief.y - 40, 0xffe066, 10);
    this.yellMs = 900;
    this.rage = Math.min(1, this.rage + this.stats.batStealRage);
    this.stampQueued = true;
    this.flashMs = 120;
  }

  // ---------- getting health back ----------

  heal(amount: number, ctx: BattleContext, showFx = true): void {
    if (!this.alive) return;
    const healed = Math.min(amount, this.stats.maxHp - this.hp);
    this.hp += healed;
    ctx.state.events.emit('neighbor:damaged', { hp: this.hp, maxHp: this.stats.maxHp, amount: 0, crit: false });
    if (showFx) sfx.heal(this.x);
    if (showFx) ctx.fx.healBurst(this.x - 30 * this.scaleX, this.y - 330 * this.scaleY, Math.max(1, Math.round(amount)));
  }
  /** Start healing `amount` over the next few seconds (stacks with what is still running). */
  private healOverTime(amount: number, ctx: BattleContext): void {
    sfx.gulp(this.x);
    sfx.heal(this.x);
    ctx.fx.healBurst(this.x - 30 * this.scaleX, this.y - 330 * this.scaleY, Math.max(1, Math.round(amount)));
    this.hotPool += amount;
    this.hotRate = this.hotPool / HEAL_OVER_TIME_MS;
  }

  private updateHealOverTime(dtMs: number, ctx: BattleContext): void {
    if (this.hotPool <= 0) return;
    const portion = Math.min(this.hotPool, this.hotRate * dtMs);
    this.hotPool -= portion;
    this.heal(portion, ctx, false);
    // A soft green shimmer while it works.
    this.hotFxMs -= dtMs;
    if (this.hotFxMs <= 0) {
      this.hotFxMs = 140;
      ctx.fx.sparkle(this.x + (Math.random() * 160 - 100) * this.scaleX, this.y - Math.random() * 300 * this.scaleY, 0x5cff8a, 2);
    }
  }


  /** His wife throws the first-aid kit straight to him. */
  private catchKitThrow(x: number, y: number): void {
    if (!this.alive || this.kit) return;
    const img = this.scene.add.image(x, y, YARD.kit).setScale(artScale(0.9)).setDepth(1800);
    this.kit = { img, from: new Phaser.Math.Vector2(x, y), t: 0 };
    sfx.whoosh(x, 0.45, 0.35, 400, 1200);
  }

  /** The kit flies into his hand; he catches it and is healed on the spot. */
  private updateKit(dtMs: number, ctx: BattleContext): void {
    const kit = this.kit;
    if (!kit) return;
    kit.t = Math.min(1, kit.t + dtMs / KIT_FLIGHT_MS);
    const k = kit.t;
    // Home in on his hand wherever it is right now.
    const hand = this.handWorld(RIG.hand + 10);
    kit.img.setPosition(Phaser.Math.Linear(kit.from.x, hand.x, k), Phaser.Math.Linear(kit.from.y, hand.y, k) - Math.sin(k * Math.PI) * 90);
    kit.img.rotation = k * Math.PI * 3;
    if (k < 1) return;
    this.kit = null;
    sfx.catch(hand.x);
    ctx.fx.sparkle(hand.x, hand.y, 0xffffff, 8);
    kit.img.destroy();
    this.heal(this.stats.maxHp * this.stats.wifeHealFrac, ctx);
    this.addPlaster();
    this.say(pick(KIT_WORDS), 'happy', true);
  }

  private addPlaster(): void {
    if (this.plasters >= PLASTER_SPOTS.length) return;
    const [ox, oy, r] = PLASTER_SPOTS[this.plasters++];
    this.addDecal(YARD.plaster, this.head, ox, oy, r, 1.1);
  }

  /** Barbecue: grab a sausage off the grill and eat it. */
  private updateGrill(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / GRILL_MS);
    if (t < 0.92) sfx.grill(ctx.yard.bbqGrill.x);
    const TURN = 0.18, LIFT = 0.32, EAT_END = 0.92;
    /** Arm angle that brings the (shortened) arm's fist up to his mouth. */
    const EAT_ARM = 2.6;
    if (!this.grillFlared && t >= 0.08) {
      this.grillFlared = true;
      ctx.yard.flareGrill();
      sfx.flare(ctx.yard.bbqGrill.x);
      ctx.fx.floatText(ctx.yard.bbqGrill.x, ctx.yard.bbqGrill.y - 60, 'SSSSSS...', '#ffb02e', 22);
    }
    if (t < TURN) {
      // Reach back to the grill behind him.
      const k = Phaser.Math.Easing.Quadratic.Out(t / TURN);
      this.armBack.rotation = -1.4 * k;
      this.rig.rotation = 0.06 * k;
    } else if (t < LIFT) {
      const k = (t - TURN) / (LIFT - TURN);
      this.armBack.rotation = -1.4 * (1 - k);
      this.armFront.rotation = EAT_ARM * Phaser.Math.Easing.Quadratic.Out(k);
      // Foreshortening the arm reads as bending the elbow to bring the sausage to his mouth.
      this.armFront.scaleY = artScale(1 - 0.5 * k);
      this.rig.rotation = 0.06 * (1 - k);
    } else if (t < EAT_END) {
      // Chomp chomp.
      this.armFront.rotation = EAT_ARM + Math.sin(this.time * 18) * 0.06;
      this.armFront.scaleY = artScale(0.5);
      this.yellMs = Math.sin(this.time * 18) > 0 ? 40 : 0;
      sfx.munch(this.x);
      const share = dtMs / GRILL_MS / (EAT_END - LIFT);
      const portion = this.stats.maxHp * this.stats.bbqHealFrac * share;
      this.grillHealed += portion;
      this.held.scaleX = artScale(2.2 * Math.max(0.25, 1 - (t - LIFT) / (EAT_END - LIFT)));
      if (Math.random() < dtMs / 120) ctx.fx.dust(this.x + RIG.mouth.x * this.scaleX, this.y + RIG.mouth.y * this.scaleY + 10, 1);
    } else {
      const k = Math.max(0, 1 - (t - EAT_END) / (1 - EAT_END));
      this.armFront.rotation = EAT_ARM * k;
      this.armFront.scaleY = artScale(1 - 0.5 * k);
      this.held.setVisible(false);
    }

    if (!this.released && t >= TURN) {
      this.released = true;
      this.held.setTexture(YARD.sausage).setScale(artScale(2.2)).setVisible(true);
    }
    if (t >= EAT_END && this.grillHealed > 0) {
      this.healOverTime(this.grillHealed, ctx);
      this.say(pick(BBQ_WORDS), 'happy', true);
      this.grillHealed = 0;
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.held.setTexture(projectileKey(this.stats.projectile)).setScale(artScale(1.1)).setVisible(false);
      this.rig.setRotation(0);
      this.armFront.rotation = this.armBack.rotation = 0;
      this.armFront.scaleY = artScale();
    }
  }

  // ---------- pizza ----------

  private updatePizza(dtMs: number, ctx: BattleContext): void {
    this.pizzaEatTimer -= dtMs;
    const pizza = this.pizza;
    if (!pizza) return;
    const thief = pizza.update(dtMs, ctx, this.stats.pizzaMunchMs);
    if (thief) {
      this.yellMs = 800;
      this.say('MIJN PIZZA!!', 'shout', true);
      sfx.shout(this.x);
      // Mid-bite he drops what he is doing and stamps straight away; mid-stamp, that stamp is the answer.
      if (this.mode === 'pizza') {
        this.showPizzaHeal(ctx);
        this.endPizzaSlice();
        this.startStamp();
      } else if (this.mode !== 'slamming') {
        this.stampQueued = true;
      }
    }
    if (pizza.done) {
      pizza.destroy();
      this.pizza = null;
    }
  }

  private startPizzaSlice(): void {
    this.mode = 'pizza';
    this.actionT = 0;
    this.pizzaHealed = 0;
    this.pizzaGrabbed = false;
  }

  /** Reach back to the box by the barbecue, grab a slice, and wolf it down. */
  private updatePizzaSlice(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / PIZZA_EAT_MS);
    const TURN = 0.22, LIFT = 0.4, EAT_END = 0.9;
    /** Arm angle that brings the (shortened) arm's fist up to his mouth, as at the barbecue. */
    const EAT_ARM = 2.6;
    if (!this.pizzaGrabbed && t >= TURN) {
      this.pizzaGrabbed = true;
      const slice = this.pizza?.takeSlice();
      if (slice) {
        slice.destroy();
        this.held.setTexture(YARD.slice).setScale(artScale(2.4)).setRotation(Math.PI).setVisible(true);
      } else {
        // The dogs got the last one first: never mind.
        this.actionT = Math.max(this.actionT, 1 - TURN);
      }
    }
    const got = this.held.visible && this.held.texture.key === YARD.slice;
    if (t < TURN || !got) {
      // Reach back to the box behind him.
      const k = t < TURN ? Phaser.Math.Easing.Quadratic.Out(t / TURN) : Math.max(0, (1 - t) / TURN);
      this.armBack.rotation = -1.4 * k;
      this.rig.rotation = 0.06 * k;
    } else if (t < LIFT) {
      const k = (t - TURN) / (LIFT - TURN);
      this.armBack.rotation = -1.4 * (1 - k);
      this.rig.rotation = 0.06 * (1 - k);
      this.armFront.rotation = EAT_ARM * Phaser.Math.Easing.Quadratic.Out(k);
      this.armFront.scaleY = artScale(1 - 0.5 * k);
    } else if (t < EAT_END) {
      this.armBack.rotation = 0;
      this.rig.rotation = 0;
      this.armFront.rotation = EAT_ARM + Math.sin(this.time * 18) * 0.06;
      this.armFront.scaleY = artScale(0.5);
      this.yellMs = Math.sin(this.time * 18) > 0 ? 40 : 0;
      sfx.munch(this.x);
      const share = dtMs / PIZZA_EAT_MS / (EAT_END - LIFT);
      const portion = this.stats.maxHp * this.stats.pizzaSliceHealFrac * share;
      this.pizzaHealed += portion;
      this.held.scaleX = artScale(2.4 * Math.max(0.25, 1 - (t - LIFT) / (EAT_END - LIFT)));
      if (Math.random() < dtMs / 120) ctx.fx.dust(this.x + RIG.mouth.x * this.scaleX, this.y + RIG.mouth.y * this.scaleY + 10, 1);
    } else {
      const k = Math.max(0, 1 - (t - EAT_END) / (1 - EAT_END));
      this.armFront.rotation = EAT_ARM * k;
      this.armFront.scaleY = artScale(1 - 0.5 * k);
      this.held.setVisible(false);
    }
    if (t >= EAT_END) this.showPizzaHeal(ctx);
    if (this.actionT >= 1) this.endPizzaSlice();
  }

  /** What he ate of this slice heals him over the next few seconds. */
  private showPizzaHeal(ctx: BattleContext): void {
    if (this.pizzaHealed <= 0) return;
    this.healOverTime(this.pizzaHealed, ctx);
    this.say(pick(PIZZA_WORDS), 'happy', true);
    this.pizzaHealed = 0;
  }

  private endPizzaSlice(): void {
    this.mode = 'idle';
    this.pizzaEatTimer = this.stats.pizzaEatIntervalMs;
    this.held.setTexture(projectileKey(this.stats.projectile)).setScale(artScale(1.1)).setRotation(0).setVisible(false);
    this.rig.setRotation(0);
    this.armFront.rotation = this.armBack.rotation = 0;
    this.armFront.scaleY = artScale();
  }

  /** The stamp: jump and slam the ground. Also what he does right after a dog steals from him. */
  private startStamp(): void {
    this.stampQueued = false;
    this.mode = 'slamming';
    this.actionT = 0;
    this.released = false;
    this.swooshed = false;
    this.slamTimer = this.stats.slamIntervalMs;
  }

  private clearYardProps(): void {
    this.pizza?.destroy();
    this.pizza = null;
    this.kit?.img.destroy();
    this.kit = null;
  }

  override destroy(fromScene?: boolean): void {
    this.clearYardProps();
    this.stream?.destroy();
    this.bubble?.destroy();
    super.destroy(fromScene);
  }

  private reportRage(ctx: BattleContext): void {
    const value = Math.round(this.rage * 200) / 200;
    const raging = this.mode === 'raging';
    // Always report the start and end of a fit, even when the rounded meter value stays the same.
    if (value === this.reportedRage && raging === this.reportedRaging) return;
    this.reportedRage = value;
    this.reportedRaging = raging;
    ctx.state.events.emit('neighbor:rage', { value: this.rage, raging });
  }

  /** Wind up over the shoulder, whip forward, release, recover. */
  private updateThrow(dtMs: number, ctx: BattleContext): void {
    if (this.stats.projectile === 'brick') {
      this.updateHardThrow(dtMs, ctx);
      return;
    }
    const t = (this.actionT += dtMs / 720);
    const WIND = 0.45, SWING = 0.62;
    let angle: number;
    if (t < WIND) angle = Phaser.Math.Easing.Cubic.Out(t / WIND) * -2.7;
    else if (t < SWING) angle = -2.7 + Phaser.Math.Easing.Quadratic.In((t - WIND) / (SWING - WIND)) * 3.9;
    else angle = 1.2 * (1 - Phaser.Math.Easing.Cubic.Out((t - SWING) / (1 - SWING)));
    this.armFront.rotation = angle;
    this.rig.rotation = Math.sin(Math.min(1, t) * Math.PI) * -0.06;

    if (!this.released && t >= SWING - 0.04) {
      this.released = true;
      this.held.setVisible(false);
      this.yellMs = 250;
      const hand = this.handWorld();
      const targets = pickTargets(ctx.dogs, this.stats.throwsPerVolley);
      for (const target of targets) ctx.throwAt(hand.x, hand.y, target);
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.armFront.rotation = 0;
    }
  }

  /**
   * Bricks get a fastball: he leans back with the brick high behind his head, eyes on one dog,
   * then steps in and whips it flat and hard straight at it.
   */
  private updateHardThrow(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 640);
    const WIND = 0.42, SWING = 0.56;
    let angle: number;
    let lean: number;
    if (t < WIND) {
      const k = Phaser.Math.Easing.Cubic.Out(t / WIND);
      angle = k * -3.05;
      lean = k * 0.1;
    } else if (t < SWING) {
      const k = Phaser.Math.Easing.Cubic.In((t - WIND) / (SWING - WIND));
      angle = -3.05 + k * 4.55;
      lean = 0.1 - k * 0.26;
    } else {
      const k = Phaser.Math.Easing.Cubic.Out((t - SWING) / (1 - SWING));
      angle = 1.5 * (1 - k);
      lean = -0.16 * (1 - k);
    }
    this.armFront.rotation = angle;
    this.armBack.rotation = -angle * 0.25;
    this.rig.rotation = lean;
    // Step into the throw with the front leg.
    this.legs[0].rotation = t > WIND ? -0.22 * Math.sin(Math.min(1, (t - WIND) / (1 - WIND)) * Math.PI) : 0;
    if (t > WIND - 0.1 && t < WIND) this.yellMs = Math.max(this.yellMs, 80);

    if (!this.released && t >= SWING - 0.02) {
      this.released = true;
      this.held.setVisible(false);
      this.yellMs = 300;
      const hand = this.handWorld();
      ctx.fx.ring(hand.x, hand.y, 0xffffff, 0.15, 0.9, 180);
      this.scene.cameras.main.shake(90, 0.004);
      const targets = pickTargets(ctx.dogs, this.stats.throwsPerVolley);
      for (const target of targets) ctx.throwAt(hand.x, hand.y, target);
      if (Math.random() < this.stats.quickThrowChance) this.throwTimer = this.stats.throwIntervalMs * 0.5;
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.armFront.rotation = this.armBack.rotation = 0;
      this.rig.setRotation(0);
      this.legs[0].rotation = 0;
    }
  }

  /** Crouch, jump, and slam the ground to send biting dogs flying. */
  private updateSlam(dtMs: number, ctx: BattleContext): void {
    const t = (this.actionT += dtMs / 900);
    const E = Phaser.Math.Easing;
    const CROUCH = 0.28, TOP = 0.5, LAND = 0.65;
    const HEIGHT = 78;
    let y = 0;
    let sq = 0; // + squashed, - stretched
    let armUp: number; // 0 = hanging, 1 = both fists high over his head
    let lean = 0;
    if (t < CROUCH) {
      // Anticipation: sink down, fists come up, lean back a little.
      const k = E.Quadratic.Out(t / CROUCH);
      sq = 0.15 * k;
      armUp = E.Sine.InOut(Math.min(1, t / CROUCH));
      lean = 0.06 * k;
    } else if (t < TOP) {
      // Spring up, stretched tall at take-off, round at the top.
      const k = (t - CROUCH) / (TOP - CROUCH);
      y = -HEIGHT * E.Quadratic.Out(k);
      sq = -0.1 * (1 - k);
      armUp = 1;
      lean = 0.06 * (1 - k);
    } else if (t < LAND) {
      // Drop like a stone, fists hammering down with him.
      const k = (t - TOP) / (LAND - TOP);
      y = -HEIGHT * (1 - E.Quadratic.In(k));
      sq = -0.07 * k;
      armUp = 1 - 1.25 * E.Quadratic.In(k);
      lean = -0.08 * k;
    } else {
      // Impact: a heavy squash that wobbles out, arms recovering.
      const k = (t - LAND) / (1 - LAND);
      sq = 0.2 * Math.exp(-k * 5) * Math.cos(k * 13);
      armUp = -0.25 * (1 - E.Cubic.Out(k));
      lean = -0.08 * (1 - E.Cubic.Out(k));
    }
    this.rig.y = y;
    this.rig.rotation = lean;
    this.rig.scaleY = 1 - sq;
    this.rig.scaleX = 1 + sq * 0.6;
    // Both fists up in front of him, then hammered down onto the lawn.
    this.armFront.rotation = 2.3 * armUp;
    this.armBack.rotation = 2.5 * armUp;
    this.legs[0].rotation = t > CROUCH && t < LAND ? -0.18 * Math.sin(((t - CROUCH) / (LAND - CROUCH)) * Math.PI) : 0;
    this.legs[1].rotation = -this.legs[0].rotation * 0.8;
    this.yellMs = Math.max(this.yellMs, t > CROUCH * 0.6 ? 100 : 0);
    if (t > CROUCH && !this.swooshed) {
      this.swooshed = true;
      sfx.grunt(this.x);
    }

    if (!this.released && t >= 0.65) {
      this.released = true;
      sfx.stomp(this.x - 80);
      ctx.fx.shockwave(this.x - 80, this.y, this.look.outfit >= 5 ? 0xff6a00 : 0xffd23f);
      this.scene.cameras.main.shake(260, 0.01);
      ctx.fx.hitStop(50);
      for (const dog of ctx.dogs) {
        // A dog running off with his stuff is already out of reach.
        if (dog.alive && !dog.isLured && dog.x > MELEE_LINE_X - 180) dog.takeDamage(this.stats.slamDamage, ctx, 240 + Math.random() * 160);
      }
    }
    if (t >= 1) {
      this.mode = 'idle';
      this.rig.setScale(1).setY(0);
      this.armFront.rotation = this.armBack.rotation = 0;
    }
  }

  /** A point `reach` along the front arm from the shoulder, following the bend at the elbow, in rig space. */
  private handLocal(reach: number = RIG.hand): Phaser.Math.Vector2 {
    const len = this.armFront.scaleY / artScale();
    const a = this.armFront.rotation;
    const f = this.forearms[0].rotation;
    const e = NEIGHBOR_JOINTS.elbow * len;
    const rest = (reach - NEIGHBOR_JOINTS.elbow) * len;
    return new Phaser.Math.Vector2(
      RIG.shoulderFront.x - Math.sin(a) * e - Math.sin(f) * rest,
      RIG.shoulderFront.y + Math.cos(a) * e + Math.cos(f) * rest,
    );
  }

  private handWorld(reach: number = RIG.hand): Phaser.Math.Vector2 {
    const p = this.handLocal(reach);
    return new Phaser.Math.Vector2(this.x + (this.rig.x + p.x) * this.scaleX, this.y + (this.rig.y + p.y) * this.scaleY);
  }

  /**
   * Elbows and knees: each forearm and shin chases its limb on a spring, so it drags behind a fast
   * swing and whips through at the end of it, and it never bends the wrong way.
   */
  private updateJoints(dt: number): void {
    const m = this.mode;
    const aiming = m === 'hosing';
    const restElbow = m === 'idle' || m === 'rising' ? 0.38 : aiming ? 0 : m === 'grilling' || m === 'pizza' ? 0.05 : m === 'batting' || this.hasBat ? 0.12 : m === 'dying' ? 0.5 : 0.25;
    // Crouching (squashed) bends the knees; in the air they tuck.
    const squat = Math.max(0, 1 - this.rig.scaleY) * 4.5;
    const tuck = Phaser.Math.Clamp(-this.rig.y / 70, 0, 1) * 0.55;
    const restKnee = -(0.06 + squat + tuck);
    const limbs = [
      { parent: this.armFront, child: this.forearms[0], rest: restElbow, min: -0.05, max: 2.3, k: aiming ? 900 : 360, c: aiming ? 55 : 21 },
      { parent: this.armBack, child: this.forearms[1], rest: restElbow, min: -0.05, max: 2.3, k: 360, c: 21 },
      { parent: this.legs[0], child: this.shins[0], rest: restKnee, min: -1.7, max: 0.04, k: 320, c: 22 },
      { parent: this.legs[1], child: this.shins[1], rest: restKnee, min: -1.7, max: 0.04, k: 320, c: 22 },
    ];
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    limbs.forEach((l, i) => {
      const j = this.joints[i];
      const target = l.parent.rotation + l.rest;
      // Keep the follower within one turn of its limb, so fast spins (the rage windmill) don't unwind.
      j.angle = target + wrapAngle(j.angle - target);
      for (let s = 0; s < steps; s++) {
        j.vel += (l.k * wrapAngle(target - j.angle) - l.c * j.vel) * h;
        j.angle += j.vel * h;
      }
      const bend = wrapAngle(j.angle - l.parent.rotation);
      const clamped = Phaser.Math.Clamp(bend, l.min, l.max);
      if (clamped !== bend) {
        j.angle = l.parent.rotation + clamped;
        j.vel *= 0.3;
      }
      l.child.rotation = j.angle;
    });

    // Hang the forearms from the elbows (the eating pose shortens the front arm).
    const lenF = this.armFront.scaleY / artScale();
    const place = (arm: Phaser.GameObjects.Image, fore: Phaser.GameObjects.Image, len: number) => {
      fore.setPosition(arm.x - Math.sin(arm.rotation) * NEIGHBOR_JOINTS.elbow * len, arm.y + Math.cos(arm.rotation) * NEIGHBOR_JOINTS.elbow * len);
      fore.scaleY = artScale(len);
    };
    place(this.armFront, this.forearms[0], lenF);
    place(this.armBack, this.forearms[1], 1);

    // Knees: keep the standing foot on the ground by sliding both hips up under the torso.
    const SHIN = 72;
    const reach = (i: number) => NEIGHBOR_JOINTS.knee * Math.cos(this.legs[i].rotation) + SHIN * Math.cos(this.shins[i].rotation);
    const full = NEIGHBOR_JOINTS.knee + SHIN;
    const grounded = this.rig.y > -6 && this.alive;
    const drop = grounded ? Phaser.Math.Clamp(full - Math.max(reach(0), reach(1)), 0, 40) : 0;
    this.legs.forEach((leg, i) => {
      leg.y = RIG.hipY - drop;
      const shin = this.shins[i];
      shin.setPosition(leg.x - Math.sin(leg.rotation) * NEIGHBOR_JOINTS.knee, leg.y + Math.cos(leg.rotation) * NEIGHBOR_JOINTS.knee);
    });
  }

  private animate(dt: number, ctx: BattleContext, posed: boolean): void {
    this.updateTired(dt, ctx);
    // Turn around through a quick squeeze; the whirlwind sets its own spin.
    const whirling = this.mode === 'batting' && this.batMove === 'whirl';
    this.turnShown = whirling ? this.turn : moveToward(this.turnShown, this.turn, 8, dt);
    if (this.alive) this.scaleX = this.stats.scale * (whirling ? this.turnShown : Math.sign(this.turnShown || 1) * Math.max(0.12, Math.abs(this.turnShown)));
    const t = this.time;
    const rage = this.look.rage;
    const raging = this.mode === 'raging';
    const busy = this.mode !== 'idle' && this.mode !== 'rising' && this.alive;

    if (this.mode === 'idle' || this.mode === 'rising') {
      // Breathing, an angry bob, arms swinging, and rage-shakes that grow with his level.
      // Out of breath he heaves: faster and deeper, shoulders going up and down.
      const breath = this.tiredW > 0.05 ? Math.sin(this.breathPhase) : Math.sin(t * 2.4);
      this.torso.scaleY = artScale(1 + breath * Phaser.Math.Linear(0.018, 0.05, this.tiredW));
      this.armFront.rotation = Math.sin(t * 1.7) * 0.08 + (ctx.intermission ? -2.4 : 0);
      this.armBack.rotation = -Math.sin(t * 1.7) * 0.08;
      if (this.mode === 'idle') this.rig.rotation = Math.sin(t * 1.2) * 0.02;
    }
    if (this.alive) {
      // Trembling with anger: a fast, smooth tremor rather than random jumps every frame.
      const shake = (1 + rage * 5) * (busy ? 1.5 : 1) * (raging ? 3 : 1) + this.rage * 3;
      const speed = 16 + rage * 12 + (raging ? 18 : 0);
      this.rig.x = wobble(t * speed, 1.3) * shake * 0.7;
      this.head.rotation = Math.sin(t * 3.1) * 0.05 + wobble(t * speed * 1.2, 4.1) * rage * 0.05;
    }
    // Legs plant firmly; a little stance shift while busy.
    const steppingIn = (this.mode === 'throwing' && this.stats.projectile === 'brick') || this.mode === 'shedTrip' || this.mode === 'batting' || this.mode === 'kicking';
    if (!raging && !steppingIn) {
      this.legs[0].rotation = busy ? -0.08 : 0;
      this.legs[1].rotation = busy ? 0.06 : 0;
    }

    // Squash when bitten.
    if (this.squash > 0 && this.mode !== 'slamming') {
      this.squash = Math.max(0, this.squash - dt * 4);
      this.rig.scaleX = 1 + this.squash * 0.05;
      this.rig.scaleY = 1 - this.squash * 0.04;
    }

    // Blend out of the previous action, with breathing and flinches layered on top.
    const walking = this.mode === 'shedTrip' && this.tripPhase !== 'inside';
    this.walkW += ((walking ? 1 : 0) - this.walkW) * Math.min(1, dt * 8);
    if (posed) {
      const fl = this.flinch.step(dt);
      const calm = (this.mode === 'idle' ? 1 : 0.4) * (1 + this.tiredW * 1.6);
      const breath = this.tiredW > 0.05 ? Math.sin(this.breathPhase) : Math.sin(t * 2.4);
      // Tired, he hunches forward over his belly.
      const hunch = -this.tiredW * 0.05;
      // While walking the head lags a beat behind the body's bob.
      const w = this.time * 11;
      const headLag = this.walkW * (Math.abs(Math.cos(w - 0.7)) - Math.abs(Math.cos(w))) * 5;
      // Same order as the blender's channels:
      // rig y, rig rotation, rig scaleX, rig scaleY, front arm, back arm, front arm scaleY,
      // front leg, back leg, torso scaleY, head scaleX, head scaleY, head rotation, head y.
      this.blender.end(dt * 1000, [
        this.tiredW * 6,
        fl * 0.018 + hunch,
        0,
        0,
        fl * -0.05 + breath * 0.025 * calm,
        fl * 0.04 - breath * 0.02 * calm,
        0,
        0,
        0,
        0,
        0,
        0,
        fl * 0.09 + Math.sin(t * 1.3) * 0.03 * calm,
        -breath * 3.5 * calm + headLag,
      ]);
    } else {
      this.flinch.reset();
    }

    this.updateJoints(dt);

    // Hand follows the arm so the held junk sits in his fist.
    if (this.held.visible) {
      const reach = this.mode === 'hosing' ? RIG.hand + 22 : this.hasBat ? RIG.hand - 6 : RIG.hand + 6;
      const p = this.handLocal(reach);
      this.held.setPosition(p.x, p.y);
      this.held.rotation = this.forearms[0].rotation;
      if (this.mode === 'grilling') {
        // Held level, poking from his fist into his mouth.
        this.held.x += 26;
        this.held.rotation = 0.1;
      }
    }

    if (this.yellMs > 0) this.yellMs -= dt * 1000;
    const screaming = raging || (this.mode === 'roaring' && this.actionT >= ROAR_RELEASE);
    const level = this.stats.level;
    const pantOpen = Math.sin(this.breathPhase + 0.6) > -0.2;
    const face = screaming
      ? neighborKey(level, 'headScream')
      : this.yellMs > 0
        ? headKey(level, 'yell', this.mood)
        : this.tired && this.mode !== 'dying'
          ? neighborKey(level, pantOpen ? 'headPant' : 'headPantIn')
          : headKey(level, 'calm', this.mood);
    if (this.head.texture.key !== face) this.head.setTexture(face);

    if (this.mode !== 'dying') {
      if (this.flashMs > 0) {
        this.flashMs -= dt * 1000;
        for (const p of this.parts) p.setTintMode(Phaser.TintModes.FILL).setTint(0xffffff);
      } else {
        for (const p of this.parts) p.setTintMode(Phaser.TintModes.MULTIPLY).setTint(raging ? 0xff9a8a : 0xffffff);
        for (const p of [this.armBack, this.forearms[1]]) p.setTint(raging ? 0xb07070 : 0xb0a0a0);
        for (const p of [this.legs[1], this.shins[1]]) p.setTint(raging ? 0xc08888 : 0xc8bcbc);
      }
    }

    // The aura swells as the meter fills, and blazes while he is raging.
    this.rageGlow.alpha = raging ? 0.75 + Math.sin(t * 20) * 0.2 : 0.1 + rage * 0.28 + Math.sin(t * 5) * 0.05 * rage + this.rage * 0.25;
    this.rageGlow.setTint(raging ? 0xff1a00 : this.look.outfit >= 5 ? 0xff4a00 : 0xff2050);

    // Steam from his ears; at the top tier he is properly boiling over.
    if (this.alive && rage > 0.2) {
      this.steamTimer -= dt * 1000;
      if (this.steamTimer <= 0) {
        this.steamTimer = this.look.outfit >= 5 ? 60 : 220 - rage * 140;
        const hx = this.x + (RIG.neck.x + 30) * this.scaleX;
        const hy = this.y + (RIG.neck.y - 90) * this.scaleY;
        ctx.fx.dust(hx + 10, hy + 40, 1);
      }
    }
  }
}

/** What he can grab from the shed: all swung like the baseball bat, and all can be stolen. */
interface ShedWeapon {
  key: string;
  /** As in "MIJN ...!" */
  name: string;
}
const SHED_WEAPONS: readonly ShedWeapon[] = [
  { key: YARD.bat, name: 'KNUPPEL' },
  { key: YARD.shovel, name: 'SCHEP' },
  { key: YARD.rake, name: 'HARK' },
  { key: YARD.broom, name: 'BEZEM' },
];

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** What he says after a slice of pizza. */
const PIZZA_WORDS = ['Mmmm, pizza!', 'Nog een puntje!', 'Smullen!'];

// Everything he says in his speech balloons. Grumpy and over the top, but family friendly.
const FIRST_WORDS = ['Hé! Van mijn gras af!', 'Wiens honden zijn dit?!', 'Niet op mijn gazon!'];
const GREETINGS = ['Daar ben ik weer!', 'Dacht je dat ik weg was?', 'Ronde twee, keffertjes!', 'Zo. Nu is het menens.', 'Ik heb nog lang niet genoeg!'];
const GRUMBLES = [
  'Elke dag die herrie...',
  'Mijn gazon was zo mooi.',
  'Ik schrijf een boze brief!',
  'Dit komt in de buurtapp!',
  'Wie heeft het hek opengelaten?',
  'Gras is om naar te kíjken!',
  'Ik bel de gemeente!',
  'Vroeger was alles beter.',
  'Mijn hortensia\'s...',
];
const OUCH = ['Au! Mijn enkel!', 'Laat los, mormel!', 'Dat is mijn kuit!', 'Foei! Zit!', 'Mijn pantoffels!', 'Au au au!', 'Niet in mijn broek!'];
const FURIOUS_WORDS = ['Ik tel tot drie!', 'Nu ben ik het zat!', 'Ik ontplof zo!', 'Nog één keer...!', 'Grrr... mijn bloed kookt!'];
const RAGE_WORDS = ['GENOEG IS GENOEG!', 'NU IS HET OORLOG!', 'IK WORD GEK!', 'WEG! ALLEMAAL!'];
const TIRED_WORDS = ['Pff... even... pauze...', 'Hijg... ik ben te oud... hiervoor...', 'Wacht... even... op adem komen...', 'Puh... water...'];
const DAMAGE_WORDS = ['Au! Dat wordt blauw!', 'Mijn oog! Mijn goeie shirt!', 'Een buil! Ik krijg een buil!'];
const KICK_WORDS = ['Wegwezen!', 'Hup, weg jij!', 'Van mijn voeten af!', 'Pak aan!'];
const HOSE_WORDS = ['KOUD WATER!', 'AFKOELEN!', 'TIJD VOOR EEN BADJE!'];
const KIT_WORDS = ['Dank je, schat!', 'Gevangen!', 'Wat zou ik zonder jou...'];
const BBQ_WORDS = ['Mmmm, lekker!', 'Even een worstje.', 'Smakelijk, ik!'];
const LAST_WORDS = ['Ik verhuis!', 'Dit is niet het einde!', 'Ik kom terug!', 'Ik bel mijn advocaat!'];

/** What he screams during a fit of rage (woede). Kept family friendly. */
const SHOUTS = ['GRAAAAH!', 'WEG!!', 'MIJN GAZON!', 'AAARGH!', 'FOEI!', 'STOUTE HONDEN!', 'GRRRR!'];

/** Aim the hose at the front line: the dog closest to him. */
function pickHoseTarget(dogs: readonly Dog[], fromX: number): Dog | null {
  let best: Dog | null = null;
  for (const d of dogs) {
    if (d.alive && !d.isHidden && d.x > fromX - 760 && (!best || d.x > best.x)) best = d;
  }
  return best;
}

/** Prefer dogs closest to him, with some randomness so throws spread over the pack. */
function pickTargets(dogs: readonly Dog[], count: number): Dog[] {
  const alive = dogs.filter((d) => d.alive && !d.isHidden);
  alive.sort((a, b) => b.x - a.x + (Math.random() - 0.5) * 300);
  return alive.slice(0, count);
}
