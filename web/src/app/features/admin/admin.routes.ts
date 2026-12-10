import { Routes } from '@angular/router';
import { AdminShell } from './admin-shell';

/** Platform super-admin area (/admin). Guarded by authGuard + superAdminGuard in app.routes. */
export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminShell,
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./overview/admin-overview').then((m) => m.AdminOverview),
        title: 'Overview · BookEase Admin',
      },
      {
        path: 'businesses',
        loadComponent: () => import('./businesses/admin-businesses').then((m) => m.AdminBusinesses),
        title: 'Businesses · BookEase Admin',
      },
      {
        path: 'businesses/:id',
        loadComponent: () => import('./businesses/admin-business-detail').then((m) => m.AdminBusinessDetail),
        title: 'Business · BookEase Admin',
      },
      {
        path: 'subscriptions',
        loadComponent: () => import('./subscriptions/admin-subscriptions').then((m) => m.AdminSubscriptions),
        title: 'Subscriptions · BookEase Admin',
      },
      { path: '**', redirectTo: '' },
    ],
  },
];
