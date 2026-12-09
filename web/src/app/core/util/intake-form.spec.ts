import { describe, expect, it } from 'vitest';
import { FieldDef } from '../../themes/types';
import { buildIntakeGroup, intakeValue } from './intake-form';

const fields: FieldDef[] = [
  { key: 'petName', label: "Pet's name", type: 'text', required: true },
  { key: 'species', label: 'Species', type: 'select', required: true, options: ['Dog', 'Cat'] },
  { key: 'weightKg', label: 'Weight', type: 'number', min: 0, max: 120 },
  { key: 'painLevel', label: 'Pain', type: 'scale', min: 1, max: 10 },
  { key: 'patchTestDone', label: 'Patch test', type: 'boolean' },
  { key: 'consent', label: 'Consent', type: 'boolean', required: true },
  { key: 'parentPhone', label: 'Parent phone', type: 'phone' },
];

describe('intake form builder', () => {
  it('creates one control per field with sensible defaults', () => {
    const g = buildIntakeGroup(fields);
    expect(Object.keys(g.controls)).toEqual(fields.map((f) => f.key));
    expect(g.controls['patchTestDone'].value).toBe(false);
    expect(g.controls['weightKg'].value).toBeNull();
    expect(g.controls['petName'].value).toBe('');
  });

  it('applies required, min/max, select and phone rules', () => {
    const g = buildIntakeGroup(fields);
    expect(g.controls['petName'].hasError('required')).toBe(true);
    expect(g.controls['consent'].hasError('required')).toBe(true);

    g.controls['species'].setValue('Hamster');
    expect(g.controls['species'].hasError('oneOf')).toBe(true);
    g.controls['species'].setValue('Dog');
    expect(g.controls['species'].valid).toBe(true);

    g.controls['weightKg'].setValue(150);
    expect(g.controls['weightKg'].hasError('max')).toBe(true);
    g.controls['painLevel'].setValue(0);
    expect(g.controls['painLevel'].hasError('min')).toBe(true);

    g.controls['parentPhone'].setValue('abc');
    expect(g.controls['parentPhone'].hasError('pattern')).toBe(true);
  });

  it('is valid once required answers are given and serialises compactly', () => {
    const g = buildIntakeGroup(fields, { petName: 'Bruno' });
    g.patchValue({ species: 'Dog', weightKg: 32, consent: true, painLevel: '4' as unknown as number });
    expect(g.valid).toBe(true);
    expect(intakeValue(g, fields)).toEqual({ petName: 'Bruno', species: 'Dog', weightKg: 32, painLevel: 4, consent: true });
  });
});
