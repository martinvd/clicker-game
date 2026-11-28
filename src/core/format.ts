/** Dutch short scale: duizend, miljoen, miljard, biljoen, ... */
const SUFFIXES = ['', 'K', 'M', 'Mld', 'Bln', 'Bld', 'Trl', 'Trd', 'Qn', 'Qd', 'Sx', 'Sd'];

/** 950 -> "950", 12_340 -> "12,3K", 4_500_000 -> "4,50M" (Dutch decimal comma). */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '∞';
  const abs = Math.abs(value);
  if (abs < 1000) return Math.floor(value).toString();
  const tier = Math.min(SUFFIXES.length - 1, Math.floor(Math.log10(abs) / 3));
  const scaled = value / Math.pow(1000, tier);
  const digits = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2;
  return `${scaled.toFixed(digits).replace('.', ',')}${SUFFIXES[tier]}`;
}
