import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormGroup } from '@angular/forms';
import { ProblemDetails } from './models';

export interface ParsedProblem {
  status: number;
  title: string;
  detail: string | null;
  /** camelCase field name → first message. */
  fieldErrors: Record<string, string>;
  /** Machine-readable reason on some 409s: "slot_taken", "time_off", "outside_hours", "not_changeable". */
  code: string | null;
}

/** Normalise "Services[0].Price" / "Email" / "$.email" → "services[0].price" / "email". */
export function normaliseFieldKey(key: string): string {
  return key
    .replace(/^\$\.?/, '')
    .split('.')
    .map((part) => (part ? part.charAt(0).toLowerCase() + part.slice(1) : part))
    .join('.');
}

/** Turn any HTTP error into a readable message + field errors from ValidationProblemDetails. */
export function parseProblem(err: unknown): ParsedProblem {
  if (!(err instanceof HttpErrorResponse)) {
    return { status: 0, title: 'Something went wrong', detail: err instanceof Error ? err.message : null, fieldErrors: {}, code: null };
  }
  if (err.status === 0) {
    return { status: 0, title: 'Cannot reach the server', detail: 'Check your connection and try again.', fieldErrors: {}, code: null };
  }
  const body = (typeof err.error === 'object' && err.error ? err.error : {}) as ProblemDetails;
  const fieldErrors: Record<string, string> = {};
  for (const [key, messages] of Object.entries(body.errors ?? {})) {
    if (Array.isArray(messages) && messages.length) fieldErrors[normaliseFieldKey(key)] = messages[0];
  }
  const fallback =
    err.status === 401 ? 'Please sign in again' : err.status === 403 ? 'You do not have access to this' : err.status >= 500 ? 'Server error' : 'Request failed';
  return {
    status: err.status,
    title: body.title || fallback,
    detail: body.detail ?? (typeof err.error === 'string' && err.error.length < 300 ? err.error : null),
    fieldErrors,
    code: typeof body['code'] === 'string' ? (body['code'] as string) : null,
  };
}

/**
 * Put server field errors onto matching form controls (as `{ server: message }`).
 * Returns messages for keys that had no matching control, so callers can toast them.
 */
export function applyFieldErrors(form: FormGroup, fieldErrors: Record<string, string>): string[] {
  const unmatched: string[] = [];
  for (const [key, message] of Object.entries(fieldErrors)) {
    const control: AbstractControl | null = form.get(key);
    if (control) {
      control.setErrors({ ...(control.errors ?? {}), server: message });
      control.markAsTouched();
    } else {
      unmatched.push(message);
    }
  }
  return unmatched;
}

/** One-line message for toasts. */
export function problemMessage(p: ParsedProblem): string {
  const firstField = Object.values(p.fieldErrors)[0];
  return p.detail || firstField || p.title;
}
