import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap, throwError } from 'rxjs';
import { PublicApi } from '../../core/api/api';
import { PublicBusinessDto, PublicServiceDto, PublicStaffDto } from '../../core/api/models';
import { parseProblem } from '../../core/api/problem';
import { parseThemeOverrides } from '../../core/theme/theme-overrides';
import { ThemeService } from '../../core/theme/theme.service';
import { getTheme } from '../../themes/registry';

export type LoadState = 'idle' | 'loading' | 'ready' | 'notFound' | 'error';

/** Staff who can perform a service. An empty staffIds list means anyone on the team. */
export function staffForService(service: PublicServiceDto | null | undefined, staff: PublicStaffDto[]): PublicStaffDto[] {
  if (!service) return staff;
  return service.staffIds.length ? staff.filter((s) => service.staffIds.includes(s.id)) : staff;
}

/**
 * The public business being viewed (by slug). Cached so business home → booking wizard does not
 * refetch, and applies the trade theme (+ owner colour overrides) to the page.
 */
@Injectable({ providedIn: 'root' })
export class PublicBusinessService {
  private readonly api = inject(PublicApi);
  private readonly themeService = inject(ThemeService);
  private readonly cache = new Map<string, Observable<PublicBusinessDto>>();

  private readonly _business = signal<PublicBusinessDto | null>(null);
  private readonly _state = signal<LoadState>('idle');
  private readonly _error = signal<string | null>(null);

  readonly business = this._business.asReadonly();
  readonly state = this._state.asReadonly();
  readonly error = this._error.asReadonly();
  readonly theme = computed(() => getTheme(this._business()?.trade));

  /** Load (or reuse) a business, apply its theme, and expose it via `business`. */
  load(slug: string): Observable<PublicBusinessDto | null> {
    const key = slug.toLowerCase();
    const current = this._business();
    if (current && current.slug.toLowerCase() === key) {
      this.applyTheme(current);
      this._state.set('ready');
      return of(current);
    }
    this._state.set('loading');
    this._error.set(null);
    return this.fetch(key).pipe(
      tap((b) => {
        this._business.set(b);
        this._state.set('ready');
        this.applyTheme(b);
      }),
      catchError((err: unknown) => {
        const p = parseProblem(err);
        this._state.set(p.status === 404 ? 'notFound' : 'error');
        this._error.set(p.detail || p.title);
        return of(null);
      }),
    );
  }

  /** Fetch without touching page state (e.g. the manage page loading hours for rescheduling). */
  fetch(slug: string): Observable<PublicBusinessDto> {
    const key = slug.toLowerCase();
    let req = this.cache.get(key);
    if (!req) {
      req = this.api.business(key).pipe(
        shareReplay({ bufferSize: 1, refCount: false }),
        catchError((err) => {
          this.cache.delete(key);
          return throwError(() => err);
        }),
      );
      this.cache.set(key, req);
    }
    return req.pipe(map((b) => b));
  }

  applyTheme(b: Pick<PublicBusinessDto, 'trade' | 'themeOverrides'>): void {
    this.themeService.apply(b.trade, undefined, parseThemeOverrides(b.themeOverrides));
  }
}
