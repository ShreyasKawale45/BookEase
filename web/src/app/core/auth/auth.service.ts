import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, firstValueFrom, of, shareReplay, tap } from 'rxjs';
import { AuthApi } from '../api/api';
import { AuthResponse, BusinessSummaryDto, LoginRequest, MeDto, RegisterRequest } from '../api/models';

/**
 * Session state. The access token lives in memory only (never localStorage);
 * the refresh token is an HttpOnly cookie managed by the API.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);

  private readonly _accessToken = signal<string | null>(null);
  private readonly _expiresAt = signal<number | null>(null);
  private readonly _user = signal<MeDto | null>(null);

  readonly accessToken = this._accessToken.asReadonly();
  readonly user = this._user.asReadonly();
  readonly business = computed<BusinessSummaryDto | null>(() => this._user()?.business ?? null);
  readonly isAuthenticated = computed(() => this._user() !== null && this._accessToken() !== null);
  /** "Meera Iyer" → "Meera"; keeps an honorific with the next word: "Dr. Shah" → "Dr. Shah". */
  readonly firstName = computed(() => {
    const parts = (this._user()?.fullName ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length > 1 && /^(dr|mr|mrs|ms|miss|prof)\.?$/i.test(parts[0])) return `${parts[0]} ${parts[1]}`;
    return parts[0] ?? '';
  });

  private refreshInFlight: Observable<AuthResponse | null> | null = null;

  /** Called once on app start: restore the session from the refresh cookie (401 = signed out). */
  init(): Promise<unknown> {
    return firstValueFrom(this.refresh());
  }

  register(body: RegisterRequest): Observable<AuthResponse> {
    return this.api.register(body).pipe(tap((r) => this.setSession(r)));
  }

  login(body: LoginRequest): Observable<AuthResponse> {
    return this.api.login(body).pipe(tap((r) => this.setSession(r)));
  }

  /** Exchange the refresh cookie for a new access token. Concurrent callers share one request. */
  refresh(): Observable<AuthResponse | null> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.api.refresh().pipe(
        tap((r) => this.setSession(r)),
        catchError(() => {
          this.clear();
          return of(null);
        }),
        finalize(() => (this.refreshInFlight = null)),
        shareReplay(1),
      );
    }
    return this.refreshInFlight;
  }

  logout(): void {
    this.api
      .logout()
      .pipe(catchError(() => of(undefined)))
      .subscribe(() => {
        this.clear();
        void this.router.navigateByUrl('/auth/login');
      });
  }

  setSession(r: AuthResponse): void {
    this._accessToken.set(r.accessToken);
    this._expiresAt.set(Date.parse(r.expiresAt) || null);
    this._user.set(r.user);
  }

  /** Update the cached business summary after settings change (name, city…). */
  patchBusiness(patch: Partial<BusinessSummaryDto>): void {
    const u = this._user();
    if (u?.business) this._user.set({ ...u, business: { ...u.business, ...patch } });
  }

  clear(): void {
    this._accessToken.set(null);
    this._expiresAt.set(null);
    this._user.set(null);
  }

  /** Where to send a signed-in user by default. */
  homeUrl(): string {
    return this.business() ? '/app' : '/onboarding';
  }

  /** True if the token is missing or expires within 30 s. */
  tokenExpiringSoon(): boolean {
    const exp = this._expiresAt();
    return !exp || exp - Date.now() < 30_000;
  }

}
