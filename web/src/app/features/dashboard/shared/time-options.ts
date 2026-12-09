import { minutesToHhmm } from '../../../core/util/zoned-time';

/** "HH:mm" options every `step` minutes between `from` and `to` (inclusive), plus `ensure` if off-grid. */
export function timeOptions(step = 15, from = 6 * 60, to = 22 * 60 + 45, ensure?: string | null): string[] {
  const out: string[] = [];
  for (let m = from; m <= to; m += step) out.push(minutesToHhmm(m));
  if (ensure && !out.includes(ensure)) {
    out.push(ensure);
    out.sort();
  }
  return out;
}
