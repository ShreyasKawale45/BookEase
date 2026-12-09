import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { isPublicApi } from './public-routes';

const API_PREFIX = `${environment.apiBaseUrl}/api/`;
/** Endpoints that must never trigger the refresh-and-retry loop. */
const AUTH_ENDPOINTS = ['/api/auth/login', '/api/auth/register', '/api/auth/refresh', '/api/auth/logout'];

function withAuth(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return req.clone({
    withCredentials: true,
    setHeaders: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

/**
 * Adds the Bearer token + credentials to API calls. On 401 it refreshes once (cookie) and retries;
 * if that fails the session is cleared and the user is sent to login. Public (/api/public/*) calls pass through.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_PREFIX)) return next(req);
  // Anonymous customer endpoints: no token, no cookies, never refresh or redirect to login.
  if (isPublicApi(req.url)) return next(req);

  const auth = inject(AuthService);
  const router = inject(Router);
  const isAuthCall = AUTH_ENDPOINTS.some((p) => req.url.includes(p));

  return next(withAuth(req, auth.accessToken())).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401 || isAuthCall) {
        return throwError(() => err);
      }
      return auth.refresh().pipe(
        switchMap((session) => {
          if (!session) {
            void router.navigate(['/auth/login'], { queryParams: { returnUrl: router.url } });
            return throwError(() => err);
          }
          return next(withAuth(req, session.accessToken));
        }),
      );
    }),
  );
};
