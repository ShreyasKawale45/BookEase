import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ClientsApi } from '../../../core/api/api';
import { BookingListItemDto, ClientProfileDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { TenantService } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { labelAnswers } from '../../../core/util/intake-labels';
import { countryCodeForCurrency, telLink, whatsappLink } from '../../../core/util/whatsapp';
import { MoneyPipe } from '../../../shared/money.pipe';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { Card } from '../../../shared/ui/card';
import { DialogService } from '../../../shared/ui/dialog';
import { Icon } from '../../../shared/ui/icon';
import { BookingDrawer, BookingDrawerData } from '../bookings/booking-drawer';
import { NewBookingData, NewBookingDialog } from '../bookings/new-booking-dialog';
import { DashboardData } from '../shared/dashboard-data';
import { StatusChip } from '../shared/status-chip';
import { ZonedPipe } from '../shared/zoned.pipe';
import { ClientDialog, ClientDialogData } from './client-dialog';
import { ClientPackages } from './client-packages';
import { ClientFieldsDialog } from './client-fields-dialog';
import { TagInput } from './tag-input';

/** /app/clients/:id — contact, tags, stats, trade fields, notes, packages and visit history. */
@Component({
  selector: 'be-client-profile',
  imports: [FormsModule, RouterLink, Avatar, Button, Card, ClientPackages, Icon, MoneyPipe, StatusChip, TagInput, VocabPipe, ZonedPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/app/clients" class="mb-4 inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
      <be-icon name="arrow-left" [size]="16" /> All {{ 'client' | vocab: 'plural' : 'lower' }}
    </a>

    @if (error()) {
      <p class="rounded-theme-sm bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ error() }}</p>
    }

    @if (client(); as c) {
      <!-- Header -->
      <be-card class="mb-4">
        <div class="flex flex-col gap-4 xl:flex-row xl:items-center">
          <div class="flex min-w-0 flex-1 items-center gap-4">
            <be-avatar [name]="c.name" [size]="64" />
            <div class="min-w-0">
              <h1 class="font-display text-2xl leading-tight font-bold break-words text-text">{{ c.name }}</h1>
              <p class="mt-1 flex flex-wrap gap-x-3 text-sm text-muted">
                <span>{{ c.phone }}</span>
                @if (c.email) {
                  <span class="break-all">{{ c.email }}</span>
                }
              </p>
              <p class="mt-0.5 text-xs text-muted">{{ 'client' | vocab }} since {{ c.createdAt | zoned: 'dateYear' }}</p>
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <a beBtn variant="outline" size="sm" [href]="tel()" [attr.aria-label]="'Call ' + c.name"><be-icon name="phone" [size]="16" /> Call</a>
            <a beBtn variant="outline" size="sm" [href]="whatsapp()" target="_blank" rel="noopener" [attr.aria-label]="'WhatsApp ' + c.name"><be-icon name="message-circle" [size]="16" /> WhatsApp</a>
            <button type="button" beBtn variant="outline" size="sm" (click)="edit()"><be-icon name="edit" [size]="16" /> Edit</button>
            <button type="button" beBtn size="sm" (click)="bookAgain()"><be-icon name="calendar-plus" [size]="16" /> Book again</button>
          </div>
        </div>
        <div class="mt-4 border-t border-border pt-4">
          <span class="label">Tags</span>
          <be-tag-input [tags]="c.tags" [suggestions]="knownTags()" (tagsChange)="saveTags($event)" />
        </div>
      </be-card>

      <!-- Stats -->
      <section class="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-6" aria-label="Stats">
        @for (s of stats(); track s.label) {
          <div class="card p-4">
            <p class="text-[11px] font-medium text-muted">{{ s.label }}</p>
            <p class="mt-1 font-display text-lg leading-snug font-bold text-text">{{ s.value }}</p>
          </div>
        }
      </section>

      <div class="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div class="grid grid-cols-1 content-start gap-4">
          <!-- Trade fields -->
          <be-card>
            <div class="flex items-center justify-between">
              <h2 class="font-display text-base font-bold text-text">Details</h2>
              @if (theme.theme().intakeFields.length) {
                <button type="button" class="h-9 px-2 text-xs font-semibold text-primary-ink hover:underline" (click)="editFields()">Edit</button>
              }
            </div>
            @if (answers().length) {
              <dl class="mt-3 divide-y divide-border">
                @for (a of answers(); track a.key) {
                  <div class="flex items-start justify-between gap-4 py-2.5">
                    <dt class="text-sm text-muted">{{ a.label }}</dt>
                    <dd class="text-right text-sm font-semibold text-text">{{ a.value }}</dd>
                  </div>
                }
              </dl>
            } @else {
              <p class="mt-3 text-sm text-muted">Nothing recorded yet.</p>
            }
          </be-card>

          <!-- Notes -->
          <be-card>
            <label for="cp-notes" class="font-display text-base font-bold text-text">Notes</label>
            <textarea id="cp-notes" class="input mt-3" rows="4" [(ngModel)]="notes" placeholder="Preferences, allergies, anything the team should know"></textarea>
            <div class="mt-2 flex justify-end">
              <button type="button" beBtn size="sm" variant="secondary" [disabled]="notes === (c.notes ?? '')" [loading]="savingNotes()" (click)="saveNotes()">Save notes</button>
            </div>
          </be-card>

          <!-- Packages -->
          <be-client-packages [clientId]="c.id" [clientName]="c.name" />

          @if (lookups.isOwner()) {
            <div class="card border-rose-500/30 p-4">
              <h2 class="text-sm font-semibold text-text">Delete {{ 'client' | vocab: 'singular' : 'lower' }}</h2>
              <p class="mt-1 text-xs text-muted">Only possible when they have no {{ 'booking' | vocab: 'plural' : 'lower' }}.</p>
              <button type="button" beBtn variant="danger" size="sm" class="mt-3" [loading]="deleting()" (click)="remove()"><be-icon name="trash" [size]="16" /> Delete</button>
            </div>
          }
        </div>

        <!-- History -->
        <be-card>
          <h2 class="font-display text-base font-bold text-text">Visit history</h2>
          @if (c.history.length) {
            <ul class="mt-3 divide-y divide-border">
              @for (b of c.history; track b.id) {
                <li>
                  <button type="button" class="flex w-full items-center gap-3 py-3 text-left transition hover:opacity-80" (click)="open(b)">
                    <span class="w-20 shrink-0">
                      <span class="block text-sm font-semibold text-text">{{ b.startAt | zoned: 'date' }}</span>
                      <span class="block text-xs text-muted">{{ b.startAt | zoned: 'time' }}</span>
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-sm font-semibold text-text">{{ b.serviceName }}</span>
                      <span class="block truncate text-xs text-muted">{{ b.staffName }} · {{ b.totalAmount | money }}</span>
                    </span>
                    <be-status-chip [status]="b.status" />
                  </button>
                </li>
              }
            </ul>
          } @else {
            <p class="mt-3 py-6 text-center text-sm text-muted">No {{ 'booking' | vocab: 'plural' : 'lower' }} yet.</p>
          }
        </be-card>
      </div>
    } @else if (!error()) {
      <div class="grid gap-4" aria-busy="true" aria-label="Loading">
        <div class="card h-40 animate-pulse bg-muted/5"></div>
        <div class="card h-24 animate-pulse bg-muted/5"></div>
        <div class="card h-64 animate-pulse bg-muted/5"></div>
      </div>
    }
  `,
})
export class ClientProfile {
  /** Route param (withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly theme = inject(ThemeService);
  protected readonly lookups = inject(DashboardData);
  private readonly tenant = inject(TenantService);
  private readonly api = inject(ClientsApi);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly client = signal<ClientProfileDto | null>(null);
  protected readonly knownTags = signal<string[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly savingNotes = signal(false);
  protected readonly deleting = signal(false);
  protected notes = '';

  protected readonly answers = computed(() => labelAnswers(this.client()?.customFields, this.theme.theme().intakeFields));
  protected readonly tel = computed(() => telLink(this.client()?.phone));
  protected readonly whatsapp = computed(() => whatsappLink(this.client()?.phone, undefined, countryCodeForCurrency(this.tenant.currency())));
  protected readonly stats = computed(() => {
    const s = this.client()?.stats;
    if (!s) return [];
    const date = (v: string | null) =>
      v ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: this.tenant.timeZone() }).format(new Date(v)) : '—';
    return [
      { label: 'Visits', value: String(s.visits) },
      { label: 'Total spent', value: this.tenant.formatMoney(s.totalSpent) },
      { label: 'Last visit', value: date(s.lastVisit) },
      { label: 'Next visit', value: date(s.nextVisit) },
      { label: 'No-shows', value: String(s.noShows) },
      { label: 'Cancellations', value: String(s.cancellations) },
    ];
  });

  constructor() {
    void this.lookups.ensure();
    effect(() => {
      const id = this.id();
      this.lookups.bookingsVersion();
      void this.load(id);
    });
    this.api.tags().subscribe({ next: (t) => this.knownTags.set(t), error: () => undefined });
  }

  private async load(id: string): Promise<void> {
    try {
      this.set(await firstValueFrom(this.api.get(id)));
      this.error.set(null);
    } catch (err) {
      const p = parseProblem(err);
      this.error.set(p.status === 404 ? `This ${this.theme.word('client').toLowerCase()} no longer exists.` : problemMessage(p));
    }
  }

  private set(c: ClientProfileDto): void {
    this.client.set(c);
    this.notes = c.notes ?? '';
  }

  private update(changes: Partial<Pick<ClientProfileDto, 'tags' | 'notes'>>, done: string): Promise<boolean> {
    const c = this.client()!;
    const body = { name: c.name, phone: c.phone, email: c.email, notes: c.notes, tags: c.tags, customFields: c.customFields, ...changes };
    return firstValueFrom(this.api.update(c.id, body)).then(
      (saved) => {
        this.set(saved);
        this.toast.success(done);
        return true;
      },
      (err) => {
        this.toast.error(problemMessage(parseProblem(err)));
        return false;
      },
    );
  }

  protected saveTags(tags: string[]): void {
    const c = this.client();
    if (!c) return;
    this.client.set({ ...c, tags }); // optimistic
    void this.update({ tags }, 'Tags updated').then((ok) => ok || this.client.set(c));
  }

  protected async saveNotes(): Promise<void> {
    this.savingNotes.set(true);
    await this.update({ notes: this.notes.trim() || null }, 'Notes saved');
    this.savingNotes.set(false);
  }

  protected edit(): void {
    const c = this.client();
    if (!c) return;
    this.dialogs
      .drawer<ClientDialog, ClientDialogData, ClientProfileDto>(ClientDialog, { client: c, knownTags: this.knownTags() })
      .closed.subscribe((saved) => {
        if (!saved) return;
        this.set(saved);
        this.toast.success('Saved');
      });
  }

  protected editFields(): void {
    const c = this.client();
    if (!c) return;
    this.dialogs.drawer<ClientFieldsDialog, ClientProfileDto, ClientProfileDto>(ClientFieldsDialog, c).closed.subscribe((saved) => {
      if (!saved) return;
      this.set(saved);
      this.toast.success('Details saved');
    });
  }

  protected bookAgain(): void {
    const c = this.client();
    if (!c) return;
    const last = c.history.find((b) => b.status === 'completed') ?? c.history[0];
    this.dialogs.drawer<NewBookingDialog, NewBookingData, unknown>(NewBookingDialog, {
      client: { id: c.id, name: c.name, phone: c.phone },
      serviceId: last?.serviceId ?? null,
      staffId: last?.staffId ?? null,
    });
  }

  protected open(b: BookingListItemDto): void {
    this.dialogs.drawer<BookingDrawer, BookingDrawerData, boolean>(BookingDrawer, { id: b.id }).closed.subscribe((changed) => {
      if (changed) this.lookups.bookingsChanged(); // refreshes history, stats and the Packages card
    });
  }

  protected async remove(): Promise<void> {
    const c = this.client();
    if (!c) return;
    const ok = await firstValueFrom(this.dialogs.confirm({
      title: `Delete ${c.name}?`,
      message: 'Their contact details, tags and notes are removed. This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    }));
    if (!ok) return;
    this.deleting.set(true);
    try {
      await firstValueFrom(this.api.delete(c.id));
      this.toast.success(`${c.name} deleted`);
      void this.router.navigate(['/app/clients']);
    } catch (err) {
      const p = parseProblem(err);
      this.toast.error(p.code === 'has_bookings' ? (p.detail ?? `${c.name} has bookings and can't be deleted.`) : problemMessage(p));
    } finally {
      this.deleting.set(false);
    }
  }
}
