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
      { path: 'calendar', loadComponent: () => import('./calendar/calendar-page').then((m) => m.CalendarPage), title: 'Calendar · BookEase' },
      { path: 'bookings', loadComponent: () => import('./bookings/bookings-page').then((m) => m.BookingsPage), title: 'Bookings · BookEase' },
      { path: 'clients', loadComponent: () => import('./clients/clients-page').then((m) => m.ClientsPage), title: 'Clients · BookEase' },
      { path: 'clients/:id', loadComponent: () => import('./clients/client-profile').then((m) => m.ClientProfile), title: 'Client · BookEase' },
      // Built in later phases — shared "coming soon" screen.
      { path: 'payments', loadComponent: () => import('./coming-soon/coming-soon').then((m) => m.ComingSoon), data: { feature: 'payments', phase: 4 } },
    ],
  },
];
