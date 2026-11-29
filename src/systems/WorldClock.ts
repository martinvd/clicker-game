import { DEBUG } from '../debug';
import type { EventBus } from '../core/EventBus';

export type Weather = 'clear' | 'cloudy' | 'rain' | 'storm';

/** Real seconds per game hour in daylight. Nights pass twice as fast. */
const SECONDS_PER_HOUR = 25;
const START_HOUR = 7.5;

/** How cloudy, wet and stormy each kind of weather is once it has fully rolled in. */
const LEVELS: Record<Weather, { cloud: number; rain: number; storm: number }> = {
  clear: { cloud: 0, rain: 0, storm: 0 },
  cloudy: { cloud: 0.7, rain: 0, storm: 0 },
  rain: { cloud: 1, rain: 0.75, storm: 0 },
  storm: { cloud: 1, rain: 1, storm: 1 },
};

/** How long each kind of weather lasts, in real seconds. */
const DURATION_S: Record<Weather, [number, number]> = {
  clear: [70, 140],
  cloudy: [25, 45],
  rain: [40, 70],
  storm: [30, 45],
};

function nextWeather(w: Weather): Weather {
  switch (w) {
    case 'clear':
      return 'cloudy';
    case 'cloudy':
      return Math.random() < 0.6 ? 'rain' : 'clear';
    case 'rain':
      return Math.random() < 0.35 ? 'storm' : 'cloudy';
    case 'storm':
      return 'rain';
  }
}

const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);
const approach = (v: number, target: number, rate: number) => v + Math.max(-rate, Math.min(rate, target - v));

/** Smooth 0..1 ramp from a to b. */
export function ramp(x: number, a: number, b: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * The time of day and the weather. Pure state: the battle scene draws it (see Atmosphere)
 * and the neighbor reads `hoseFactor`, because a hose does little to dogs that are already soaked.
 */
export class WorldClock {
  /** Hour of the day, 0..24. */
  hour: number;
  weather: Weather;
  /** Current levels, easing toward the weather's targets so a shower rolls in and out. */
  cloud = 0;
  rain = 0;
  storm = 0;
  /** How wet the lawn is: soaks up during rain and dries slowly afterwards. */
  wetness = 0;
  /**
   * Wind, -1..1. Negative blows to the left, from his yard over ours, which is where it mostly comes from.
   * Gusty, and stronger the worse the weather.
   */
  wind = -0.15;

  private windTime = Math.random() * 1000;

  private weatherLeft: number;
  private lastStep = -1;
  private lastWeather: Weather;

  private readonly events: EventBus;

  constructor(events: EventBus) {
    this.events = events;
    this.hour = DEBUG.hour !== null && Number.isFinite(DEBUG.hour) ? ((DEBUG.hour % 24) + 24) % 24 : START_HOUR;
    const forced = DEBUG.weather as Weather | null;
    this.weather = forced && forced in LEVELS ? forced : 'clear';
    // The first spell of sunshine is a bit shorter, so a shower comes along fairly soon.
    this.weatherLeft = this.weather === 'clear' ? 60 + Math.random() * 30 : between(DURATION_S[this.weather]);
    const l = LEVELS[this.weather];
    this.cloud = l.cloud;
    this.rain = l.rain;
    this.storm = l.storm;
    this.wetness = l.rain;
    this.lastWeather = this.weather;
  }

  /** 1 in the dead of night, 0 in daylight. */
  get night(): number {
    const h = this.hour;
    return h < 12 ? 1 - ramp(h, 5, 7) : ramp(h, 19.5, 21.5);
  }

  /** How strong the neighbor's hose is right now: wet dogs barely notice it. */
  get hoseFactor(): number {
    return 1 - 0.5 * this.rain;
  }

  update(realMs: number): void {
    const s = (realMs / 1000) * DEBUG.speed;
    const fast = this.hour >= 22 || this.hour < 5 ? 2 : 1;
    this.hour = (this.hour + (s * fast) / SECONDS_PER_HOUR) % 24;

    this.weatherLeft -= s;
    if (this.weatherLeft <= 0) {
      this.weather = nextWeather(this.weather);
      this.weatherLeft = between(DURATION_S[this.weather]);
    }
    const target = LEVELS[this.weather];
    this.cloud = approach(this.cloud, target.cloud, s / 8);
    this.rain = approach(this.rain, target.rain, s / 7);
    this.storm = approach(this.storm, target.storm, s / 5);
    this.wetness = approach(this.wetness, this.rain, this.rain > this.wetness ? s / 10 : s / 45);
    this.updateWind(s);

    // Tell the HUD every ten game minutes, and right away when the weather turns.
    const step = Math.floor(this.hour * 6);
    if (step !== this.lastStep || this.weather !== this.lastWeather) {
      const turned = this.weather !== this.lastWeather;
      this.lastStep = step;
      this.lastWeather = this.weather;
      this.events.emit('world:changed', { hour: this.hour, weather: this.weather });
      if (turned) this.announce();
    }
  }

  private updateWind(s: number): void {
    const t = (this.windTime += s);
    // From the right, over his yard into ours; now and then it drops away for a while.
    const dir = Math.max(-1, Math.min(1, -0.8 + 0.4 * Math.sin(t / 19 + 2) + 0.45 * Math.sin(t / 61)));
    const gust = 0.7 + 0.3 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1);
    // Calm-ish in sunshine, blowing hard in a storm.
    const strength = 0.18 + 0.17 * this.cloud + 0.2 * this.rain + 0.35 * this.storm;
    const target = strength * dir * gust;
    this.wind = approach(this.wind, target, s / 2);
  }

  private announce(): void {
    if (this.weather === 'rain' && this.rain < 0.3) {
      this.events.emit('banner', { title: 'HET GAAT REGENEN', subtitle: 'Natte honden: de tuinslang doet minder', color: 0x6db8ff });
    } else if (this.weather === 'storm') {
      this.events.emit('banner', { title: 'ONWEER!', subtitle: 'Bliksem boven de straat', color: 0xc9b8ff });
    }
  }
}
