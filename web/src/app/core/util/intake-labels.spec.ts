import { describe, expect, it } from 'vitest';
import { FieldDef } from '../../themes/types';
import { humanizeKey, labelAnswers } from './intake-labels';

const FIELDS: FieldDef[] = [
  { key: 'chiefComplaint', label: 'Chief complaint', type: 'textarea' },
  { key: 'painLevel', label: 'Pain level (1–10)', type: 'scale', min: 1, max: 10 },
  { key: 'firstVisit', label: 'First visit?', type: 'boolean' },
];

describe('intake labels', () => {
  it('uses theme labels in theme order, then unknown keys humanised', () => {
    const rows = labelAnswers({ vehicle_reg: 'MH01AB1234', painLevel: 6, chiefComplaint: 'Knee pain', firstVisit: false }, FIELDS);
    expect(rows).toEqual([
      { key: 'chiefComplaint', label: 'Chief complaint', value: 'Knee pain', known: true },
      { key: 'painLevel', label: 'Pain level (1–10)', value: '6 / 10', known: true },
      { key: 'firstVisit', label: 'First visit?', value: 'No', known: true },
      { key: 'vehicle_reg', label: 'Vehicle reg', value: 'MH01AB1234', known: false },
    ]);
  });

  it('skips empty answers and handles null input', () => {
    expect(labelAnswers({ chiefComplaint: '  ', painLevel: null }, FIELDS)).toEqual([]);
    expect(labelAnswers(null, FIELDS)).toEqual([]);
  });

  it('humanises keys', () => {
    expect(humanizeKey('weightKg')).toBe('Weight kg');
    expect(humanizeKey('pet-name')).toBe('Pet name');
  });
});
