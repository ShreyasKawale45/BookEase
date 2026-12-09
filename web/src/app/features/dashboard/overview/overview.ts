import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ServicesApi, SettingsApi, StaffApi } from '../../../core/api/api';
import { AuthService } from '../../../core/auth/auth.service';
import { TenantService } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { Button } from '../../../shared/ui/button';
import { Card } from '../../../shared/ui/card';
import { Icon } from '../../../shared/ui/icon';
import { ShareLink } from '../../../shared/ui/share-link';

interface Stat {
  label: string;
  value: string;
  icon: string;
  hint: string;
}

interface SetupStep {
  done: boolean;
  title: string;
  text: string;
  link: string;
  cta: string;
}

@Component({
  selector: 'be-overview',
  imports: [RouterLink, Button, Card, Icon, ShareLink, VocabPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div class="fade-up">
        <h1 class="font-display text-2xl font-bold text-text sm:text-[28px]">{{ greeting() }}, {{ auth.firstName() }}</h1>
        <p class="mt-1 text-sm text-muted">{{ today() }}</p>
      </div>
      <a beBtn routerLink="/app/bookings" class="self-start sm:self-auto">
        <be-icon name="plus" [size]="18" /> New {{ 'booking' | vocab: 'singular' : 'lower' }}
      </a>
    </div>

    <section class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-label="Today at a glance">
      @for (s of stats(); track s.label; let i = $index) {
        <be-card class="fade-up" [style.animation-delay.ms]="i * 50">
          <div class="flex items-start justify-between">
            <p class="text-xs font-medium text-muted">{{ s.label }}</p>
            <span class="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary"><be-icon [name]="s.icon" [size]="16" /></span>
          </div>
          <p class="mt-3 font-display text-3xl font-bold text-text">{{ s.value }}</p>
          <p class="mt-1 text-[11px] text-muted">{{ s.hint }}</p>
        </be-card>
      }
    </section>

    <div class="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <be-card>
        <be-share-link [url]="tenant.bookingUrl()" [businessName]="tenant.business()?.name ?? ''" />
      </be-card>

      <be-card>
        <div class="flex items-center justify-between">
          <h2 class="font-display text-base font-bold text-text">Finish setting up</h2>
          <span class="text-xs font-semibold text-muted">{{ doneCount() }}/{{ setup().length }}</span>
        </div>
        <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-primary/10">
          <div class="h-full rounded-full bg-primary transition-all duration-500" [style.width.%]="(doneCount() / setup().length) * 100"></div>
        </div>
        <ul class="mt-4 space-y-1">
          @for (step of setup(); track step.title) {
            <li>
              <a
                [routerLink]="step.link"
                class="flex items-center gap-3 rounded-theme-sm px-2 py-2.5 transition hover:bg-primary/6"
              >
                <span
                  class="grid size-7 shrink-0 place-items-center rounded-full border-2"
                  [class.border-primary]="step.done"
                  [class.bg-primary]="step.done"
                  [class.text-primary-fg]="step.done"
                  [class.border-border]="!step.done"
                >
                  @if (step.done) {
                    <be-icon name="check" [size]="14" [stroke]="3" />
                  }
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block text-sm font-semibold text-text" [class.line-through]="step.done" [class.opacity-60]="step.done">{{ step.title }}</span>
                  <span class="block truncate text-xs text-muted">{{ step.text }}</span>
                </span>
                <be-icon name="chevron-right" [size]="16" class="text-muted" />
              </a>
            </li>
          }
        </ul>
      </be-card>
    </div>

    <be-card class="mt-6">
      <div class="flex items-center justify-between">
        <h2 class="font-display text-base font-bold text-text">Today's {{ 'booking' | vocab: 'plural' : 'lower' }}</h2>
        <a routerLink="/app/calendar" class="text-xs font-semibold text-primary hover:underline">Open calendar</a>
      </div>
      <div class="mt-6 flex flex-col items-center py-8 text-center">
        <span class="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary"><be-icon name="calendar" [size]="22" /></span>
        <p class="mt-3 text-sm font-semibold text-text">No {{ 'booking' | vocab: 'plural' : 'lower' }} yet</p>
        <p class="mt-1 max-w-sm text-xs text-muted">Online booking arrives in the next phase. Your timeline for the day will appear here.</p>
      </div>
    </be-card>
  `,
})
export class Overview implements OnInit {
  protected readonly auth = inject(AuthService);
  protected readonly tenant = inject(TenantService);
  private readonly theme = inject(ThemeService);
  private readonly servicesApi = inject(ServicesApi);
  private readonly staffApi = inject(StaffApi);
  private readonly settingsApi = inject(SettingsApi);

  private readonly counts = signal<{ services: number; staff: number; staffWithHours: number; hours: number } | null>(null);

  protected readonly greeting = computed(() => {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: this.tenant.timeZone() }).format(new Date()));
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  });

  protected readonly today = computed(() =>
    new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: this.tenant.timeZone() }).format(new Date()),
  );

  protected readonly stats = computed<Stat[]>(() => {
    const v = this.theme.vocab();
    return [
      { label: `${v.bookingPlural} today`, value: '0', icon: 'calendar', hint: 'Live from Phase 2' },
      { label: 'Revenue today', value: this.tenant.formatMoney(0), icon: 'trending-up', hint: 'Payments in Phase 4' },
      { label: 'No-shows', value: '0', icon: 'user-x', hint: 'This week' },
      { label: `New ${v.clientPlural.toLowerCase()}`, value: '0', icon: 'user-plus', hint: 'This week' },
    ];
  });

  protected readonly setup = computed<SetupStep[]>(() => {
    const c = this.counts();
    const v = this.theme.vocab();
    return [
      { done: true, title: 'Create your booking page', text: 'Your link is live', link: '/app/settings/profile', cta: 'Edit' },
      {
        done: !!c && c.services > 0,
        title: `Add ${v.servicePlural.toLowerCase()}`,
        text: c ? `${c.services} ${c.services === 1 ? v.service.toLowerCase() : v.servicePlural.toLowerCase()}` : 'Prices, durations, deposits',
        link: '/app/services',
        cta: 'Add',
      },
      {
        done: !!c && c.staff > 0,
        title: `Add your ${v.staffPlural.toLowerCase()}`,
        text: c ? `${c.staff} on the team` : 'Who takes appointments',
        link: '/app/staff',
        cta: 'Add',
      },
      {
        done: !!c && c.hours > 0 && c.staffWithHours > 0,
        title: 'Set working hours',
        text: 'Business and team availability',
        link: '/app/settings/hours',
        cta: 'Set',
      },
    ];
  });

  protected readonly doneCount = computed(() => this.setup().filter((s) => s.done).length);

  ngOnInit(): void {
    forkJoin({ services: this.servicesApi.list(), staff: this.staffApi.list(), hours: this.settingsApi.getHours() }).subscribe({
      next: ({ services, staff, hours }) =>
        this.counts.set({
          services: services.length,
          staff: staff.length,
          staffWithHours: staff.filter((s) => s.hours?.length).length,
          hours: hours.length,
        }),
      error: () => this.counts.set(null),
    });
  }
}
