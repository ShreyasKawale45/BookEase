import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Signed-in users only. The session is normally restored at startup; when the app was opened on a
 * public booking page (no restore there) it is restored here on first need.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth
    .ensureSession()
    .pipe(map((ok) => (ok ? true : router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } }))));
};

/** Signed-in users who already own/belong to a business (dashboard). */
export const businessGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.business() ? true : inject(Router).createUrlTree([auth.homeUrl()]);
};

/** Onboarding is only for users without a business yet (not the platform admin). */
export const noBusinessGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.business() || auth.isSuperAdmin() ? inject(Router).createUrlTree([auth.homeUrl()]) : true;
};

/** Platform admin area (SuperAdmin role). Run after authGuard. */
export const superAdminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isSuperAdmin() ? true : inject(Router).createUrlTree([auth.homeUrl()]);
};

/** Login/register pages: bounce signed-in users to where they belong. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.ensureSession().pipe(map((ok) => (ok ? router.createUrlTree([auth.homeUrl()]) : true)));
};
