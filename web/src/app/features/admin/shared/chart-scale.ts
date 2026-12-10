/** Axis ticks from 0 to a "nice" maximum ≥ max (steps of 1, 2, 2.5 or 5 × 10ⁿ; whole numbers for counts). */
export function niceTicks(max: number, count = 4, integer = true): number[] {
  const m = Number.isFinite(max) && max > 0 ? max : 0;
  if (m === 0) return [0, 1];
  const raw = m / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  let step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  if (integer) step = Math.max(1, Math.ceil(step));
  const top = Math.ceil(m / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(round(v));
  return ticks;
}

export interface Bar {
  x: number;
  y: number;
  width: number;
  height: number;
  value: number;
}

export interface BarLayoutOptions {
  width: number;
  height: number;
  /** Gap between bars as a fraction of each slot (0–0.9). */
  gap?: number;
  /** Height given to a non-zero value that would otherwise be invisible. */
  minHeight?: number;
}

/** Bars in a width × height box (SVG coordinates, y down), scaled so `axisMax` reaches the top. */
export function barLayout(values: readonly number[], axisMax: number, o: BarLayoutOptions): Bar[] {
  if (!values.length) return [];
  const slot = o.width / values.length;
  const gap = Math.min(0.9, Math.max(0, o.gap ?? 0.3));
  const width = slot * (1 - gap);
  const top = axisMax > 0 ? axisMax : 1;
  return values.map((raw, i) => {
    const value = Number.isFinite(raw) && raw > 0 ? raw : 0;
    let height = (Math.min(value, top) / top) * o.height;
    if (value > 0 && height < (o.minHeight ?? 0)) height = o.minHeight ?? 0;
    return { x: round(i * slot + (slot - width) / 2), y: round(o.height - height), width: round(width), height: round(height), value };
  });
}

/** Positions (0–100 %) of the axis ticks from the bottom, for HTML labels beside the SVG. */
export function tickPositions(ticks: readonly number[]): { value: number; pct: number }[] {
  const top = ticks.at(-1) || 1;
  return ticks.map((value) => ({ value, pct: round((value / top) * 100) }));
}

/** Indices to label on the x axis: first, last and evenly spaced ones between (at most `count`). */
export function labelIndices(length: number, count = 4): number[] {
  if (length <= 0) return [];
  if (length <= count) return Array.from({ length }, (_, i) => i);
  const out = new Set<number>();
  for (let k = 0; k < count; k++) out.add(Math.round((k * (length - 1)) / (count - 1)));
  return [...out];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-09" → "9 Nov" (a calendar date: no time-zone shift). */
export function shortDay(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return ymd;
  return `${parseInt(m[3], 10)} ${MONTHS[parseInt(m[2], 10) - 1] ?? ''}`.trim();
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
