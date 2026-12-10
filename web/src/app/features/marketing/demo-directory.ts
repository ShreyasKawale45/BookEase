import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { PublicApi } from '../../core/api/api';
import { DemoBusinessDto } from '../../core/api/models';
import { TradeId } from '../../themes/types';

/** Live demo businesses (GET /api/public/demos), loaded once. Empty when none exist or the call fails. */
@Injectable({ providedIn: 'root' })
export class DemoDirectory {
  private readonly api = inject(PublicApi);

  readonly all = toSignal(this.api.demos().pipe(catchError(() => of([] as DemoBusinessDto[]))), {
    initialValue: [] as DemoBusinessDto[],
  });

  /** The live demo business for a trade, if the server has one. */
  forTrade(trade: TradeId): DemoBusinessDto | null {
    return this.all().find((d) => d.trade === trade && !!d.slug) ?? null;
  }
}
