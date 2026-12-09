import { Routes } from '@angular/router';
import { DashboardShell } from './shell';

export const DASHBOARD_ROUTES: Routes = [
  {
    path: '',
    component: DashboardShell,
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./overview/overview').then((m) => m.Overview), title: 'Dashboard · BookEase' },
      { path: 'services', loadComponent: () => import('./services/services').then((m) => m.ServicesPage), title: 'Services · BookEase' },
      { path: 'staff', loadComponent: () => import('./staff/staff').then((m) => m.StaffPage), title: 'Team · BookEase' },
      {
        path: 'settings',
        loadComponent: () => import('./settings/settings').then((m) => m.SettingsLayout),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'profile' },
          { path: 'profile', loadComponent: () => import('./settings/profile').then((m) => m.ProfileSettings), title: 'Business profile · BookEase' },
          { path: 'hours', loadComponent: () => import('./settings/hours').then((m) => m.HoursSettings), title: 'Opening hours · BookEase' },
        ],
      },
      // Built in later phases — shared "coming soon" screen.
      { path: 'calendar', loadComponent: () => import('./coming-soon/coming-soon').then((m) => m.ComingSoon), data: { feature: 'calendar', phase: 3 } },
      { path: 'bookings', loadComponent: () => import('./coming-soon/coming-soon').then((m) => m.ComingSoon), data: { feature: 'bookings', phase: 3 } },
      { path: 'clients', loadComponent: () => import('./coming-soon/coming-soon').then((m) => m.ComingSoon), data: { feature: 'clients', phase: 3 } },
      { path: 'payments', loadComponent: () => import('./coming-soon/coming-soon').then((m) => m.ComingSoon), data: { feature: 'payments', phase: 4 } },
    ],
  },
];
