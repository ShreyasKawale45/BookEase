import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom, forkJoin } from 'rxjs';
import { ServicesApi, SettingsApi, StaffApi } from '../../../core/api/api';
import { HoursRangeDto, ServiceDto, StaffDto } from '../../../core/api/models';
import { AuthService } from '../../../core/auth/auth.service';

/**
 * Lookups shared by the dashboard screens (staff, services, business hours), loaded once per
 * session and refreshed on demand. Also exposes `bookingsVersion`, bumped after any booking change,
 * so open screens (overview, calendar, table, profile) reload.
 */
@Injectable({ providedIn: 'root' })
export class DashboardData {
  private readonly staffApi = inject(StaffApi);
  private readonly servicesApi = inject(ServicesApi);
  private readonly settingsApi = inject(SettingsApi);
  private readonly auth = inject(AuthService);

  private readonly _staff = signal<StaffDto[]>([]);
  private readonly _services = signal<ServiceDto[]>([]);
  private readonly _hours = signal<HoursRangeDto[]>([]);
  private readonly _loaded = signal(false);
  private loading: Promise<void> | null = null;
  private loadedFor: string | null = null;

  readonly staff = this._staff.asReadonly();
  readonly services = this._services.asReadonly();
  readonly businessHours = this._hours.asReadonly();
  readonly loaded = this._loaded.asReadonly();
  readonly activeStaff = computed(() => this._staff().filter((s) => s.active));
  readonly activeServices = computed(() => this._services().filter((s) => s.active));
  readonly staffById = computed(() => new Map(this._staff().map((s) => [s.id, s])));
  readonly serviceById = computed(() => new Map(this._services().map((s) => [s.id, s])));
  readonly isOwner = computed(() => (this.auth.user()?.roles ?? []).some((r) => r.toLowerCase() === 'owner'));

  /** Bumped after create/move/status/notes changes. */
  readonly bookingsVersion = signal(0);

  /** Load once per business (re-loads after switching account). */
  ensure(): Promise<void> {
    const businessId = this.auth.business()?.id ?? null;
    if (this.loadedFor === businessId && this._loaded()) return Promise.resolve();
    if (this.loading && this.loadedFor === businessId) return this.loading;
    this.loadedFor = businessId;
    this.loading = this.refresh().finally(() => (this.loading = null));
    return this.loading;
  }

  async refresh(): Promise<void> {
    const { staff, services, hours } = await firstValueFrom(
      forkJoin({ staff: this.staffApi.list(), services: this.servicesApi.list(), hours: this.settingsApi.getHours() }),
    );
    this._staff.set(staff);
    this._services.set(services);
    this._hours.set(hours);
    this._loaded.set(true);
  }

  /** Staff who can perform a service (all active staff when the service has no restriction). */
  staffFor(serviceId: string | null | undefined): StaffDto[] {
    const service = serviceId ? this.serviceById().get(serviceId) : undefined;
    const active = this.activeStaff();
    if (!service || !service.staffIds.length) return active;
    const allowed = new Set(service.staffIds);
    return active.filter((s) => allowed.has(s.id));
  }

  bookingsChanged(): void {
    this.bookingsVersion.update((v) => v + 1);
  }
}
