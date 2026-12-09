import { FieldDef } from '../../themes/types';

export interface LabelledAnswer {
  key: string;
  label: string;
  /** Display text ("Yes"/"No" for booleans, "7 / 10" for scales). */
  value: string;
  /** Matched a field in the trade theme. */
  known: boolean;
}

/** "petName" / "pet_name" → "Pet name". */
export function humanizeKey(key: string): string {
  const words = key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

function display(value: unknown, field?: FieldDef): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (field?.type === 'scale' && typeof value === 'number') return `${value} / ${field.max ?? 10}`;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value).trim();
}

/**
 * Intake/custom-field answers labelled with the theme's FieldDefs (in the theme's order),
 * followed by unknown keys with humanised labels. Empty answers are skipped.
 */
export function labelAnswers(answers: Record<string, unknown> | null | undefined, fields: FieldDef[]): LabelledAnswer[] {
  if (!answers) return [];
  const out: LabelledAnswer[] = [];
  const seen = new Set<string>();
  for (const f of fields) {
    seen.add(f.key);
    const v = display(answers[f.key], f);
    if (v) out.push({ key: f.key, label: f.label, value: v, known: true });
  }
  for (const [key, raw] of Object.entries(answers)) {
    if (seen.has(key)) continue;
    const v = display(raw);
    if (v) out.push({ key, label: humanizeKey(key), value: v, known: false });
  }
  return out;
}
