import { Routes } from '@angular/router';
import { PublicShell } from './public-shell';

/** /b/:slug — anonymous customer pages for one business. */
export const PUBLIC_BUSINESS_ROUTES: Routes = [
  {
    path: '',
    component: PublicShell,
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./business-home').then((m) => m.BusinessHome) },
      { path: 'book', loadComponent: () => import('./booking/booking-wizard').then((m) => m.BookingWizard) },
    ],
  },
];
