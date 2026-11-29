import Phaser from 'phaser';
import { artScale } from '../art/canvas';
import { FX } from '../art/fxArt';
import {
  CYCLIST_LAMP,
  CYCLIST_MOUTH,
  CYCLIST_SIZE,
  CYCLIST_WHEELS,
  PERSON_COUNT,
  PERSON_HAND,
  PERSON_MOUTH,
  PERSON_SIZE,
  STREET,
  UMBRELLA_GRIP,
  UMBRELLA_SIZE,
} from '../art/streetArt';
import { sfx } from '../audio/Sfx';
import { GAME_WIDTH, LAWN } from '../config/layout';
import { formatNumber } from '../core/format';
import type { GameEvents } from '../core/EventBus';
import { DEPTH } from '../fx/Effects';
import { SpeechBubble, type BubbleTone } from '../fx/SpeechBubble';
import type { BattleContext } from '../systems/BattleContext';
import type { Dog } from './Dog';

/** The pavement behind the back fence: feet stand here, the pickets hide the legs. */
const STREET_Y = LAWN.top - 2;
/** In front of the sky and the far houses, behind the neighbor's house (backdrop + 3) and the fence. */
const STREET_DEPTH = DEPTH.backdrop + 2.8;
const PERSON_SCALE = 1;
const OFF_LEFT = -70;
const OFF_RIGHT = GAME_WIDTH + 70;

/** Where neighbors stop to watch. The gap in the fence is kept for the postman. */
const WATCH_SPOTS = [420, 800, 935];
/** The postman stops at the gap in the fence, where the dogs can see him best. */
const POST_STOP_X = 668;
const POST_WAIT_S = 9;

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const between = (a: number, b: number) => a + Math.random() * (b - a);

// ---------- what people say ----------

const ARRIVE = ['Wat is hier aan de hand?', 'Dit moet ik zien.', 'Hé {naam}! Alles goed?', 'Gaat het weer los?'];
const IDLE = [
  'Elke dag hetzelfde hier.',
  'Zal ik popcorn halen?',
  'Ik bel straks de wijkagent.',
  'Arme {naam}...',
  'Wat een herrie weer!',
  'Hoeveel honden zijn dat wel niet?',
  'Dat gazon is ook niks meer.',
];
const IDLE_NIGHT = ['Het is midden in de nacht, mensen!', 'Ik kan zo niet slapen!', 'Doe toch eens zachtjes!'];
const IDLE_RAIN = ['Zelfs in de regen gaan ze door.', 'Mijn kapsel!', 'Ze worden kletsnat.'];
const ON_CRIT = ['Au! Die zat!', 'Oei, dat ging diep.', 'Pak hem!', 'Dat ga je morgen voelen, {naam}!'];
const ON_RAGE = ['Rustig nou, {naam}!', 'Hij ontploft zo!', 'Daar gaat hij weer...', 'Pas op, hij wordt boos!'];
const ON_FRENZY = ['Wat een beesten!', 'Kijk ze gaan!', 'Mijn hemel!', 'Die honden zijn los!'];
const ON_DEFEAT = ['Eindelijk rust!', 'Bravo, hondjes!', 'Dat werd tijd!', 'HOERA!', 'Ga lekker liggen, {naam}.'];
const ON_RISE = ['Hij staat alweer op!', 'Daar gaan we weer...', 'Taaie rakker, die {naam}.', 'Nee hè, niet weer!'];
const ON_KENNEL = ['Dat hok was ook op.', 'Krak! Weg hok.', 'Daar ging het hok.'];
const LEAVE_WET = ['Ik ga naar binnen!', 'Ik word kletsnat!', 'Brr, ik ben weg.'];
const LEAVE = ['Nou, ik ga weer.', 'Ik moet nog boodschappen doen.', 'Doei!', 'Sterkte, {naam}.'];

const CYCLIST_LINES = ['Hou die honden binnen!', 'Ring ring!', 'Aan de kant!', 'Goeiedag!'];
const CYCLIST_RAIN = ['Wat een weer!', 'Hup, doorfietsen!'];

const POST_ARRIVE = ['Pakketje!', 'Post voor u!', 'Pakketje! Rustig, hondjes...'];
const POST_GIVE = ['Alsjeblieft!', 'Fijne dag nog!', 'Tekenen hoeft niet!'];
const POST_GIVE_UP = ['Nou, dan niet!', 'Ik kom morgen wel terug.', 'Ik leg hem bij de buren.'];

/** What his wife calls out of the window, by situation, and how he answers. */
const WIFE_NIGHT = ['{NAAM}! Het is midden in de nacht!', 'Kom je nou eens slapen?', 'De hele straat ligt wakker!'];
const WIFE_RAIN = ['{NAAM}, je wordt kletsnat!', 'Doe dan tenminste je jas aan!'];
const WIFE_HURT = ['{NAAM}, je hart!', 'Kom toch naar binnen, man!', 'Zal ik de dokter bellen?'];
const WIFE_DINNER = ['{NAAM}! ETEN!', 'De aardappels worden koud!', 'Het eten staat op tafel!'];
const WIFE_DEFAULT = ['{NAAM}, niet zo schreeuwen!', 'Denk aan je bloeddruk!', 'Wat moeten de buren wel niet denken!', '{NAAM}, je sloffen!'];
const HUSBAND_ANSWERS = ['JA, JA!', 'Straks, schat!', 'Ik ben bezig!', 'Even deze honden nog!', 'Bemoei je er niet mee!'];

type PersonMode = 'walking' | 'watching' | 'leaving' | 'waiting';

/** One person on the pavement: walks, stands and watches, cheers, and talks in a balloon. */
class Person {
  readonly root: Phaser.GameObjects.Container;
  readonly body: Phaser.GameObjects.Image;
  readonly umbrella: Phaser.GameObjects.Image | null;
  mode: PersonMode = 'walking';
  targetX: number;
  speed: number;
  /** Seconds left watching (onlookers) or waiting (postman). */
  timeLeft = 0;
  spot = -1;
  private bubble: SpeechBubble | null = null;
  private t = Math.random() * 10;
  private hopT = -1;

  private readonly scene: Phaser.Scene;

  constructor(
    scene: Phaser.Scene,
    key: string,
    x: number,
    targetX: number,
    speed: number,
    withUmbrella: boolean,
  ) {
    this.scene = scene;
    this.targetX = targetX;
    this.speed = speed;
    this.body = scene.add.image(0, 0, key).setOrigin(0.5, 1).setScale(artScale(PERSON_SCALE));
    const parts: Phaser.GameObjects.GameObject[] = [this.body];
    this.umbrella = null;
    if (withUmbrella) {
      const k = PERSON_SCALE;
      this.umbrella = scene.add
        .image((PERSON_HAND.x - PERSON_SIZE.w / 2) * k, (PERSON_HAND.y - PERSON_SIZE.h) * k, STREET.umbrella)
        .setOrigin(UMBRELLA_GRIP.x / UMBRELLA_SIZE.w, UMBRELLA_GRIP.y / UMBRELLA_SIZE.h)
        .setScale(artScale(k));
      parts.push(this.umbrella);
    }
    this.root = scene.add.container(x, STREET_Y, parts).setDepth(STREET_DEPTH);
  }

  get x(): number {
    return this.root.x;
  }

  get talking(): boolean {
    return this.bubble?.showing ?? false;
  }

  say(text: string, tone: BubbleTone = 'grumble', ms?: number): void {
    this.bubble ??= new SpeechBubble(this.scene);
    this.bubble.say(text, tone, ms);
  }

  /** A happy jump, arms in the air. */
  cheer(): void {
    this.hopT = 0;
  }

  /** Walk toward targetX; returns true on arrival. */
  walk(dt: number): boolean {
    const dx = this.targetX - this.root.x;
    const step = this.speed * dt;
    if (Math.abs(dx) <= step) {
      this.root.x = this.targetX;
      return true;
    }
    this.root.x += Math.sign(dx) * step;
    this.t += dt * (this.speed / 14);
    return false;
  }

  /** Bob while walking, sway while standing, jump while cheering. Call every frame. */
  animate(dt: number, moving: boolean): void {
    let y = 0;
    let rot = 0;
    if (moving) {
      y = -Math.abs(Math.sin(this.t)) * 3;
      rot = Math.sin(this.t) * 0.04;
    } else {
      this.t += dt * 1.6;
      rot = Math.sin(this.t) * 0.025;
    }
    if (this.hopT >= 0) {
      this.hopT += dt / 0.42;
      const k = this.hopT % 1;
      y -= 4 * k * (1 - k) * 16;
      if (this.hopT >= 2) this.hopT = -1;
    }
    this.body.setPosition(0, y).setRotation(rot);
    if (this.umbrella) this.umbrella.setPosition(this.umbrella.x, (PERSON_HAND.y - PERSON_SIZE.h) * PERSON_SCALE + y).setRotation(rot * 0.6);
    this.bubble?.follow(this.root.x + (PERSON_MOUTH.x - PERSON_SIZE.w / 2) * PERSON_SCALE, STREET_Y + y - (PERSON_SIZE.h - PERSON_MOUTH.y) * PERSON_SCALE, dt * 1000);
  }

  destroy(): void {
    this.bubble?.destroy();
    this.root.destroy();
  }
}

/** A cyclist riding past, wheels turning, with a lamp at night. */
class Cyclist {
  readonly root: Phaser.GameObjects.Container;
  private readonly wheels: Phaser.GameObjects.Image[];
  private readonly lamp: Phaser.GameObjects.Image;
  private readonly bubble: SpeechBubble;
  rang = false;
  readonly dir: 1 | -1;
  readonly speed: number;

  constructor(scene: Phaser.Scene, dir: 1 | -1, speed: number, lampOn: boolean) {
    this.dir = dir;
    this.speed = speed;
    const s = artScale(0.95);
    const ox = CYCLIST_SIZE.w / 2;
    const frame = scene.add.image(0, 0, STREET.cyclist).setOrigin(0.5, 1).setScale(s);
    this.wheels = CYCLIST_WHEELS.map((w) => scene.add.image((w.x - ox) * 0.95, (w.y - CYCLIST_SIZE.h) * 0.95, STREET.wheel).setScale(s));
    this.lamp = scene.add
      .image((CYCLIST_LAMP.x - ox) * 0.95 + 26, (CYCLIST_LAMP.y - CYCLIST_SIZE.h) * 0.95, FX.glow)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xfff0a0)
      .setScale(0.9, 0.5)
      .setAlpha(lampOn ? 0.9 : 0);
    this.root = scene.add.container(dir > 0 ? OFF_LEFT : OFF_RIGHT, STREET_Y + 2, [...this.wheels, frame, this.lamp]).setDepth(STREET_DEPTH);
    this.root.setScale(dir, 1);
    this.bubble = new SpeechBubble(scene);
  }

  get done(): boolean {
    return this.dir > 0 ? this.root.x > OFF_RIGHT : this.root.x < OFF_LEFT;
  }

  say(text: string): void {
    this.bubble.say(text, 'grumble', 1600);
  }

  update(dt: number): void {
    this.root.x += this.dir * this.speed * dt;
    // Wheels of 36 logical px: one turn per 2*pi*17 px.
    for (const w of this.wheels) w.rotation += (this.speed * dt) / 17;
    this.root.y = STREET_Y + 2 + Math.sin(this.root.x / 9) * 0.6;
    const mouthX = this.root.x + this.dir * (CYCLIST_MOUTH.x - CYCLIST_SIZE.w / 2) * 0.95;
    this.bubble.follow(mouthX, this.root.y - (CYCLIST_SIZE.h - CYCLIST_MOUTH.y) * 0.95, dt * 1000);
  }

  destroy(): void {
    this.bubble.destroy();
    this.root.destroy();
  }
}

/**
 * Life on the street behind the back fence. Neighbors come to watch the fight and react to it,
 * a cyclist rides past ringing the bell, the postman stops by and gets the dogs barking at the fence,
 * and the neighbor's wife calls out of the window. Fewer people at night and in bad weather.
 */
export class StreetLife {
  private walkers: Person[] = [];
  private onlookers: Array<Person | null> = WATCH_SPOTS.map(() => null);
  private cyclist: Cyclist | null = null;
  private postman: Person | null = null;
  private parcel: Phaser.GameObjects.Image | null = null;
  private barkers: Dog[] = [];
  private postHintShown = false;

  private onlookerIn = between(6, 12);
  private walkerIn = between(4, 9);
  private cyclistIn = between(14, 28);
  private postIn = between(45, 70);
  private wifeIn = between(30, 50);
  /** Keeps the street from all talking at once. */
  private talkCooldown = 0;
  private chatterIn = between(8, 14);

  private readonly wifeBubble: SpeechBubble;
  private wifeAnswerIn = -1;
  private wifeTalking = false;
  private neighborWasSpeaking = false;

  private readonly scene: Phaser.Scene;
  private readonly ctx: BattleContext;
  private readonly unbind: () => void;

  constructor(scene: Phaser.Scene, ctx: BattleContext) {
    this.scene = scene;
    this.ctx = ctx;
    this.wifeBubble = new SpeechBubble(scene);
    this.unbind = this.bindEvents();
  }

  // ---------- conditions ----------

  /** 0..1: how many people are out. Busy in daytime, quiet at night, nearly empty in a storm. */
  private get busy(): number {
    const w = this.ctx.world;
    return (1 - 0.8 * w.night) * (1 - 0.55 * w.rain) * (1 - 0.9 * w.storm);
  }

  private get wet(): boolean {
    return this.ctx.world.rain > 0.3;
  }

  private get name(): string {
    const n = this.ctx.neighbor?.stats.name ?? this.ctx.state.neighbor.name;
    return n.split(' ').pop() ?? 'Gerrit';
  }

  private fill(line: string): string {
    return line.replace('{naam}', this.name).replace('{NAAM}', this.name.toUpperCase());
  }

  private get watching(): Person[] {
    return this.onlookers.filter((p): p is Person => p !== null && p.mode === 'watching');
  }

  // ---------- reactions ----------

  private bindEvents(): () => void {
    const ev = this.ctx.state.events;
    const onDamaged = ({ crit }: GameEvents['neighbor:damaged']) => {
      if (crit && Math.random() < 0.12) this.react(ON_CRIT, 'happy');
    };
    const onRage = ({ raging, value }: GameEvents['neighbor:rage']) => {
      if (raging && value >= 0.99) this.react(ON_RAGE, 'grumble', true);
    };
    const onFrenzy = () => this.react(ON_FRENZY, 'happy', true);
    const onDefeated = () => {
      const crowd = this.watching;
      if (crowd.length === 0) return;
      crowd.forEach((p, i) => this.scene.time.delayedCall(i * 120, () => p.cheer()));
      sfx.applause(crowd[0].x);
      this.react(ON_DEFEAT, 'happy', true);
    };
    const onSpawned = ({ level }: GameEvents['neighbor:spawned']) => {
      if (level > 1) this.scene.time.delayedCall(1800, () => this.react(ON_RISE, 'grumble', true));
    };
    const onKennel = () => this.react(ON_KENNEL, 'grumble', true);
    ev.on('neighbor:damaged', onDamaged);
    ev.on('neighbor:rage', onRage);
    ev.on('frenzy:start', onFrenzy);
    ev.on('neighbor:defeated', onDefeated);
    ev.on('neighbor:spawned', onSpawned);
    ev.on('kennel:collapsed', onKennel);
    return () => {
      ev.off('neighbor:damaged', onDamaged);
      ev.off('neighbor:rage', onRage);
      ev.off('frenzy:start', onFrenzy);
      ev.off('neighbor:defeated', onDefeated);
      ev.off('neighbor:spawned', onSpawned);
      ev.off('kennel:collapsed', onKennel);
    };
  }

  /** One of the watching neighbors says something about what just happened. */
  private react(lines: readonly string[], tone: BubbleTone, important = false): void {
    if (!important && this.talkCooldown > 0) return;
    const crowd = this.watching.filter((p) => !p.talking);
    if (crowd.length === 0) return;
    pick(crowd).say(this.fill(pick(lines)), tone);
    this.talkCooldown = 3;
  }

  // ---------- loop ----------

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    this.talkCooldown -= dt;
    this.updateOnlookers(dt);
    this.updateWalkers(dt);
    this.updateCyclist(dt);
    this.updatePostman(dt);
    this.updateWife(dt);
  }

  private updateOnlookers(dt: number): void {
    const busy = this.busy;
    const cap = busy > 0.6 ? 3 : busy > 0.3 ? 2 : busy > 0.1 ? 1 : 0;
    const count = this.onlookers.filter((p) => p && p.mode !== 'leaving').length;

    this.onlookerIn -= dt;
    if (this.onlookerIn <= 0) {
      this.onlookerIn = between(10, 22) / Math.max(0.2, busy);
      if (count < cap) this.spawnOnlooker();
    }

    for (let i = 0; i < this.onlookers.length; i++) {
      const p = this.onlookers[i];
      if (!p) continue;
      if (p.mode === 'walking') {
        if (p.walk(dt)) {
          p.mode = 'watching';
          if (Math.random() < 0.5 && this.talkCooldown <= 0) {
            p.say(this.fill(pick(ARRIVE)));
            this.talkCooldown = 3;
          }
        }
      } else if (p.mode === 'watching') {
        p.timeLeft -= dt;
        // Caught in the rain without an umbrella, a storm rolling in, or too many people out for the hour.
        const drenched = !p.umbrella && this.ctx.world.rain > 0.55;
        const tooMany = this.onlookers.filter((o) => o && o.mode === 'watching').length > cap;
        if (p.timeLeft <= 0 || drenched || this.ctx.world.storm > 0.4 || tooMany) {
          if (!p.talking && this.talkCooldown <= 0) {
            p.say(this.fill(pick(drenched || this.ctx.world.storm > 0.4 ? LEAVE_WET : LEAVE)));
            this.talkCooldown = 2;
          }
          p.mode = 'leaving';
          p.targetX = p.x < GAME_WIDTH / 2 ? OFF_LEFT : OFF_RIGHT;
          if (drenched) p.speed *= 1.8;
        }
      } else if (p.mode === 'leaving' && p.walk(dt)) {
        p.destroy();
        this.onlookers[i] = null;
        continue;
      }
      p.animate(dt, p.mode !== 'watching');
    }

    // Now and then someone in the crowd mutters something.
    this.chatterIn -= dt;
    if (this.chatterIn <= 0) {
      this.chatterIn = between(9, 16);
      const w = this.ctx.world;
      const lines = w.night > 0.6 ? IDLE_NIGHT : this.wet ? IDLE_RAIN : IDLE;
      if (!this.ctx.intermission) this.react(lines, 'grumble');
    }
  }

  private spawnOnlooker(): void {
    const free = this.onlookers.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
    if (free.length === 0) return;
    const slot = pick(free);
    const x = WATCH_SPOTS[slot] + between(-25, 25);
    const fromLeft = Math.random() < 0.5;
    // Pick someone who isn't already standing there.
    const taken = new Set(this.onlookers.filter(Boolean).map((p) => p!.body.texture.key));
    const looks = Array.from({ length: PERSON_COUNT }, (_, i) => STREET.person(i)).filter((k) => !taken.has(k));
    const p = new Person(this.scene, pick(looks), fromLeft ? OFF_LEFT : OFF_RIGHT, x, between(70, 95), this.wet);
    p.timeLeft = between(25, 50);
    p.spot = slot;
    this.onlookers[slot] = p;
  }

  private updateWalkers(dt: number): void {
    this.walkerIn -= dt;
    if (this.walkerIn <= 0) {
      this.walkerIn = between(7, 16) / Math.max(0.15, this.busy);
      if (this.walkers.length < 2 && this.ctx.world.storm < 0.5) {
        const right = Math.random() < 0.5;
        const key = STREET.person(Math.floor(Math.random() * PERSON_COUNT));
        // Hurrying when it rains.
        const speed = between(60, 85) * (this.wet ? 1.5 : 1);
        this.walkers.push(new Person(this.scene, key, right ? OFF_LEFT : OFF_RIGHT, right ? OFF_RIGHT : OFF_LEFT, speed, this.wet));
      }
    }
    this.walkers = this.walkers.filter((p) => {
      if (p.walk(dt)) {
        p.destroy();
        return false;
      }
      p.animate(dt, true);
      return true;
    });
  }

  private updateCyclist(dt: number): void {
    const c = this.cyclist;
    if (!c) {
      this.cyclistIn -= dt;
      if (this.cyclistIn <= 0) {
        this.cyclistIn = between(22, 45) / Math.max(0.25, this.busy);
        if (this.ctx.world.storm < 0.5) {
          const w = this.ctx.world;
          this.cyclist = new Cyclist(this.scene, Math.random() < 0.5 ? 1 : -1, between(190, 240) * (this.wet ? 1.25 : 1), w.night > 0.3 || w.cloud > 0.85);
        }
      }
      return;
    }
    c.update(dt);
    // Ring the bell passing the gap in the fence; the dogs nearest the fence bark back.
    const mid = POST_STOP_X;
    if (!c.rang && (c.dir > 0 ? c.root.x > mid - 160 : c.root.x < mid + 160)) {
      c.rang = true;
      sfx.bikeBell(c.root.x);
      if (Math.random() < 0.6 && this.talkCooldown <= 0) {
        c.say(pick(this.wet ? CYCLIST_RAIN : CYCLIST_LINES));
        this.talkCooldown = 2;
      }
      const dog = this.ctx.dogs.find((d) => d.alive && d.y < LAWN.top + 60);
      if (dog) this.scene.time.delayedCall(250, () => sfx.bark(dog.x, dog.breed.tier));
    }
    if (c.done) {
      c.destroy();
      this.cyclist = null;
    }
  }

  // ---------- the postman ----------

  private updatePostman(dt: number): void {
    const p = this.postman;
    if (!p) {
      this.postIn -= dt;
      const h = this.ctx.world.hour;
      if (this.postIn <= 0) {
        this.postIn = between(80, 130);
        const working = h >= 8 && h < 18 && this.ctx.world.storm < 0.5;
        if (working && !this.ctx.intermission) this.spawnPostman();
        else this.postIn = 20;
      }
      return;
    }
    if (p.mode === 'walking') {
      if (p.walk(dt)) this.postmanArrives(p);
    } else if (p.mode === 'waiting') {
      p.timeLeft -= dt;
      if (p.timeLeft <= 0) {
        p.say(pick(POST_GIVE_UP));
        this.postmanLeaves(p);
      }
    } else if (p.walk(dt)) {
      p.destroy();
      this.postman = null;
      this.parcel?.destroy();
      this.parcel = null;
      return;
    }
    if (this.parcel) {
      const k = PERSON_SCALE;
      this.parcel.setPosition(p.x + (PERSON_HAND.x - PERSON_SIZE.w / 2) * k - 4, STREET_Y + (PERSON_HAND.y - PERSON_SIZE.h) * k + p.body.y - 4);
    }
    p.animate(dt, p.mode !== 'waiting');
  }

  private spawnPostman(): void {
    const fromLeft = Math.random() < 0.5;
    const p = new Person(this.scene, STREET.postman, fromLeft ? OFF_LEFT : OFF_RIGHT, POST_STOP_X, 95, this.wet);
    this.postman = p;
    if (!p.umbrella) {
      this.parcel = this.scene.add.image(p.x, STREET_Y - 40, STREET.parcel).setScale(artScale(1.2)).setDepth(STREET_DEPTH + 0.01);
    }
  }

  private postmanArrives(p: Person): void {
    p.mode = 'waiting';
    p.timeLeft = POST_WAIT_S;
    p.say(pick(POST_ARRIVE), 'happy');
    this.talkCooldown = 2;
    // The dogs hear him and storm off to the fence to bark.
    const free = this.ctx.dogs.filter((d) => d.distractible);
    Phaser.Utils.Array.Shuffle(free);
    this.barkers = free.slice(0, Math.min(5, Math.ceil(free.length * 0.3)));
    for (const d of this.barkers) {
      d.barkAt(POST_STOP_X + between(-90, 90), LAWN.top + between(18, 34), POST_WAIT_S * 1000, POST_STOP_X);
    }
    // Clicking him takes the parcel off his hands, and the dogs calm down.
    p.body.setInteractive({ useHandCursor: true, pixelPerfect: false });
    p.body.once(Phaser.Input.Events.POINTER_DOWN, () => this.takeParcel(p));
    if (!this.postHintShown) {
      this.postHintShown = true;
      this.ctx.fx.floatText(POST_STOP_X, STREET_Y - 130, 'KLIK DE POSTBODE!', '#ffe066', 22, true);
    }
  }

  private takeParcel(p: Person): void {
    if (p.mode !== 'waiting') return;
    const bonus = Math.max(10, Math.round(this.ctx.state.neighbor.bounty * 0.2 * this.ctx.state.stats.boneMultiplier));
    p.say(pick(POST_GIVE), 'happy');
    const parcel = this.parcel;
    this.parcel = null;
    const landX = p.x + between(-40, 40);
    const landY = LAWN.top + 40;
    const done = () => {
      this.ctx.state.addBones(bonus);
      this.ctx.fx.bonesFly(landX, landY - 10, 4, true);
      this.ctx.fx.floatText(landX, landY - 60, `PAKKETJE! +${formatNumber(bonus)}`, '#ffe066', 26, true);
      this.ctx.fx.dust(landX, landY, 6);
      sfx.boxDrop(landX);
    };
    if (parcel) {
      // Tossed over the fence onto our lawn.
      parcel.setDepth(landY);
      const x0 = parcel.x;
      const y0 = parcel.y;
      this.scene.tweens.addCounter({
        from: 0,
        to: 1,
        duration: 560,
        onUpdate: (tw) => {
          const k = tw.getValue() ?? 0;
          parcel.setPosition(x0 + (landX - x0) * k, y0 + (landY - y0) * k - Math.sin(k * Math.PI) * 80);
        },
        onComplete: () => {
          done();
          this.scene.tweens.add({ targets: parcel, alpha: 0, delay: 600, duration: 400, onComplete: () => parcel.destroy() });
        },
      });
      this.scene.tweens.add({ targets: parcel, rotation: 3, duration: 560 });
    } else {
      done();
    }
    for (const d of this.barkers) d.cancelLure(this.ctx);
    this.barkers = [];
    this.postmanLeaves(p);
  }

  private postmanLeaves(p: Person): void {
    p.mode = 'leaving';
    p.body.disableInteractive();
    p.speed = 120;
    p.targetX = Math.random() < 0.5 ? OFF_LEFT : OFF_RIGHT;
    this.barkers = [];
  }

  // ---------- his wife at the window ----------

  private updateWife(dt: number): void {
    const n = this.ctx.neighbor;
    const yard = this.ctx.yard;
    this.wifeBubble.follow(yard.wifeMouth.x, yard.wifeMouth.y, dt * 1000);

    // He starts on something else while she is talking: she lets him.
    const speaking = n?.speaking ?? false;
    if (this.wifeTalking && speaking && !this.neighborWasSpeaking) {
      this.wifeBubble.hide();
      this.wifeTalking = false;
      this.wifeAnswerIn = -1;
    }
    this.neighborWasSpeaking = speaking;
    if (this.wifeTalking && !this.wifeBubble.showing) this.wifeTalking = false;

    if (this.wifeAnswerIn > 0) {
      this.wifeAnswerIn -= dt;
      if (this.wifeAnswerIn <= 0 && n?.alive) n.answer(pick(HUSBAND_ANSWERS), 'angry');
    }

    this.wifeIn -= dt;
    if (this.wifeIn > 0) return;
    if (!n || !n.alive || this.ctx.intermission || !yard.wifeAvailable || n.speaking) {
      this.wifeIn = 3;
      return;
    }
    this.wifeIn = between(35, 60);
    const w = this.ctx.world;
    const h = w.hour;
    let lines = WIFE_DEFAULT;
    if (n.hp / n.stats.maxHp < 0.3) lines = WIFE_HURT;
    else if (w.night > 0.6) lines = WIFE_NIGHT;
    else if (w.rain > 0.4) lines = WIFE_RAIN;
    else if (h >= 17.5 && h < 19.5) lines = WIFE_DINNER;
    const text = this.fill(pick(lines));
    const ms = 1700 + text.length * 45;
    yard.wifePeek(ms + 300);
    this.scene.time.delayedCall(260, () => {
      this.wifeBubble.say(text, text === text.toUpperCase() ? 'shout' : 'angry', ms);
      this.wifeTalking = true;
      this.neighborWasSpeaking = this.ctx.neighbor?.speaking ?? false;
    });
    this.wifeAnswerIn = (260 + ms + 250) / 1000;
  }

  destroy(): void {
    this.unbind();
    for (const p of this.walkers) p.destroy();
    for (const p of this.onlookers) p?.destroy();
    this.cyclist?.destroy();
    this.postman?.destroy();
    this.parcel?.destroy();
    this.wifeBubble.destroy();
  }
}
