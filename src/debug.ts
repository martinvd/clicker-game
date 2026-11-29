/**
 * URL flags for testing and tuning. None of these are needed to play.
 *   ?reset      wipe the save and start fresh
 *   ?speed=4    run the battle simulation 4x faster
 *   ?nofx       skip the bloom and vignette camera filters (for slow GPUs)
 *   ?maxtex=1   limit WebGL texture units (works around buggy software renderers)
 *   ?hour=19    start the day at this hour (0..24)
 *   ?weather=storm  start with this weather: clear, cloudy, rain or storm
 */
const params = new URLSearchParams(location.search);

export const DEBUG = {
  reset: params.has('reset'),
  speed: Math.max(0.1, Number(params.get('speed')) || 1),
  noFx: params.has('nofx'),
  maxTextures: Number(params.get('maxtex')) || -1,
  hour: params.has('hour') ? Number(params.get('hour')) : null,
  weather: params.get('weather'),
} as const;

/** In dev builds, put handy objects on window.kennel for poking at from the console. */
export function exposeForDev(key: string, value: unknown): void {
  if (!import.meta.env.DEV) return;
  const w = window as unknown as { kennel?: Record<string, unknown> };
  (w.kennel ??= {})[key] = value;
}
