import { Location } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { ActivatedRoute, Params, Router } from '@angular/router';

/**
 * Mirrors page state (filters, view, date) into the query string without a router navigation —
 * a navigation would run the view transition (dropping input focus) and scroll to the top on every
 * keystroke. Provide it per page component.
 */
@Injectable()
export class UrlState {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);

  replace(params: Params): void {
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== ''));
    const url = this.router.serializeUrl(this.router.createUrlTree([], { relativeTo: this.route, queryParams: clean }));
    if (url !== this.location.path()) this.location.replaceState(url);
  }
}
