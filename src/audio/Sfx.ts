import { GAME_WIDTH } from '../config/layout';

/**
 * All game audio, synthesized on the fly with the Web Audio API: no sample files, so nothing to license.
 *
 * The aim is punchy and gritty rather than cartoony: barks and growls are a buzzing source pushed
 * through vocal formants, impacts are layered sub thumps, noise cracks and debris, and everything
 * runs through a compressor plus a short yard reverb so it sits together.
 */

type Buf = 'white' | 'brown' | 'crackle';

interface BurstOpts {
  buf?: Buf;
  type?: BiquadFilterType;
  f: number;
  /** Sweep the filter to this frequency over the sound. */
  f1?: number;
  q?: number;
  a?: number;
  hold?: number;
  d: number;
  g: number;
  rate?: number;
}

interface ToneOpts {
  type?: OscillatorType;
  f: number;
  f1?: number;
  /** How long the glide from f to f1 takes; defaults to the whole sound. */
  glide?: number;
  a?: number;
  hold?: number;
  d: number;
  g: number;
  drive?: number;
}

interface Formant {
  f: number;
  f1?: number;
  q: number;
  g: number;
}

interface VoiceOpts {
  type?: OscillatorType;
  /** Pitch contour as [seconds from start, Hz] points. */
  pitch: Array<[number, number]>;
  formants: Formant[];
  /** Raw low-passed signal mixed in for body. */
  body?: number;
  noise?: number;
  noiseBuf?: Buf;
  drive?: number;
  a: number;
  hold?: number;
  d: number;
  g: number;
  /** Amplitude roughness (growl, rasp). */
  rough?: { rate: number; depth: number };
  vibrato?: { rate: number; depth: number };
}

interface Loop {
  out: GainNode;
  stop: () => void;
  alive: number;
}

const STORAGE_KEY = 'kennel-audio';
const MAX_VOICES = 56;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private bus!: GainNode;
  private verb!: GainNode;
  private bufs!: Record<Buf, AudioBuffer>;
  private readonly curves = new Map<number, Float32Array<ArrayBuffer>>();
  private readonly last = new Map<string, number>();
  private readonly loops = new Map<string, Loop>();
  private voices = 0;
  private listeners = new Set<() => void>();

  volume = 0.7;
  muted = false;

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { volume?: number; muted?: boolean } | null;
      if (saved) {
        if (typeof saved.volume === 'number') this.volume = Math.min(1, Math.max(0, saved.volume));
        this.muted = !!saved.muted;
      }
    } catch {
      // No storage: defaults it is.
    }
    if (typeof window === 'undefined') return;
    // Browsers only allow audio after a user gesture.
    const unlock = () => this.unlock();
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('touchend', unlock, true);
    // Loops are kept alive by the game loop each frame; anything not refreshed fades out.
    window.setInterval(() => this.reapLoops(), 120);
  }

  // ---------- settings ----------

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.volume > 0) this.muted = false;
    this.applyVolume();
  }

  toggleMute(): void {
    this.muted = !this.muted;
    if (!this.muted && this.volume < 0.05) this.volume = 0.5;
    this.applyVolume();
  }

  private applyVolume(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ volume: this.volume, muted: this.muted }));
    } catch {
      // Not saved, but still applied.
    }
    if (this.ctx) {
      const v = this.muted ? 0 : this.volume * this.volume;
      this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
    }
    for (const fn of this.listeners) fn();
  }

  // ---------- setup ----------

  private unlock(): void {
    if (!this.ctx) this.init();
    else if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private init(): void {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume * this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 8;
    comp.ratio.value = 5;
    comp.attack.value = 0.002;
    comp.release.value = 0.22;
    // A gentle low shelf for weight on small speakers.
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'lowshelf';
    shelf.frequency.value = 160;
    shelf.gain.value = 3;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.9;
    this.bus.connect(shelf).connect(comp).connect(this.master).connect(ctx.destination);

    const conv = ctx.createConvolver();
    conv.buffer = this.makeImpulse(1.4);
    this.verb = ctx.createGain();
    this.verb.gain.value = 0.55;
    this.verb.connect(conv).connect(comp);

    this.bufs = { white: this.makeNoise('white'), brown: this.makeNoise('brown'), crackle: this.makeNoise('crackle') };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void ctx.suspend();
      else void ctx.resume();
    });
  }

  private makeNoise(kind: Buf): AudioBuffer {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    let pop = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'brown') {
        b = (b + 0.02 * w) / 1.02;
        d[i] = b * 3.5;
      } else {
        // Fat crackling: quiet hiss plus random decaying pops.
        if (Math.random() < 0.0009) pop = 0.6 + Math.random() * 0.4;
        pop *= 0.992;
        d[i] = w * (0.06 + pop);
      }
    }
    return buf;
  }

  private makeImpulse(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // Darker as it decays, like an open garden bouncing off houses and fences.
        const k = 0.5 - 0.42 * t;
        lp += (Math.random() * 2 - 1 - lp) * k;
        const early = i < ctx.sampleRate * 0.04 && Math.random() < 0.004 ? 2 : 0;
        d[i] = (lp + early * (Math.random() - 0.5)) * Math.pow(1 - t, 3.2);
      }
    }
    return buf;
  }

  private curve(drive: number): Float32Array<ArrayBuffer> {
    const k = Math.round(drive);
    let c = this.curves.get(k);
    if (!c) {
      c = new Float32Array(1024);
      for (let i = 0; i < c.length; i++) {
        const x = (i / (c.length - 1)) * 2 - 1;
        c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
      }
      this.curves.set(k, c);
    }
    return c;
  }

  // ---------- plumbing ----------

  private get live(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && !this.muted && this.volume > 0;
  }

  /** Rate limit per sound so a pack of twenty dogs doesn't turn into white noise. */
  private gate(key: string, minMs: number): boolean {
    if (!this.live) return false;
    const now = performance.now();
    if (now - (this.last.get(key) ?? -1e9) < minMs) return false;
    this.last.set(key, now);
    return true;
  }

  /** An output for one sound: gain, stereo position by x on the battlefield, and a reverb send. */
  private out(x: number | undefined, dur: number, gain = 1, verb = 0.15, priority = false): { o: GainNode; t: number } | null {
    const ctx = this.ctx;
    if (!ctx || !this.live) return null;
    if (this.voices >= MAX_VOICES && !priority) return null;
    this.voices++;
    const o = ctx.createGain();
    o.gain.value = gain;
    let tail: AudioNode = o;
    if (x !== undefined && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, ((x / GAME_WIDTH) * 2 - 1) * 0.65));
      o.connect(p);
      tail = p;
    }
    tail.connect(this.bus);
    if (verb > 0) {
      const s = ctx.createGain();
      s.gain.value = verb;
      tail.connect(s).connect(this.verb);
    }
    window.setTimeout(() => {
      this.voices--;
      o.disconnect();
      tail.disconnect();
    }, (dur + 0.6) * 1000);
    return { o, t: ctx.currentTime + 0.004 };
  }

  private env(p: AudioParam, t: number, a: number, peak: number, d: number, hold = 0): void {
    p.setValueAtTime(0.0001, t);
    p.linearRampToValueAtTime(peak, t + Math.max(0.001, a));
    if (hold > 0) p.setValueAtTime(peak, t + a + hold);
    p.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
  }

  private filter(type: BiquadFilterType, f: number, q = 1): BiquadFilterNode {
    const n = this.ctx!.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    return n;
  }

  private noise(buf: Buf, t: number, dur: number, rate = 1): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.bufs[buf];
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(t, Math.random() * 1.8);
    s.stop(t + dur + 0.05);
    return s;
  }

  /** Filtered noise with an envelope. */
  private burst(dest: AudioNode, t: number, o: BurstOpts): void {
    const a = o.a ?? 0.002;
    const dur = a + (o.hold ?? 0) + o.d;
    const src = this.noise(o.buf ?? 'white', t, dur, o.rate ?? 1);
    const f = this.filter(o.type ?? 'bandpass', o.f, o.q ?? 1);
    if (o.f1 !== undefined) {
      f.frequency.setValueAtTime(o.f, t);
      f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    }
    const g = this.ctx!.createGain();
    this.env(g.gain, t, a, o.g, o.d, o.hold);
    src.connect(f).connect(g).connect(dest);
  }

  /** An oscillator with a pitch glide and envelope, optionally overdriven. */
  private tone(dest: AudioNode, t: number, o: ToneOpts): void {
    const ctx = this.ctx!;
    const a = o.a ?? 0.002;
    const dur = a + (o.hold ?? 0) + o.d;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(o.f1, t + (o.glide ?? dur));
    const g = ctx.createGain();
    this.env(g.gain, t, a, o.g, o.d, o.hold);
    let node: AudioNode = osc;
    if (o.drive) {
      const ws = ctx.createWaveShaper();
      ws.curve = this.curve(o.drive);
      osc.connect(ws);
      node = ws;
    }
    node.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** A vocal-ish source (dog, cat, man) shaped by formant filters. */
  private vocal(dest: AudioNode, t: number, o: VoiceOpts): void {
    const ctx = this.ctx!;
    const dur = o.a + (o.hold ?? 0) + o.d;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sawtooth';
    osc.frequency.setValueAtTime(o.pitch[0][1], t);
    for (const [pt, pf] of o.pitch.slice(1)) osc.frequency.exponentialRampToValueAtTime(pf, t + pt);
    const stops: Array<OscillatorNode | AudioBufferSourceNode> = [osc];
    if (o.vibrato) {
      const v = ctx.createOscillator();
      v.frequency.value = o.vibrato.rate;
      const vg = ctx.createGain();
      vg.gain.value = o.vibrato.depth;
      v.connect(vg).connect(osc.detune);
      stops.push(v);
    }

    const mix = ctx.createGain();
    osc.connect(mix);
    if (o.noise) {
      const n = this.noise(o.noiseBuf ?? 'white', t, dur);
      const ng = ctx.createGain();
      ng.gain.value = o.noise;
      n.connect(ng).connect(mix);
    }

    let src: AudioNode = mix;
    if (o.drive) {
      const ws = ctx.createWaveShaper();
      ws.curve = this.curve(o.drive);
      ws.oversample = '2x';
      mix.connect(ws);
      src = ws;
    }

    const am = ctx.createGain();
    if (o.rough) {
      am.gain.value = 1 - o.rough.depth;
      const lfo = ctx.createOscillator();
      lfo.type = 'triangle';
      lfo.frequency.value = o.rough.rate;
      const lg = ctx.createGain();
      lg.gain.value = o.rough.depth;
      lfo.connect(lg).connect(am.gain);
      stops.push(lfo);
    }

    const env = ctx.createGain();
    this.env(env.gain, t, o.a, o.g, o.d, o.hold);
    for (const fm of o.formants) {
      const bp = this.filter('bandpass', fm.f, fm.q);
      if (fm.f1 !== undefined) bp.frequency.exponentialRampToValueAtTime(fm.f1, t + dur);
      const fg = ctx.createGain();
      fg.gain.value = fm.g;
      src.connect(bp).connect(fg).connect(am);
    }
    if (o.body) {
      const lp = this.filter('lowpass', 900, 0.7);
      const bg = ctx.createGain();
      bg.gain.value = o.body;
      src.connect(lp).connect(bg).connect(am);
    }
    am.connect(env).connect(dest);
    for (const s of stops) {
      s.start(t);
      s.stop(t + dur + 0.05);
    }
  }

  /** Short resonant knock: wood on wood, a hammer, a bone. */
  private knock(dest: AudioNode, t: number, f: number, g: number, ring = 10): void {
    this.burst(dest, t, { f, q: ring, d: 0.07 + ring * 0.004, g: g * 1.6 });
    this.tone(dest, t, { f: f * 1.02, f1: f * 0.92, d: 0.05, g: g * 0.5, type: 'triangle' });
    this.burst(dest, t, { type: 'highpass', f: 3000, d: 0.012, g: g * 0.4 });
  }

  /** A heavy sub thump. */
  private thump(dest: AudioNode, t: number, f: number, d: number, g: number, drive = 0): void {
    this.tone(dest, t, { f: f * 2.6, f1: f, glide: Math.min(0.08, d * 0.4), d, g, drive });
  }

  /** Grains of gravel, splinters or crumbs spread over a span of time. */
  private grains(dest: AudioNode, t: number, span: number, count: number, fLo: number, fHi: number, g: number, q = 3): void {
    for (let i = 0; i < count; i++) {
      const at = t + Math.pow(Math.random(), 1.6) * span;
      const fade = 1 - (at - t) / (span + 0.01);
      this.burst(dest, at, { f: fLo + Math.random() * (fHi - fLo), q, d: 0.015 + Math.random() * 0.04, g: g * (0.4 + Math.random() * 0.6) * (0.3 + 0.7 * fade) });
    }
  }

  // ---------- looping sounds ----------

  /** Call every frame while it should play; it fades out a moment after the calls stop. */
  private sustain(key: string, x: number | undefined, build: (dest: GainNode, ctx: AudioContext) => Array<AudioScheduledSourceNode>, gain: number, verb = 0.1): void {
    const existing = this.loops.get(key);
    if (existing) {
      existing.alive = performance.now();
      return;
    }
    if (!this.live) return;
    const ctx = this.ctx!;
    const o = ctx.createGain();
    o.gain.setValueAtTime(0.0001, ctx.currentTime);
    o.gain.linearRampToValueAtTime(gain, ctx.currentTime + 0.08);
    let tail: AudioNode = o;
    if (x !== undefined) {
      const p = ctx.createStereoPanner();
      p.pan.value = ((x / GAME_WIDTH) * 2 - 1) * 0.65;
      o.connect(p);
      tail = p;
    }
    tail.connect(this.bus);
    const s = ctx.createGain();
    s.gain.value = verb;
    tail.connect(s).connect(this.verb);
    const sources = build(o, ctx);
    for (const src of sources) src.start();
    const loop: Loop = {
      out: o,
      alive: performance.now(),
      stop: () => {
        const now = ctx.currentTime;
        o.gain.cancelScheduledValues(now);
        o.gain.setValueAtTime(o.gain.value, now);
        o.gain.linearRampToValueAtTime(0.0001, now + 0.25);
        for (const src of sources) src.stop(now + 0.3);
        window.setTimeout(() => {
          o.disconnect();
          tail.disconnect();
        }, 500);
      },
    };
    this.loops.set(key, loop);
  }

  private reapLoops(): void {
    const now = performance.now();
    for (const [key, loop] of this.loops) {
      if (now - loop.alive > 180 || this.muted) {
        loop.stop();
        this.loops.delete(key);
      }
    }
  }

  private loopNoise(ctx: AudioContext, buf: Buf, rate = 1): AudioBufferSourceNode {
    const n = ctx.createBufferSource();
    n.buffer = this.bufs[buf];
    n.loop = true;
    n.playbackRate.value = rate;
    return n;
  }

  // =====================================================================
  // Dogs
  // =====================================================================

  /** A bite landing: teeth snap, a meaty smack, and on a crit a crunch. */
  bite(x: number, crit: boolean, tier: number): void {
    if (!this.gate(crit ? 'bite-crit' : 'bite', crit ? 70 : 38)) return;
    const big = tier / 5;
    const v = this.out(x, 0.4, crit ? 0.95 : 0.6, crit ? 0.2 : 0.08);
    if (!v) return;
    const { o, t } = v;
    // Snap of the jaws.
    this.burst(o, t, { f: 2600 + Math.random() * 900, q: 1.4, d: 0.04, g: 0.55 });
    this.burst(o, t, { type: 'highpass', f: 5000, d: 0.012, g: 0.35 });
    // The meat of it.
    this.burst(o, t + 0.006, { type: 'lowpass', f: 900 + big * 200, q: 1, d: 0.08, g: 0.7 });
    this.thump(o, t + 0.004, 70 - big * 15, 0.1, 0.55);
    if (crit) {
      this.thump(o, t, 55, 0.22, 0.9, 6);
      this.grains(o, t + 0.01, 0.12, 6, 900, 2400, 0.55, 4);
      this.burst(o, t, { buf: 'brown', type: 'lowpass', f: 600, d: 0.18, g: 1.2 });
    }
  }

  /** A bark sized to the breed: yappy pups up to a deep, chesty rottweiler. */
  bark(x: number, tier: number, double = Math.random() < 0.3): void {
    if (!this.gate('bark', 150)) return;
    const big = tier / 5;
    const f = (560 - big * 360) * (0.9 + Math.random() * 0.2);
    const len = 0.13 + big * 0.1;
    const v = this.out(x, len * 2.6, 0.75 + big * 0.2, 0.22);
    if (!v) return;
    const shots = double ? 2 : 1;
    for (let i = 0; i < shots; i++) {
      const t = v.t + i * (len + 0.07);
      const pf = f * (i ? 0.95 : 1);
      this.vocal(v.o, t, {
        pitch: [[0, pf * 0.75], [0.025, pf * 1.15], [len, pf * 0.55]],
        formants: [
          { f: 650 - big * 200, q: 3, g: 1.3 },
          { f: 1350 - big * 300, q: 5, g: 0.9 },
          { f: 2600, q: 6, g: 0.35 },
        ],
        body: 0.6 + big * 0.5,
        noise: 0.35,
        drive: 8 + big * 14,
        rough: { rate: 60 + Math.random() * 30, depth: 0.25 + big * 0.2 },
        a: 0.006,
        hold: len * 0.25,
        d: len * 0.75,
        g: 0.55,
      });
      // The chest thump of a big dog.
      if (big > 0.4) this.thump(v.o, t, 70 + (1 - big) * 30, 0.1, 0.4 * big);
    }
  }

  /** A low rolling snarl. */
  growl(x: number, tier: number, dur = 0.7): void {
    if (!this.gate('growl', 260)) return;
    const big = tier / 5;
    const f = (130 - big * 60) * (0.9 + Math.random() * 0.2);
    const v = this.out(x, dur + 0.2, 0.8, 0.18);
    if (!v) return;
    this.vocal(v.o, v.t, {
      pitch: [[0, f * 0.9], [dur * 0.3, f * 1.1], [dur, f * 0.85]],
      formants: [
        { f: 450, q: 3, g: 1.2 },
        { f: 1100, q: 4, g: 0.6 },
        { f: 2400, q: 5, g: 0.25 },
      ],
      body: 0.9,
      noise: 0.6,
      noiseBuf: 'brown',
      drive: 18,
      rough: { rate: 22 + Math.random() * 14, depth: 0.7 },
      vibrato: { rate: 5, depth: 40 },
      a: 0.08,
      hold: dur * 0.5,
      d: dur * 0.5,
      g: 0.6,
    });
  }

  /** Hit hard: a sharp pained yelp. */
  yelp(x: number, tier: number): void {
    if (!this.gate('yelp', 140)) return;
    const big = tier / 5;
    const f = (1300 - big * 600) * (0.9 + Math.random() * 0.2);
    const v = this.out(x, 0.35, 0.55, 0.2);
    if (!v) return;
    this.vocal(v.o, v.t, {
      type: 'sawtooth',
      pitch: [[0, f * 0.8], [0.02, f * 1.25], [0.2, f * 0.5]],
      formants: [
        { f: 1100, q: 4, g: 1 },
        { f: 2300, q: 6, g: 0.6 },
      ],
      body: 0.2,
      noise: 0.15,
      drive: 4,
      a: 0.005,
      hold: 0.03,
      d: 0.18,
      g: 0.5,
    });
  }

  /** A dog goes down: yelp and a body falling in the grass. */
  dogDown(x: number, tier: number): void {
    this.yelp(x, tier);
    if (!this.gate('dog-down', 90)) return;
    const v = this.out(x, 0.4, 0.6, 0.1);
    if (!v) return;
    this.thump(v.o, v.t + 0.12, 60, 0.18, 0.6);
    this.burst(v.o, v.t + 0.12, { type: 'lowpass', f: 700, d: 0.15, g: 0.5 });
  }

  /** Dazed: a high, shaky whine. */
  whimper(x: number): void {
    if (!this.gate('whimper', 220)) return;
    const f = 850 + Math.random() * 300;
    const v = this.out(x, 0.6, 0.3, 0.2);
    if (!v) return;
    this.vocal(v.o, v.t, {
      type: 'triangle',
      pitch: [[0, f], [0.12, f * 1.2], [0.5, f * 0.7]],
      formants: [{ f: 1200, q: 3, g: 1 }],
      body: 0.4,
      noise: 0.05,
      vibrato: { rate: 9, depth: 60 },
      a: 0.03,
      hold: 0.15,
      d: 0.3,
      g: 0.6,
    });
  }

  /** Kennel door bangs open and the litter charges out. */
  release(x: number, tier: number): void {
    // This happens constantly, so it stays in the background: a soft rustle of paws
    // on grass, no knock and no bark. Only now and then does one of them let out a bark.
    if (!this.gate('release', 900)) return;
    const v = this.out(x, 0.4, 0.18, 0.05);
    if (v) {
      for (let i = 0; i < 3; i++) {
        this.burst(v.o, v.t + i * 0.07 + Math.random() * 0.03, { type: 'lowpass', f: 900 + Math.random() * 500, q: 0.7, a: 0.01, d: 0.06, g: 0.5 });
      }
    }
    if (Math.random() < 0.08) window.setTimeout(() => this.bark(x + 40, tier, false), 250);
  }

  // =====================================================================
  // The neighbor's voice
  // =====================================================================

  private man(x: number, dur: number, f: number, vowel: 'a' | 'u' | 'e', g: number, rasp = 1, verb = 0.3): void {
    const v = this.out(x, dur + 0.2, g, verb);
    if (!v) return;
    const F = vowel === 'a' ? [760, 1180, 2600] : vowel === 'u' ? [450, 900, 2400] : [560, 1700, 2500];
    this.vocal(v.o, v.t, {
      pitch: [[0, f * 0.85], [Math.min(0.1, dur * 0.2), f * 1.12], [dur, f * 0.8]],
      formants: [
        { f: F[0], q: 5, g: 1.2 },
        { f: F[1], q: 7, g: 0.8 },
        { f: F[2], q: 9, g: 0.35 },
      ],
      body: 0.4,
      noise: 0.35 * rasp,
      drive: 12 + rasp * 14,
      rough: { rate: 34 + Math.random() * 10, depth: 0.3 * rasp },
      vibrato: { rate: 6, depth: 30 },
      a: 0.03,
      hold: dur * 0.45,
      d: dur * 0.55,
      g: 0.5,
    });
  }

  /** An effort grunt, for throws and swings. */
  grunt(x: number): void {
    if (!this.gate('grunt', 350)) return;
    this.man(x, 0.18 + Math.random() * 0.08, 115 + Math.random() * 30, 'u', 0.6, 0.8, 0.15);
  }

  /** A short angry shout ("MIJN PIZZA!!", "GEVANGEN!"). */
  shout(x: number): void {
    if (!this.gate('shout', 400)) return;
    this.man(x, 0.45, 150 + Math.random() * 25, 'e', 0.7, 1.1, 0.35);
  }

  /** A gloating "ha! ha! ha!". */
  laugh(x: number): void {
    if (!this.gate('laugh', 800)) return;
    for (let i = 0; i < 3; i++) {
      const v = this.out(x, 0.3, 0.55, 0.3);
      if (!v) return;
      const f = 160 - i * 8;
      this.vocal(v.o, v.t + i * 0.17, {
        pitch: [[0, f * 1.1], [0.1, f * 0.9]],
        formants: [
          { f: 800, q: 5, g: 1.1 },
          { f: 1200, q: 7, g: 0.7 },
        ],
        body: 0.3,
        noise: 0.5,
        drive: 14,
        a: 0.01,
        hold: 0.03,
        d: 0.09,
        g: 0.5,
      });
    }
  }

  /** The big BRUL: a ragged, distorted roar with a ground-shaking start. */
  roar(x: number): void {
    if (!this.gate('roar', 600)) return;
    this.man(x, 1.3, 95, 'a', 1, 1.6, 0.45);
    const v = this.out(x, 1.5, 0.8, 0.4, true);
    if (!v) return;
    this.thump(v.o, v.t, 40, 0.6, 0.8, 4);
    this.burst(v.o, v.t, { buf: 'brown', type: 'lowpass', f: 400, a: 0.1, hold: 0.5, d: 0.8, g: 0.9 });
  }

  /** WOEDE: he blows up. Roar over a fiery blast. */
  rageStart(x: number): void {
    this.roar(x);
    this.explosion(x, 0.7);
  }

  /** Heavy fists pounding the ground while raging. */
  rageHit(x: number): void {
    if (!this.gate('rage-hit', 90)) return;
    const v = this.out(x, 0.4, 0.75, 0.25);
    if (!v) return;
    this.thump(v.o, v.t, 50, 0.25, 0.9, 5);
    this.burst(v.o, v.t, { type: 'lowpass', f: 1500, d: 0.12, g: 0.6 });
    this.grains(v.o, v.t + 0.02, 0.2, 4, 600, 1800, 0.3);
  }

  /** Pain when bitten hard. */
  hurt(x: number): void {
    if (!this.gate('hurt', 900)) return;
    this.man(x, 0.28, 175 + Math.random() * 30, 'a', 0.55, 1, 0.2);
  }

  /** He climbs out of the ground: a low rumble and dirt shifting. */
  rise(x: number): void {
    if (!this.gate('rise', 500)) return;
    const v = this.out(x, 1.4, 0.8, 0.4, true);
    if (!v) return;
    this.burst(v.o, v.t, { buf: 'brown', type: 'lowpass', f: 180, f1: 500, a: 0.9, d: 0.4, g: 1.1 });
    this.grains(v.o, v.t + 0.1, 1.1, 14, 300, 1400, 0.3);
  }

  /** On his feet: the ground shakes and he bellows. */
  riseBoom(x: number): void {
    if (!this.gate('rise-boom', 500)) return;
    const v = this.out(x, 1, 1, 0.45, true);
    if (!v) return;
    this.thump(v.o, v.t, 36, 0.8, 1.1, 7);
    this.burst(v.o, v.t, { type: 'lowpass', f: 2200, f1: 250, d: 0.6, g: 0.9 });
    this.grains(v.o, v.t + 0.03, 0.5, 10, 400, 2000, 0.3);
    this.man(x, 0.85, 105, 'a', 0.85, 1.4, 0.45);
  }

  /** A deep breath in before the roar. */
  inhale(x: number): void {
    if (!this.gate('inhale', 600)) return;
    const v = this.out(x, 0.6, 0.4, 0.15);
    if (!v) return;
    this.burst(v.o, v.t, { f: 700, f1: 1800, q: 1.2, a: 0.4, d: 0.08, g: 0.8 });
  }

  /** Panting when he is out of breath: a short breathy "hhh" in, a heavier "hhaa" out. */
  pant(x: number, inhale: boolean): void {
    if (!this.gate('pant', 180)) return;
    const v = this.out(x, 0.4, inhale ? 0.18 : 0.26, 0.08);
    if (!v) return;
    if (inhale) this.burst(v.o, v.t, { f: 1500, f1: 2300, q: 1.4, a: 0.05, d: 0.14, g: 0.7 });
    else this.burst(v.o, v.t, { f: 1100, f1: 650, q: 1.1, a: 0.02, hold: 0.04, d: 0.2, g: 0.9 });
  }

  /** Knocked out: a falling groan, then the body hits the lawn. */
  defeated(x: number): void {
    const v = this.out(x, 2.4, 1, 0.5, true);
    if (!v) return;
    // Hit-stop boom.
    this.thump(v.o, v.t, 32, 1.4, 1.1, 8);
    this.burst(v.o, v.t, { type: 'highpass', f: 1800, d: 0.05, g: 0.9 });
    this.burst(v.o, v.t, { buf: 'brown', type: 'lowpass', f: 900, f1: 120, d: 1.6, g: 1 });
    const g = this.out(x, 1.4, 0.8, 0.4, true);
    if (g) {
      this.vocal(g.o, g.t + 0.1, {
        pitch: [[0, 140], [1.1, 60]],
        formants: [
          { f: 700, f1: 450, q: 5, g: 1.2 },
          { f: 1100, f1: 800, q: 7, g: 0.7 },
        ],
        body: 0.5,
        noise: 0.4,
        drive: 18,
        rough: { rate: 28, depth: 0.4 },
        a: 0.05,
        hold: 0.4,
        d: 0.7,
        g: 0.55,
      });
    }
  }

  /** The final fall: body slam and the bones raining down. */
  bodyFall(x: number): void {
    const v = this.out(x, 1.2, 1, 0.4, true);
    if (!v) return;
    this.thump(v.o, v.t, 35, 0.7, 1.1, 6);
    this.burst(v.o, v.t, { type: 'lowpass', f: 1200, f1: 200, d: 0.5, g: 0.9 });
    this.grains(v.o, v.t + 0.03, 0.6, 12, 500, 2000, 0.3);
  }

  // =====================================================================
  // Throwing
  // =====================================================================

  /** A swoosh through the air; faster things whistle higher and shorter. */
  whoosh(x: number, dur = 0.35, g = 0.5, from = 500, to = 1800): void {
    if (!this.gate('whoosh', 60)) return;
    const v = this.out(x, dur, g, 0.08);
    if (!v) return;
    const peak = dur * 0.55;
    this.burst(v.o, v.t, { f: from, f1: to, q: 2.2, a: peak, d: dur - peak, g: 1 });
    this.burst(v.o, v.t, { buf: 'brown', type: 'lowpass', f: 300, a: peak, d: dur - peak, g: 0.5 });
  }

  throwThing(x: number, kind: string): void {
    if (kind === 'brick') {
      this.grunt(x);
      this.whoosh(x, 0.22, 0.7, 900, 3000);
    } else if (kind === 'fireball') {
      this.whoosh(x, 0.6, 0.5, 300, 900);
      this.fireRoar(x, 0.6);
    } else {
      if (Math.random() < 0.35) this.grunt(x);
      this.whoosh(x, 0.4, 0.4, 400, 1400);
    }
  }

  private fireRoar(x: number, dur: number): void {
    const v = this.out(x, dur, 0.6, 0.2);
    if (!v) return;
    this.vocal(v.o, v.t, {
      type: 'square',
      pitch: [[0, 45], [dur, 30]],
      formants: [{ f: 500, q: 0.8, g: 0.4 }],
      body: 0.2,
      noise: 1.4,
      noiseBuf: 'crackle',
      rough: { rate: 17, depth: 0.5 },
      a: 0.08,
      hold: dur * 0.4,
      d: dur * 0.5,
      g: 0.8,
    });
  }

  /** Something the neighbor threw comes down among the dogs. */
  impact(x: number, kind: string): void {
    if (!this.gate('impact-' + kind, 50)) return;
    const v = this.out(x, 1.2, 0.8, 0.22);
    if (!v) return;
    const { o, t } = v;
    switch (kind) {
      case 'slipper':
        // A flat leather slap.
        this.burst(o, t, { f: 1400, q: 0.8, d: 0.06, g: 1.1 });
        this.burst(o, t, { type: 'lowpass', f: 600, d: 0.09, g: 0.8 });
        this.thump(o, t, 90, 0.08, 0.4);
        break;
      case 'gnome':
        // Garden gnome: ceramic shatter.
        this.thump(o, t, 80, 0.12, 0.6, 3);
        this.burst(o, t, { type: 'highpass', f: 2500, d: 0.18, g: 0.7 });
        for (let i = 0; i < 9; i++) {
          this.tone(o, t + Math.random() * 0.18, { f: 2500 + Math.random() * 4500, d: 0.03 + Math.random() * 0.06, g: 0.12, type: 'sine' });
        }
        this.grains(o, t, 0.3, 10, 2500, 6000, 0.35, 6);
        break;
      case 'can':
        // Crumpling tin can, then a rattle.
        for (const [m, d] of [[1, 0.35], [2.76, 0.22], [5.4, 0.12], [8.9, 0.08]] as const) {
          this.tone(o, t, { f: 620 * m * (0.97 + Math.random() * 0.06), d, g: 0.16 / Math.sqrt(m), type: 'sine' });
        }
        this.burst(o, t, { f: 3500, q: 2, d: 0.05, g: 0.6 });
        this.grains(o, t + 0.06, 0.3, 5, 2000, 4500, 0.3, 8);
        this.thump(o, t, 120, 0.06, 0.3);
        break;
      case 'fireball':
        this.explosion(x, 0.55);
        this.sizzleBurst(o, t + 0.1);
        break;
      default:
        this.thump(o, t, 70, 0.15, 0.6);
    }
  }

  /** A brick slamming into the lawn: heavy, crumbling, with a bounce. */
  brickImpact(x: number): void {
    if (!this.gate('brick', 50)) return;
    const v = this.out(x, 1, 1, 0.3, true);
    if (!v) return;
    const { o, t } = v;
    this.thump(o, t, 45, 0.35, 1, 8);
    this.burst(o, t, { type: 'highpass', f: 1500, d: 0.03, g: 0.9 });
    this.burst(o, t, { f: 900, q: 1, d: 0.14, g: 1.1 });
    this.grains(o, t + 0.01, 0.35, 14, 700, 3000, 0.5, 3);
    // The bounce.
    this.thump(o, t + 0.11, 70, 0.1, 0.4, 2);
    this.burst(o, t + 0.11, { f: 1200, q: 2, d: 0.05, g: 0.4 });
  }

  /** A big fiery blast; `size` 0..1. */
  explosion(x: number, size = 1): void {
    if (!this.gate('explosion', 120)) return;
    const len = 0.7 + size * 1.1;
    const v = this.out(x, len + 0.3, 0.6 + size * 0.45, 0.5, true);
    if (!v) return;
    const { o, t } = v;
    this.burst(o, t, { type: 'highpass', f: 1200, d: 0.04, g: 1 });
    this.thump(o, t, 30, len * 0.6, 1.1, 8);
    this.burst(o, t, { buf: 'brown', type: 'lowpass', f: 3500, f1: 140, q: 0.7, d: len, g: 1.6 });
    this.burst(o, t, { buf: 'crackle', type: 'highpass', f: 800, a: 0.05, d: len * 0.8, g: 0.9 });
    this.grains(o, t + 0.05, len * 0.7, Math.round(8 + size * 12), 400, 2500, 0.35);
  }

  private sizzleBurst(o: AudioNode, t: number): void {
    this.burst(o, t, { buf: 'crackle', type: 'highpass', f: 2500, a: 0.02, hold: 0.2, d: 0.5, g: 1.1 });
  }

  // =====================================================================
  // Weapons from the shed
  // =====================================================================

  /** The wind-up and swing of a bat, shovel or rake. */
  swing(x: number): void {
    if (!this.gate('swing', 120)) return;
    this.grunt(x);
    const v = this.out(x, 0.35, 0.6, 0.08);
    if (!v) return;
    this.burst(v.o, v.t, { f: 350, f1: 1600, q: 3, a: 0.16, d: 0.12, g: 1 });
  }

  /** BONK: weapon connects with a dog. */
  batHit(x: number, tier: number): void {
    if (!this.gate('bonk', 80)) return;
    const v = this.out(x, 0.6, 0.9, 0.28, true);
    if (!v) return;
    this.knock(v.o, v.t, 240, 1, 9);
    this.thump(v.o, v.t, 70, 0.2, 0.9, 6);
    this.burst(v.o, v.t, { type: 'lowpass', f: 1000, d: 0.12, g: 0.8 });
    this.yelp(x, tier);
  }

  /** KRAK: the weapon smashed into the ground. Shockwave, crack, debris. */
  groundSlam(x: number): void {
    if (!this.gate('slam', 150)) return;
    const v = this.out(x, 1.6, 1, 0.5, true);
    if (!v) return;
    const { o, t } = v;
    this.burst(o, t, { type: 'highpass', f: 2000, d: 0.03, g: 1.2 });
    this.knock(o, t, 180, 0.9, 5);
    this.thump(o, t, 30, 0.8, 1.2, 10);
    this.burst(o, t, { buf: 'brown', type: 'lowpass', f: 1800, f1: 120, d: 1.1, g: 1.4 });
    this.grains(o, t + 0.04, 0.8, 22, 500, 3500, 0.45);
  }

  /** A heavy stomp with a smaller shockwave. */
  stomp(x: number): void {
    if (!this.gate('stomp', 150)) return;
    const v = this.out(x, 0.9, 0.9, 0.35, true);
    if (!v) return;
    this.thump(v.o, v.t, 38, 0.45, 1, 7);
    this.burst(v.o, v.t, { type: 'lowpass', f: 1400, f1: 200, d: 0.4, g: 0.9 });
    this.grains(v.o, v.t + 0.02, 0.4, 10, 500, 2200, 0.3);
  }

  /** Spinning with the weapon held out: a pulsing whoosh. Call every frame. */
  whirlwind(x: number): void {
    this.sustain('whirl', x, (dest, ctx) => {
      const n = this.loopNoise(ctx, 'white');
      const bp = this.filter('bandpass', 700, 2.5);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 3.2;
      const lg = ctx.createGain();
      lg.gain.value = 450;
      lfo.connect(lg).connect(bp.frequency);
      const am = ctx.createGain();
      am.gain.value = 0.6;
      const lfo2 = ctx.createOscillator();
      lfo2.frequency.value = 3.2;
      const l2g = ctx.createGain();
      l2g.gain.value = 0.4;
      lfo2.connect(l2g).connect(am.gain);
      n.connect(bp).connect(am).connect(dest);
      return [n, lfo, lfo2];
    }, 0.9);
  }

  /** A wooden "tok" from a whirlwind hit, softer than a full bonk. */
  whirlHit(x: number): void {
    if (!this.gate('whirl-hit', 70)) return;
    const v = this.out(x, 0.3, 0.6, 0.15);
    if (!v) return;
    this.knock(v.o, v.t, 300, 0.7, 7);
    this.thump(v.o, v.t, 80, 0.1, 0.5);
  }

  /** The dogs snatched his weapon. */
  disarm(x: number): void {
    const v = this.out(x, 0.5, 0.7, 0.2);
    if (!v) return;
    this.knock(v.o, v.t, 330, 0.7, 6);
    this.knock(v.o, v.t + 0.09, 260, 0.5, 6);
    this.growl(x, 3, 0.5);
  }

  // =====================================================================
  // Garden hose
  // =====================================================================

  /** High pressure spray. Call every frame while the hose is on. */
  hose(x: number): void {
    this.sustain('hose', x, (dest, ctx) => {
      const n = this.loopNoise(ctx, 'white');
      const hp = this.filter('highpass', 700, 0.7);
      const bp = this.filter('peaking', 3200, 0.8);
      bp.gain.value = 6;
      const lp = this.filter('lowpass', 7500, 0.5);
      // Splatter: a slow random-ish flutter on the level.
      const am = ctx.createGain();
      am.gain.value = 0.75;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 11;
      const lg = ctx.createGain();
      lg.gain.value = 0.15;
      lfo.connect(lg).connect(am.gain);
      n.connect(hp).connect(bp).connect(lp).connect(am).connect(dest);
      // Water drumming on the grass.
      const c = this.loopNoise(ctx, 'crackle', 0.7);
      const cf = this.filter('bandpass', 1500, 1);
      const cg = ctx.createGain();
      cg.gain.value = 1.2;
      c.connect(cf).connect(cg).connect(dest);
      return [n, lfo, c];
    }, 0.35, 0.15);
  }

  /** The tap opening, a spit and a gush. */
  hoseStart(x: number): void {
    const v = this.out(x, 0.5, 0.6, 0.15);
    if (!v) return;
    this.burst(v.o, v.t, { f: 900, f1: 3500, q: 1.5, a: 0.05, d: 0.3, g: 0.9 });
    this.knock(v.o, v.t, 500, 0.3, 4);
  }

  // =====================================================================
  // Weather
  // =====================================================================

  private rainLevel = 0;

  /** Rain on the lawn, roofs and kennels. Call every frame while it rains; `level` is 0..1. */
  rain(level: number): void {
    if (level < 0.03) return;
    const gain = 0.08 + level * 0.3;
    const fresh = !this.loops.has('rain');
    this.sustain('rain', undefined, (dest, ctx) => {
      // The hiss of the shower.
      const n = this.loopNoise(ctx, 'white');
      const hp = this.filter('highpass', 500, 0.6);
      const lp = this.filter('lowpass', 6000, 0.5);
      const ng = ctx.createGain();
      ng.gain.value = 0.35;
      n.connect(hp).connect(lp).connect(ng).connect(dest);
      // Single drops pattering on leaves and kennel roofs.
      const c = this.loopNoise(ctx, 'crackle', 1.3);
      const cf = this.filter('bandpass', 2600, 0.7);
      const cg = ctx.createGain();
      cg.gain.value = 1.1;
      c.connect(cf).connect(cg).connect(dest);
      // The low roar of a real downpour.
      const b = this.loopNoise(ctx, 'brown');
      const bf = this.filter('lowpass', 320, 0.7);
      const bg = ctx.createGain();
      bg.gain.value = 0.5;
      b.connect(bf).connect(bg).connect(dest);
      return [n, c, b];
    }, gain, 0.25);
    const loop = this.loops.get('rain');
    if (loop && this.ctx && !fresh && Math.abs(level - this.rainLevel) > 0.02) {
      loop.out.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.5);
      this.rainLevel = level;
    } else if (fresh) {
      this.rainLevel = level;
    }
  }

  /** A thunderclap. `near` 0..1: close strikes crack hard, far ones only rumble. */
  thunder(x: number, near: number): void {
    const v = this.out(x, 5, 0.6 + 0.4 * near, 0.4, true);
    if (!v) return;
    const { o, t } = v;
    if (near > 0.45) {
      this.burst(o, t, { type: 'highpass', f: 1800, d: 0.15, g: 0.5 * near });
      this.burst(o, t, { buf: 'crackle', f: 900, q: 0.6, d: 0.5, g: 1.2 * near });
      this.thump(o, t, 38, 1.1, 0.7 * near, 2);
    }
    // The long rolling rumble, swelling a few times as it echoes off the houses.
    this.burst(o, t + 0.03, { buf: 'brown', type: 'lowpass', f: 260 + 300 * near, f1: 70, q: 0.7, a: 0.12, hold: 0.3, d: 3, g: 1.7 });
    for (let i = 0; i < 3; i++) {
      const at = t + 0.5 + i * 0.6 + Math.random() * 0.35;
      this.burst(o, at, { buf: 'brown', type: 'lowpass', f: 180 + Math.random() * 120, q: 0.8, a: 0.25, d: 1.1, g: 1.1 * (1 - i * 0.25) });
    }
  }

  // =====================================================================
  // Barbecue, food, first aid
  // =====================================================================

  /** Fat sizzling on the grill. Call every frame while it cooks. */
  grill(x: number): void {
    this.sustain('grill', x, (dest, ctx) => {
      const c = this.loopNoise(ctx, 'crackle');
      const hp = this.filter('highpass', 1800, 0.7);
      const g = ctx.createGain();
      g.gain.value = 1.4;
      const h = this.loopNoise(ctx, 'white');
      const hf = this.filter('bandpass', 6000, 0.8);
      const hg = ctx.createGain();
      hg.gain.value = 0.12;
      c.connect(hp).connect(g).connect(dest);
      h.connect(hf).connect(hg).connect(dest);
      return [c, h];
    }, 0.4, 0.1);
  }

  /** Grill flares up with a whoomp. */
  flare(x: number): void {
    if (!this.gate('flare', 300)) return;
    const v = this.out(x, 0.8, 0.6, 0.25);
    if (!v) return;
    this.burst(v.o, v.t, { buf: 'brown', type: 'lowpass', f: 300, f1: 1400, a: 0.08, d: 0.4, g: 1.2 });
    this.sizzleBurst(v.o, v.t + 0.05);
  }

  /** Chewing with his mouth open. */
  munch(x: number): void {
    if (!this.gate('munch', 280)) return;
    const v = this.out(x, 0.4, 0.45, 0.05);
    if (!v) return;
    this.grains(v.o, v.t, 0.18, 5, 1200, 3200, 0.7, 2);
    this.burst(v.o, v.t, { type: 'lowpass', f: 400, d: 0.08, g: 0.5 });
  }

  /** A big swallow. */
  gulp(x: number): void {
    if (!this.gate('gulp', 400)) return;
    const v = this.out(x, 0.3, 0.6, 0.05);
    if (!v) return;
    this.tone(v.o, v.t, { f: 380, f1: 140, d: 0.12, g: 0.6, type: 'sine' });
    this.burst(v.o, v.t, { type: 'lowpass', f: 500, d: 0.1, g: 0.6 });
  }

  /** Healing kicks in: a low swell, no twinkles. */
  heal(x: number): void {
    if (!this.gate('heal', 500)) return;
    const v = this.out(x, 0.8, 0.35, 0.35);
    if (!v) return;
    this.burst(v.o, v.t, { buf: 'brown', type: 'lowpass', f: 200, f1: 900, a: 0.35, d: 0.3, g: 0.9 });
    this.tone(v.o, v.t, { f: 110, f1: 165, a: 0.3, d: 0.35, g: 0.18, type: 'triangle' });
  }

  /** Something caught in his hands: first-aid kit, sausage. */
  catch(x: number): void {
    const v = this.out(x, 0.3, 0.55, 0.1);
    if (!v) return;
    this.burst(v.o, v.t, { f: 1000, q: 1, d: 0.05, g: 1 });
    this.thump(v.o, v.t, 110, 0.07, 0.5);
  }

  /** His wife throws open the window. */
  window(x: number): void {
    const v = this.out(x, 0.6, 0.5, 0.25);
    if (!v) return;
    this.creakInto(v.o, v.t, 0.35, 900);
    this.knock(v.o, v.t + 0.32, 420, 0.5, 6);
  }

  /** A bicycle bell: two bright dings. */
  bikeBell(x: number): void {
    if (!this.gate('bell', 600)) return;
    const v = this.out(x, 0.9, 0.3, 0.2);
    if (!v) return;
    for (const dt of [0, 0.17]) {
      this.tone(v.o, v.t + dt, { f: 2350, d: 0.4, g: 0.35, type: 'sine' });
      this.tone(v.o, v.t + dt, { f: 3710, d: 0.25, g: 0.14, type: 'sine' });
      this.tone(v.o, v.t + dt, { f: 5120, d: 0.12, g: 0.06, type: 'sine' });
    }
  }

  /** Neighbors on the street applauding. */
  applause(x: number): void {
    if (!this.gate('applause', 1500)) return;
    const v = this.out(x, 1.6, 0.35, 0.25);
    if (!v) return;
    this.grains(v.o, v.t, 1.4, 26, 1400, 4200, 0.45, 2);
  }

  /** A pizza box dropped on the lawn. */
  boxDrop(x: number): void {
    const v = this.out(x, 0.3, 0.6, 0.1);
    if (!v) return;
    this.burst(v.o, v.t, { f: 600, q: 1.2, d: 0.08, g: 1 });
    this.thump(v.o, v.t, 100, 0.08, 0.4);
  }

  // =====================================================================
  // Shed and cat
  // =====================================================================

  /** Stick-slip friction through wood resonances: a hinge or a straining plank. */
  private creakInto(o: AudioNode, t: number, dur: number, res: number): void {
    const base = 30 + Math.random() * 40;
    this.vocal(o, t, {
      type: 'sawtooth',
      pitch: [[0, base], [dur * 0.3, base * 2.2], [dur * 0.7, base * 1.3], [dur, base * 2.6]],
      formants: [
        { f: res, q: 16, g: 1.6 },
        { f: res * 2.1, q: 14, g: 0.9 },
        { f: res * 0.55, q: 10, g: 0.6 },
      ],
      a: 0.04,
      hold: dur * 0.5,
      d: dur * 0.5,
      g: 0.7,
    });
  }

  shedDoor(x: number, closing: boolean): void {
    const v = this.out(x, 0.8, 0.6, 0.3);
    if (!v) return;
    if (closing) {
      this.knock(v.o, v.t, 170, 0.9, 5);
      this.thump(v.o, v.t, 80, 0.15, 0.6);
    } else {
      this.creakInto(v.o, v.t, 0.6, 650 + Math.random() * 200);
    }
  }

  /** Rummaging: tools clanking against each other and the walls. */
  rummage(x: number): void {
    if (!this.gate('rummage', 140)) return;
    const v = this.out(x, 0.6, 0.45, 0.3);
    if (!v) return;
    if (Math.random() < 0.5) {
      const base = 350 + Math.random() * 500;
      for (const [m, d] of [[1, 0.4], [2.76, 0.25], [5.4, 0.15], [8.9, 0.1]] as const) {
        this.tone(v.o, v.t, { f: base * m, d, g: 0.14 / Math.sqrt(m) });
      }
    } else {
      this.knock(v.o, v.t, 200 + Math.random() * 300, 0.7, 7);
    }
  }

  /** The cat bolts out: a harsh yowl. */
  catYowl(x: number): void {
    if (!this.gate('yowl', 500)) return;
    const v = this.out(x, 0.9, 0.55, 0.3);
    if (!v) return;
    this.vocal(v.o, v.t, {
      pitch: [[0, 520], [0.2, 820], [0.6, 600]],
      formants: [
        { f: 900, f1: 700, q: 5, g: 1 },
        { f: 2600, f1: 1100, q: 7, g: 0.8 },
        { f: 3800, q: 8, g: 0.3 },
      ],
      noise: 0.25,
      drive: 10,
      vibrato: { rate: 7, depth: 50 },
      rough: { rate: 45, depth: 0.25 },
      a: 0.05,
      hold: 0.3,
      d: 0.35,
      g: 0.5,
    });
  }

  /** KSSSHH. */
  catHiss(x: number): void {
    if (!this.gate('hiss', 300)) return;
    const v = this.out(x, 0.7, 0.5, 0.15);
    if (!v) return;
    this.burst(v.o, v.t, { type: 'highpass', f: 2800, a: 0.03, hold: 0.25, d: 0.25, g: 0.9 });
    this.burst(v.o, v.t, { f: 5200, q: 2, a: 0.03, hold: 0.2, d: 0.25, g: 0.6 });
  }

  /** The scrum: claws, snarls, yowls. */
  catFight(x: number): void {
    if (!this.gate('catfight', 180)) return;
    const v = this.out(x, 0.5, 0.5, 0.15);
    if (!v) return;
    this.grains(v.o, v.t, 0.25, 8, 1500, 5000, 0.5, 2);
    this.burst(v.o, v.t, { type: 'lowpass', f: 600, d: 0.1, g: 0.5 });
    if (Math.random() < 0.35) this.catYowl(x);
    else if (Math.random() < 0.5) this.growl(x, 2, 0.35);
  }

  // =====================================================================
  // Kennels
  // =====================================================================

  /** A worn kennel groans. */
  creak(x: number): void {
    if (!this.gate('creak', 400)) return;
    const v = this.out(x, 1, 0.55, 0.3);
    if (!v) return;
    this.creakInto(v.o, v.t, 0.5 + Math.random() * 0.4, 380 + Math.random() * 200);
  }

  /** A plastic garden chair tipping over: a hollow clack, then a couple of rattling bounces. */
  chairTopple(x: number): void {
    if (!this.gate('chair', 250)) return;
    const v = this.out(x, 0.7, 0.6, 0.2);
    if (!v) return;
    const { o, t } = v;
    this.knock(o, t, 640 + Math.random() * 120, 0.8, 6);
    this.thump(o, t, 70, 0.12, 0.35);
    this.knock(o, t + 0.13, 880 + Math.random() * 100, 0.45, 5);
    this.knock(o, t + 0.21, 760, 0.25, 5);
    this.grains(o, t + 0.05, 0.3, 5, 900, 2600, 0.12);
  }

  /** A clump of flowers trodden flat: a soft leafy crunch. */
  flowerSquash(x: number): void {
    if (!this.gate('flower', 180)) return;
    const v = this.out(x, 0.3, 0.3, 0.05);
    if (!v) return;
    this.burst(v.o, v.t, { type: 'bandpass', f: 2400, q: 1.2, d: 0.09, g: 0.25 });
    this.grains(v.o, v.t, 0.12, 4, 1800, 4200, 0.08);
  }

  /** Hammer on nails: tok tok tok. */
  hammer(x: number, hits = 3): void {
    const v = this.out(x, hits * 0.18 + 0.3, 0.7, 0.25);
    if (!v) return;
    for (let i = 0; i < hits; i++) {
      const t = v.t + i * 0.17;
      this.knock(v.o, t, 520 + Math.random() * 60, 0.9, 8);
      this.tone(v.o, t, { f: 2900 + Math.random() * 300, d: 0.06, g: 0.06 });
    }
  }

  /** A new kennel lands. */
  kennelLand(x: number): void {
    const v = this.out(x, 0.8, 0.85, 0.3, true);
    if (!v) return;
    this.thump(v.o, v.t, 45, 0.4, 1, 5);
    this.knock(v.o, v.t, 190, 0.8, 5);
    this.grains(v.o, v.t, 0.3, 8, 400, 1600, 0.3);
  }

  /** KRAAAK... BOEM: the kennel gives way. */
  kennelCollapse(x: number): void {
    const v = this.out(x, 2, 1, 0.45, true);
    if (!v) return;
    const { o, t } = v;
    this.creakInto(o, t, 0.6, 320);
    // Planks snapping.
    for (let i = 0; i < 5; i++) {
      const at = t + 0.45 + i * (0.05 + Math.random() * 0.05);
      this.burst(o, at, { type: 'highpass', f: 1800, d: 0.025, g: 0.9 });
      this.knock(o, at, 250 + Math.random() * 300, 0.6, 5);
    }
    // The roof coming down.
    const boom = t + 0.75;
    this.thump(o, boom, 36, 0.6, 1.1, 7);
    this.burst(o, boom, { buf: 'brown', type: 'lowpass', f: 1500, f1: 150, d: 0.9, g: 1.2 });
    for (let i = 0; i < 9; i++) this.knock(o, boom + 0.05 + Math.random() * 0.7, 180 + Math.random() * 500, 0.35 * Math.random() + 0.15, 6);
  }

  // =====================================================================
  // Big moments and the shop
  // =====================================================================

  /** Frenzy: the whole pack snarls and lets loose. */
  frenzy(tier: number): void {
    const v = this.out(undefined, 1, 0.9, 0.3, true);
    if (v) {
      this.thump(v.o, v.t, 35, 0.6, 1, 6);
      this.burst(v.o, v.t, { buf: 'brown', type: 'lowpass', f: 300, f1: 1500, a: 0.25, d: 0.4, g: 0.9 });
    }
    this.growl(500, tier, 0.9);
    window.setTimeout(() => this.bark(700, tier, true), 180);
    window.setTimeout(() => this.bark(900, Math.max(0, tier - 1), false), 420);
  }

  /** A new breed arrives: deep snarl over a hit. */
  newBreed(tier: number): void {
    const v = this.out(undefined, 1.2, 0.9, 0.4, true);
    if (v) {
      this.thump(v.o, v.t, 32, 0.9, 1.1, 8);
      this.burst(v.o, v.t, { buf: 'crackle', type: 'highpass', f: 1000, a: 0.02, d: 0.7, g: 0.7 });
    }
    this.growl(300, tier, 1.1);
  }

  /** Bounty paid: a heap of bones clattering down. */
  bones(count = 14): void {
    const v = this.out(undefined, 1, 0.5, 0.25);
    if (!v) return;
    for (let i = 0; i < count; i++) {
      this.knock(v.o, v.t + 0.15 + Math.pow(Math.random(), 1.4) * 0.7, 900 + Math.random() * 900, 0.25 + Math.random() * 0.25, 12);
    }
  }

  /** Bought an upgrade: a heavy mechanical ka-chunk. */
  purchase(): void {
    if (!this.gate('buy', 60)) return;
    const v = this.out(undefined, 0.4, 0.6, 0.1, true);
    if (!v) return;
    this.burst(v.o, v.t, { type: 'highpass', f: 3000, d: 0.015, g: 0.6 });
    this.knock(v.o, v.t, 900, 0.5, 6);
    this.thump(v.o, v.t + 0.07, 60, 0.15, 0.8, 4);
    this.knock(v.o, v.t + 0.07, 260, 0.6, 5);
  }

  // =====================================================================
  // Sore spots and boss tricks
  // =====================================================================

  /** A sore spot lights up on the neighbor: a small rising ping so you look up. */
  soreSpotAppear(x: number): void {
    if (!this.gate('soreAppear', 200)) return;
    const v = this.out(x, 0.35, 0.35, 0.25, true);
    if (!v) return;
    this.tone(v.o, v.t, { f: 1250, f1: 1900, d: 0.16, g: 0.22, type: 'sine' });
    this.tone(v.o, v.t + 0.07, { f: 2500, d: 0.12, g: 0.1, type: 'sine' });
  }

  /** You clicked a sore spot: a juicy smack, higher with every hit in a row. */
  soreSpotHit(x: number, streak: number): void {
    const v = this.out(x, 0.6, 0.9, 0.2, true);
    if (!v) return;
    const { o, t } = v;
    const up = Math.pow(1.12, Math.min(6, streak));
    this.thump(o, t, 80, 0.16, 0.9, 5);
    this.burst(o, t, { type: 'highpass', f: 2200, d: 0.025, g: 0.9 });
    this.burst(o, t, { f: 1100, q: 1.4, d: 0.08, g: 0.7 });
    this.tone(o, t + 0.03, { f: 880 * up, d: 0.22, g: 0.18, type: 'triangle' });
    this.tone(o, t + 0.03, { f: 1320 * up, d: 0.18, g: 0.1, type: 'sine' });
  }

  /** A whack on the metal bin lid; `last` sends it flying with a bigger clang. */
  lidClang(x: number, last = false): void {
    const v = this.out(x, last ? 1.2 : 0.7, last ? 1 : 0.8, 0.35, true);
    if (!v) return;
    const { o, t } = v;
    this.burst(o, t, { type: 'highpass', f: 2500, d: 0.02, g: 0.8 });
    for (const [f, g] of [[523, 0.22], [1187, 0.14], [1873, 0.1], [2741, 0.06]] as const) {
      this.tone(o, t, { f: f * (last ? 0.9 : 1), d: last ? 0.9 : 0.5, g, type: 'sine' });
    }
    if (last) this.whoosh(x, 0.4, 0.4, 600, 1600);
  }

  /** A garden gnome smashed to bits. */
  gnomeSmash(x: number): void {
    if (!this.gate('gnome', 40)) return;
    const v = this.out(x, 0.6, 0.8, 0.2, true);
    if (!v) return;
    const { o, t } = v;
    this.burst(o, t, { type: 'highpass', f: 3000, d: 0.03, g: 0.9 });
    this.grains(o, t + 0.01, 0.3, 16, 2000, 6000, 0.35, 4);
    this.thump(o, t, 120, 0.08, 0.5, 2);
  }

  /** A gnome pops up out of the lawn. */
  gnomePop(x: number): void {
    if (!this.gate('gnomePop', 60)) return;
    const v = this.out(x, 0.25, 0.4, 0.1);
    if (!v) return;
    this.tone(v.o, v.t, { f: 300, f1: 700, d: 0.1, g: 0.3, type: 'sine' });
    this.burst(v.o, v.t, { type: 'lowpass', f: 500, d: 0.06, g: 0.4 });
  }

  /** An end boss stands up: a low brass stab and a drum hit. */
  bossIntro(): void {
    const v = this.out(undefined, 2, 0.9, 0.5, true);
    if (!v) return;
    const { o, t } = v;
    this.thump(o, t, 40, 0.9, 1.1, 8);
    for (const [f, dt] of [[98, 0], [147, 0], [196, 0.02], [92, 0.45], [138, 0.45], [185, 0.47]] as const) {
      this.tone(o, t + dt, { f, a: 0.03, d: 0.9, g: 0.12, type: 'sawtooth', drive: 3 });
    }
    this.thump(o, t + 0.45, 38, 0.9, 1, 8);
  }

  /** The boss clock runs out: a dull double gong. */
  timeUp(): void {
    const v = this.out(undefined, 1.6, 0.8, 0.4, true);
    if (!v) return;
    for (const dt of [0, 0.35]) {
      this.tone(v.o, v.t + dt, { f: 110, d: 1, g: 0.35, type: 'triangle' });
      this.tone(v.o, v.t + dt, { f: 233, d: 0.7, g: 0.15, type: 'sine' });
    }
  }

  /** The last seconds on the boss clock. */
  tick(urgent: boolean): void {
    const v = this.out(undefined, 0.1, 0.35, 0, true);
    if (!v) return;
    this.knock(v.o, v.t, urgent ? 1800 : 1300, 0.35, 8);
  }

  /** Can't afford it: a dull dead thunk. */
  deny(): void {
    if (!this.gate('deny', 120)) return;
    const v = this.out(undefined, 0.3, 0.45, 0);
    if (!v) return;
    this.tone(v.o, v.t, { type: 'square', f: 90, f1: 70, d: 0.14, g: 0.12 });
    this.burst(v.o, v.t, { type: 'lowpass', f: 300, d: 0.1, g: 0.6 });
  }

  /** Soft click for the sound button itself. */
  click(): void {
    const v = this.out(undefined, 0.1, 0.4, 0, true);
    if (!v) return;
    this.knock(v.o, v.t, 1400, 0.4, 6);
  }
}

/** The one sound engine for the whole game. */
export const sfx = new SoundEngine();
