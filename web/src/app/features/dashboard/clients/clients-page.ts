import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, firstValueFrom, skip } from 'rxjs';
import { ClientQuery, ClientsApi } from '../../../core/api/api';
import { ClientPage, ClientProfileDto, ClientSort } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { TenantService } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { filenameFromContentDisposition, saveBlob } from '../../../core/util/content-disposition';
import { LAST_VISIT_OPTIONS, LastVisitFilter, lastVisitParams } from '../../../core/util/date-range';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { DialogService } from '../../../shared/ui/dialog';
import { EmptyState } from '../../../shared/ui/empty-state';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { UrlState } from '../shared/url-state';
import { ZonedPipe } from '../shared/zoned.pipe';
import { ClientDialog, ClientDialogData } from './client-dialog';

const PAGE_SIZE = 25;
const SORTS: { key: ClientSort; label: string }[] = [
  { key: 'name', label: 'Name A–Z' },
  { key: 'lastVisitDesc', label: 'Recently visited' },
  { key: 'totalSpentDesc', label: 'Top spenders' },
  { key: 'createdDesc', label: 'Newest' },
];

interface ClientFilter {
  search: string;
  tag: string;
  lastVisit: LastVisitFilter;
  sort: ClientSort;
  page: number;
}

@Component({
  selector: 'be-clients-page',
  imports: [FormsModule, RouterLink, Avatar, Button, EmptyState, Icon, MoneyPipe, PageHeader, VocabPipe, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [UrlState],
  template: `
    <be-page-header [title]="'client' | vocab: 'plural'" [subtitle]="subtitle()">
      <button type="button" beBtn variant="outline" [loading]="exporting()" (click)="exportCsv()"><be-icon name="download" [size]="18" /> Export CSV</button>
      <button type="button" beBtn (click)="add()"><be-icon name="user-plus" [size]="18" /> Add {{ 'client' | vocab: 'singular' : 'lower' }}</button>
    </be-page-header>

    <section class="card mb-4 flex flex-wrap items-center gap-2 p-4" aria-label="Filters">
      <div class="relative min-w-[220px] flex-1">
        <be-icon name="search" [size]="16" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
        <input class="input !pl-10" type="search" [ngModel]="searchText()" (ngModelChange)="searchText.set($event)" placeholder="Search by name, phone or email" aria-label="Search" />
      </div>
      <select class="input !w-auto" [ngModel]="filter().tag" (ngModelChange)="patch({ tag: $event })" aria-label="Tag">
        <option value="">All tags</option>
        @for (t of tags(); track t) {
          <option [value]="t">{{ t }}</option>
        }
      </select>
      <select class="input !w-auto" [ngModel]="filter().lastVisit" (ngModelChange)="patch({ lastVisit: $event })" aria-label="Last visit">
        @for (o of lastVisitOptions; track o.key) {
          <option [value]="o.key">{{ o.key === 'any' ? 'Last visit: any' : o.label }}</option>
        }
      </select>
      <select class="input !w-auto" [ngModel]="filter().sort" (ngModelChange)="patch({ sort: $event })" aria-label="Sort">
        @for (s of sorts; track s.key) {
          <option [value]="s.key">{{ s.label }}</option>
        }
      </select>
    </section>

    @if (error()) {
      <p class="mb-4 rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
    }

    @if (page(); as p) {
      @if (p.items.length) {
        <ul class="card divide-y divide-border overflow-hidden" role="list">
          @for (c of p.items; track c.id) {
            <li>
              <a [routerLink]="['/app/clients', c.id]" class="flex items-center gap-3 px-4 py-3 transition hover:bg-primary/4 sm:gap-4 sm:px-5">
                <be-avatar [name]="c.name" [size]="42" />
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="truncate text-sm font-semibold text-text">{{ c.name }}</span>
                    @for (t of c.tags.slice(0, 3); track t) {
                      <span class="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary-ink">{{ t }}</span>
                    }
                  </div>
                  <p class="truncate text-xs text-muted">{{ c.phone }}{{ c.email ? ' · ' + c.email : '' }}</p>
                </div>
                <dl class="hidden shrink-0 grid-cols-3 gap-6 text-right sm:grid">
                  <div><dt class="text-[11px] text-muted">Visits</dt><dd class="text-sm font-semibold text-text">{{ c.visits }}</dd></div>
                  <div><dt class="text-[11px] text-muted">Last visit</dt><dd class="text-sm font-semibold text-text">{{ c.lastVisit ? (c.lastVisit | zoned: 'dateYear') : '—' }}</dd></div>
                  <div class="min-w-[84px]"><dt class="text-[11px] text-muted">Spent</dt><dd class="text-sm font-semibold text-text">{{ c.totalSpent | money }}</dd></div>
                </dl>
                <div class="text-right text-xs sm:hidden">
                  <p class="font-semibold text-text">{{ c.totalSpent | money }}</p>
                  <p class="text-muted">{{ c.visits }} visits</p>
                </div>
                <be-icon name="chevron-right" [size]="16" class="shrink-0 text-muted" />
              </a>
            </li>
          }
        </ul>
        <nav class="mt-4 flex items-center justify-between gap-3 text-sm" aria-label="Pagination">
          <p class="text-muted">{{ rangeLabel() }}</p>
          <div class="flex gap-2">
            <button type="button" beBtn variant="outline" size="sm" [disabled]="p.page <= 1" (click)="patch({ page: p.page - 1 })"><be-icon name="chevron-left" [size]="16" /> Prev</button>
            <button type="button" beBtn variant="outline" size="sm" [disabled]="p.page * p.pageSize >= p.total" (click)="patch({ page: p.page + 1 })">Next <be-icon name="chevron-right" [size]="16" /></button>
          </div>
        </nav>
      } @else {
        <be-empty-state icon="users" [title]="'No ' + ('client' | vocab: 'plural' : 'lower') + ' found'" [message]="filtered() ? 'Try a different search or filter.' : 'They appear here after their first booking, or add one yourself.'">
          <button type="button" beBtn (click)="add()">Add {{ 'client' | vocab: 'singular' : 'lower' }}</button>
        </be-empty-state>
      }
    } @else {
      <div class="card space-y-px overflow-hidden" aria-busy="true" aria-label="Loading">
        @for (i of [1, 2, 3, 4, 5, 6]; track i) {
          <div class="h-16 animate-pulse bg-muted/6"></div>
        }
      </div>
    }
  `,
})
export class ClientsPage {
  private readonly api = inject(ClientsApi);
  private readonly tenant = inject(TenantService);
  private readonly theme = inject(ThemeService);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly url = inject(UrlState);

  protected readonly sorts = SORTS;
  protected readonly lastVisitOptions = LAST_VISIT_OPTIONS;
  protected readonly filter = signal<ClientFilter>(this.fromParams());
  protected readonly searchText = signal(this.filter().search);
  protected readonly page = signal<ClientPage | null>(null);
  protected readonly tags = signal<string[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly exporting = signal(false);

  protected readonly filtered = computed(() => {
    const f = this.filter();
    return !!(f.search || f.tag || f.lastVisit !== 'any');
  });
  protected readonly subtitle = computed(() => {
    const p = this.page();
    if (!p) return 'Loading…';
    return `${p.total} ${p.total === 1 ? this.theme.word('client').toLowerCase() : this.theme.word('client', true).toLowerCase()}`;
  });
  protected readonly rangeLabel = computed(() => {
    const p = this.page();
    if (!p || !p.total) return '';
    const first = (p.page - 1) * p.pageSize + 1;
    return `${first}–${Math.min(p.total, first + p.items.length - 1)} of ${p.total}`;
  });

  constructor() {
    effect(() => {
      const f = this.filter();
      untracked(() => {
        this.url.replace(this.toParams(f));
        void this.load(f);
      });
    });
    toObservable(this.searchText)
      .pipe(skip(1), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((search) => this.patch({ search }));
    this.api.tags().subscribe({ next: (t) => this.tags.set(t), error: () => this.tags.set([]) });
  }

  private query(f: ClientFilter): ClientQuery {
    return {
      search: f.search.trim() || null,
      tag: f.tag || null,
      ...lastVisitParams(f.lastVisit, this.tenant.timeZone()),
      sort: f.sort,
      page: f.page,
      pageSize: PAGE_SIZE,
    };
  }

  private async load(f: ClientFilter): Promise<void> {
    this.error.set(null);
    try {
      this.page.set(await firstValueFrom(this.api.list(this.query(f))));
    } catch (err) {
      this.error.set(problemMessage(parseProblem(err)));
      this.page.set({ items: [], total: 0, page: 1, pageSize: PAGE_SIZE });
    }
  }

  protected patch(changes: Partial<ClientFilter>): void {
    this.filter.update((f) => ({ ...f, ...changes, page: changes.page ?? 1 }));
  }

  private fromParams(): ClientFilter {
    const q = this.route.snapshot.queryParamMap;
    const lastVisit = (LAST_VISIT_OPTIONS.find((o) => o.key === q.get('visit'))?.key ?? 'any') as LastVisitFilter;
    const sort = (SORTS.find((s) => s.key === q.get('sort'))?.key ?? 'name') as ClientSort;
    const page = parseInt(q.get('page') ?? '1', 10);
    return { search: q.get('q') ?? '', tag: q.get('tag') ?? '', lastVisit, sort, page: page > 0 ? page : 1 };
  }

  private toParams(f: ClientFilter): Record<string, string | null> {
    return {
      q: f.search.trim() || null,
      tag: f.tag || null,
      visit: f.lastVisit === 'any' ? null : f.lastVisit,
      sort: f.sort === 'name' ? null : f.sort,
      page: f.page > 1 ? String(f.page) : null,
    };
  }

  protected add(): void {
    const ref = this.dialogs.drawer<ClientDialog, ClientDialogData, ClientProfileDto>(ClientDialog, { client: null, knownTags: this.tags() });
    ref.closed.subscribe((c) => {
      if (!c) return;
      this.toast.success(`${c.name} added`);
      void this.router.navigate(['/app/clients', c.id]);
    });
  }

  protected exportCsv(): void {
    const { sort: _s, page: _p, pageSize: _ps, ...filters } = this.query(this.filter());
    this.exporting.set(true);
    this.api.export(filters).subscribe({
      next: (res) => {
        const name = filenameFromContentDisposition(res.headers.get('Content-Disposition'), 'clients.csv');
        if (res.body) saveBlob(res.body, name);
        this.exporting.set(false);
      },
      error: (err) => {
        this.toast.error(problemMessage(parseProblem(err)));
        this.exporting.set(false);
      },
    });
  }
}
