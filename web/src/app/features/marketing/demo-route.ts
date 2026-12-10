import { inject } from '@angular/core';
import { CanActivateFn, ResolveFn, Router } from '@angular/router';
import { THEME_REGISTRY, isTradeId } from '../../themes/registry';
import { TradeId } from '../../themes/types';

// Kept free of heavy imports: app.routes.ts loads this eagerly.

/** /demo with no or an unknown trade lands here. */
export const DEFAULT_DEMO_TRADE: TradeId = 'salon';

/** The route param as a trade id; anything unknown falls back to the default demo trade. */
export function tradeFromParam(value: unknown): TradeId {
  return isTradeId(value) ? value : DEFAULT_DEMO_TRADE;
}

/** Unknown /demo/:trade values go to the default demo trade. */
export const knownTradeGuard: CanActivateFn = (route) =>
  isTradeId(route.paramMap.get('trade')) || inject(Router).createUrlTree(['/demo', DEFAULT_DEMO_TRADE]);

/** Document title for /demo/:trade, e.g. "Salon demo · BookEase". */
export const demoTitle: ResolveFn<string> = (route) => demoTitleFor(route.paramMap.get('trade'));

export function demoTitleFor(trade: string | null): string {
  return `${THEME_REGISTRY[tradeFromParam(trade)].label} demo · BookEase`;
}
