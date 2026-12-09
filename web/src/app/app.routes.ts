import { Routes } from '@angular/router';
import { authGuard, businessGuard, guestGuard, noBusinessGuard } from './core/auth/guards';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/marketing/home').then((m) => m.MarketingHome),
    title: 'BookEase — Appointments for every trade',
  },
  {
    path: 'auth',
    canActivate: [guestGuard],
    loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },
  {
    path: 'onboarding',
    canActivate: [authGuard, noBusinessGuard],
    loadComponent: () => import('./features/onboarding/onboarding').then((m) => m.Onboarding),
    title: 'Set up your business · BookEase',
  },
  {
    path: 'app',
    canActivate: [authGuard, businessGuard],
    loadChildren: () => import('./features/dashboard/dashboard.routes').then((m) => m.DASHBOARD_ROUTES),
  },
  { path: '**', redirectTo: '' },
];
