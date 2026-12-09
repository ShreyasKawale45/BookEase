import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup } from '@angular/forms';
import { applyFieldErrors, normaliseFieldKey, parseProblem } from './problem';

describe('ProblemDetails helpers', () => {
  it('normalises PascalCase field keys', () => {
    expect(normaliseFieldKey('Email')).toBe('email');
    expect(normaliseFieldKey('Services[0].Price')).toBe('services[0].price');
  });

  it('parses ValidationProblemDetails', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: { title: 'One or more validation errors occurred.', errors: { Slug: ['Slug is taken'], Name: ['Required'] } },
    });
    const p = parseProblem(err);
    expect(p.status).toBe(400);
    expect(p.fieldErrors).toEqual({ slug: 'Slug is taken', name: 'Required' });
  });

  it('applies field errors to matching controls and returns the rest', () => {
    const form = new FormGroup({ slug: new FormControl('x') });
    const rest = applyFieldErrors(form, { slug: 'Slug is taken', other: 'Nope' });
    expect(form.controls.slug.errors).toEqual({ server: 'Slug is taken' });
    expect(rest).toEqual(['Nope']);
  });
});
