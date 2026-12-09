import { Routes } from '@angular/router';
import { AuthLayout } from './auth-layout';

export const AUTH_ROUTES: Routes = [
  {
    path: '',
    component: AuthLayout,
    children: [
      { path: 'login', loadComponent: () => import('./login').then((m) => m.Login), title: 'Log in · BookEase' },
      { path: 'register', loadComponent: () => import('./register').then((m) => m.Register), title: 'Create account · BookEase' },
      { path: '', pathMatch: 'full', redirectTo: 'login' },
    ],
  },
];
