import { Injectable, computed, inject, signal, untracked } from '@angular/core';
import { SettingsApi } from '../../../core/api/api';
import { ReminderSettingsDto } from '../../../core/api/models';
import { AuthService } from '../../../core/auth/auth.service';
import { TenantService } from '../../../core/tenant/tenant.service';

/**
 * The business's reminder settings (GET /api/settings/reminders), loaded once per business and
 * shared by the reminders page and the WhatsApp reminder links. `template` falls back to the trade
 * theme's wording until the saved one has loaded.
 */
@Injectable({ providedIn: 'root' })
export class ReminderSettingsStore {
  private readonly api = inject(SettingsApi);
  private readonly auth = inject(AuthService);
  private readonly tenant = inject(TenantService);

  private readonly state = signal<{ businessId: string; settings: ReminderSettingsDto } | null>(null);
  private requestedFor: string | null = null;

  /** Settings for the signed-in business (null while loading or after switching account). */
  readonly settings = computed(() => {
    const s = this.state();
    return s && s.businessId === this.auth.business()?.id ? s.settings : null;
  });
  /** Wording used for reminders: the saved template, else the trade theme's. */
  readonly template = computed(() => this.settings()?.template ?? this.tenant.theme().copy.reminderTemplate);

  /** Load if not loaded for this business yet. Safe to call often; never writes signals synchronously. */
  ensure(): void {
    const businessId = untracked(() => this.auth.business()?.id ?? null);
    if (!businessId || this.requestedFor === businessId) return;
    this.requestedFor = businessId;
    this.api.getReminders().subscribe({
      next: (settings) => this.set(settings, businessId),
      error: () => {
        if (this.requestedFor === businessId) this.requestedFor = null; // try again next time
      },
    });
  }

  /** After a save (or a fresh GET) elsewhere. */
  set(settings: ReminderSettingsDto, businessId = untracked(() => this.auth.business()?.id ?? null)): void {
    if (!businessId) return;
    this.requestedFor = businessId;
    this.state.set({ businessId, settings });
  }
}
