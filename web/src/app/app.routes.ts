import { Routes } from '@angular/router';
import { authGuard, businessGuard, guestGuard, noBusinessGuard, superAdminGuard } from './core/auth/guards';
import { DEFAULT_DEMO_TRADE, demoTitle, knownTradeGuard } from './features/marketing/demo-route';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/marketing/home').then((m) => m.MarketingHome),
    title: 'BookEase — Appointments for every trade',
  },
  {
    path: 'pricing',
    loadComponent: () => import('./features/marketing/pricing').then((m) => m.Pricing),
    title: 'Pricing · BookEase',
  },
  { path: 'demo', pathMatch: 'full', redirectTo: `demo/${DEFAULT_DEMO_TRADE}` },
  {
    path: 'demo/:trade',
    canActivate: [knownTradeGuard],
    loadComponent: () => import('./features/marketing/demo').then((m) => m.TradeDemo),
    title: demoTitle,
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
  {
    path: 'admin',
    canActivate: [authGuard, superAdminGuard],
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  // Public customer pages (anonymous; theme comes from the business's trade).
  {
    path: 'b/:slug',
    loadChildren: () => import('./features/public/public.routes').then((m) => m.PUBLIC_BUSINESS_ROUTES),
  },
  {
    path: 'booking/:ref',
    loadComponent: () => import('./features/public/manage/booking-manage').then((m) => m.BookingManage),
    title: 'Your booking',
  },
  { path: '**', redirectTo: '' },
];
