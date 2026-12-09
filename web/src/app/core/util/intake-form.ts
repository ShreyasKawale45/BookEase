import { AbstractControl, FormControl, FormGroup, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { FieldDef } from '../../themes/types';

export type IntakeValue = string | number | boolean | null;
export type IntakeGroup = FormGroup<Record<string, FormControl<IntakeValue>>>;

const PHONE = /^\+?[0-9][0-9 \-]{6,18}$/;

/** Scale fields default to 1–10. */
export function scaleBounds(f: FieldDef): { min: number; max: number } {
  return { min: f.min ?? 1, max: f.max ?? 10 };
}

function oneOf(options: string[]): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null =>
    c.value === null || c.value === '' || options.includes(c.value as string) ? null : { oneOf: true };
}

/** Validators for one intake field, from its FieldDef. */
export function intakeValidators(f: FieldDef): ValidatorFn[] {
  const v: ValidatorFn[] = [];
  if (f.required) v.push(f.type === 'boolean' ? Validators.requiredTrue : Validators.required);
  switch (f.type) {
    case 'number':
      if (f.min !== undefined) v.push(Validators.min(f.min));
      if (f.max !== undefined) v.push(Validators.max(f.max));
      break;
    case 'scale': {
      const { min, max } = scaleBounds(f);
      v.push(Validators.min(min), Validators.max(max));
      break;
    }
    case 'select':
      if (f.options?.length) v.push(oneOf(f.options));
      break;
    case 'phone':
      v.push(Validators.pattern(PHONE));
      break;
    case 'text':
      v.push(Validators.maxLength(200));
      break;
    case 'textarea':
      v.push(Validators.maxLength(1000));
      break;
  }
  return v;
}

function initialValue(f: FieldDef, prefill?: Record<string, unknown> | null): IntakeValue {
  const p = prefill?.[f.key];
  if (p !== undefined && p !== null) return p as IntakeValue;
  return f.type === 'boolean' ? false : f.type === 'number' || f.type === 'scale' ? null : '';
}

/** Reactive form group for a trade's intake fields (keyed by FieldDef.key). */
export function buildIntakeGroup(fields: FieldDef[], prefill?: Record<string, unknown> | null): IntakeGroup {
  const controls: Record<string, FormControl<IntakeValue>> = {};
  for (const f of fields) {
    controls[f.key] = new FormControl<IntakeValue>(initialValue(f, prefill), { validators: intakeValidators(f) });
  }
  return new FormGroup(controls);
}

/** Answers to send as `intake`: trimmed, numbers as numbers, empty answers dropped (unticked booleans too). */
export function intakeValue(group: IntakeGroup, fields: FieldDef[]): Record<string, IntakeValue> {
  const out: Record<string, IntakeValue> = {};
  for (const f of fields) {
    const raw = group.controls[f.key]?.value;
    if (raw === null || raw === undefined) continue;
    if (typeof raw === 'string') {
      const t = raw.trim();
      if (!t) continue;
      out[f.key] = f.type === 'number' || f.type === 'scale' ? Number(t) : t;
    } else if (typeof raw === 'boolean') {
      if (raw) out[f.key] = true;
    } else {
      out[f.key] = raw;
    }
  }
  return out;
}
