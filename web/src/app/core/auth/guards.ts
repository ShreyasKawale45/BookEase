import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Signed-in users only. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  return auth.isAuthenticated() ? true : inject(Router).createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
};

/** Signed-in users who already own/belong to a business (dashboard). */
export const businessGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.business() ? true : inject(Router).createUrlTree(['/onboarding']);
};

/** Onboarding is only for users without a business yet. */
export const noBusinessGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.business() ? inject(Router).createUrlTree(['/app']) : true;
};

/** Login/register pages: bounce signed-in users to where they belong. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isAuthenticated() ? inject(Router).createUrlTree([auth.homeUrl()]) : true;
};
