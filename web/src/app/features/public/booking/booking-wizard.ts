import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PublicApi } from '../../../core/api/api';
import { PublicServiceDto, SlotDto } from '../../../core/api/models';
import { applyFieldErrors, parseProblem, problemMessage } from '../../../core/api/problem';
import { formatMoney } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { LONG_DATE, TIME_ONLY, formatDuration, formatInZone } from '../../../core/util/booking-time';
import { scaleBounds } from '../../../core/util/intake-form';
import { FieldDef } from '../../../themes/types';
import { Avatar } from '../../../shared/ui/avatar';
import { Button } from '../../../shared/ui/button';
import { Chip } from '../../../shared/ui/card';
import { Field } from '../../../shared/ui/field';
import { Icon } from '../../../shared/ui/icon';
import { PublicBusinessService } from '../public-business.service';
import { SlotPicker } from '../slot-picker';
import { PaymentPicker } from '../payment/payment-picker';
import { METHOD_META, PAYMENT_ERRORS } from '../../../core/util/payments';
import { BookingStore, WizardStep } from './booking.store';

/** /b/:slug/book — service → staff → date & time → details (+ trade intake) → review. */
@Component({
  selector: 'be-booking-wizard',
  imports: [ReactiveFormsModule, RouterLink, VocabPipe, Avatar, Button, Chip, Field, Icon, SlotPicker, PaymentPicker],
  providers: [BookingStore],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './booking-wizard.html',
  styleUrl: '../public.css',
})
export class BookingWizard {
  /** ?service=<id> deep link from the business page. */
  readonly service = input<string | undefined>();

  protected readonly store = inject(BookingStore);
  private readonly businessStore = inject(PublicBusinessService);
  private readonly api = inject(PublicApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly themeService = inject(ThemeService);
  private readonly document = inject(DOCUMENT);

  protected readonly b = computed(() => this.businessStore.business()!);
  protected readonly theme = this.businessStore.theme;

  protected readonly titles = computed<Record<WizardStep, string>>(() => ({
    service: 'What would you like to book?',
    staff: `Choose your ${this.themeService.word('staff').toLowerCase()}`,
    time: 'Pick a date & time',
    details: 'Your details',
    payment: 'How would you like to pay?',
    review: 'Review & confirm',
  }));

  protected readonly categories = computed(() => {
    const groups = new Map<string, PublicServiceDto[]>();
    for (const s of this.b().services) {
      const key = s.category ?? '';
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    return [...groups.entries()].map(([name, services]) => ({ name, services }));
  });

  protected readonly when = computed(() => {
    const slot = this.store.slot();
    if (!slot) return null;
    const tz = this.b().timeZoneId;
    const service = this.store.service();
    const end = new Date(new Date(slot.startAt).getTime() + (service?.durationMin ?? 0) * 60_000);
    return {
      date: formatInZone(slot.startAt, tz, LONG_DATE),
      time: `${slot.time} – ${formatInZone(end, tz, TIME_ONLY)}`,
      short: formatInZone(slot.startAt, tz),
    };
  });

  protected readonly continueLabel = computed(() => {
    switch (this.store.step()) {
      case 'review':
        return this.store.payNow() > 0 ? `Pay ${this.price(this.store.payNow())}` : `Confirm ${this.themeService.word('booking').toLowerCase()}`;
      case 'time':
        return this.store.slot() ? `Continue with ${this.store.slot()!.time}` : 'Pick a time';
      default:
        return 'Continue';
    }
  });

  constructor() {
    effect(() => {
      const b = this.businessStore.business();
      if (b && untracked(this.store.business) !== b) untracked(() => this.store.init(b, this.service()));
    });
    effect(() => {
      this.store.step();
      this.document.defaultView?.scrollTo?.({ top: 0, behavior: 'smooth' });
    });
  }

  protected price(amount: number): string {
    return formatMoney(amount, this.b().currency);
  }

  protected duration(min: number): string {
    return formatDuration(min);
  }

  protected deposit(s: PublicServiceDto): string | null {
    if (s.depositType === 'fixed' && s.depositValue > 0) return `${this.price(s.depositValue)} deposit`;
    if (s.depositType === 'percent' && s.depositValue > 0) return `${s.depositValue}% deposit`;
    return null;
  }

  protected readonly methodMeta = METHOD_META;

  protected pickService(id: string): void {
    this.store.selectService(id);
    this.store.next();
  }

  protected pickStaff(id: string | null): void {
    this.store.selectStaff(id);
    this.store.next();
  }

  protected pickSlot(slot: SlotDto): void {
    this.store.selectSlot(slot);
  }

  protected scale(f: FieldDef): number[] {
    const { min, max } = scaleBounds(f);
    return Array.from({ length: max - min + 1 }, (_, i) => min + i);
  }

  protected back(): void {
    if (this.store.stepIndex() === 0) void this.router.navigate(['/b', this.b().slug]);
    else this.store.back();
  }

  protected primary(): void {
    const step = this.store.step();
    if (step === 'details') {
      this.store.details.markAllAsTouched();
      this.store.intake.markAllAsTouched();
      if (!this.store.canLeave('details')) {
        // After errors render: bring the first problem into view and focus its input (if it has one).
        setTimeout(() => {
          const field = this.document.querySelector('[role="alert"]')?.closest('be-field');
          field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          field?.querySelector<HTMLElement>('input, textarea, select, button')?.focus({ preventScroll: true });
        });
        return;
      }
    }
    if (step === 'review') return this.submit();
    this.store.next();
  }

  private submit(): void {
    if (this.store.submitting()) return;
    this.store.submitting.set(true);
    this.api.createBooking(this.b().slug, this.store.request()).subscribe({
      next: (booking) => {
        // Online payment: the booking page opens Checkout / shows the UPI screen (and survives a refresh).
        const pay = booking.pendingPayment ? 1 : null;
        void this.router.navigate(['/booking', booking.ref], { queryParams: { new: 1, pay }, state: { booking } });
      },
      error: (err: unknown) => {
        this.store.submitting.set(false);
        const p = parseProblem(err);
        if (p.status === 409 && (p.code === 'payment_required' || p.code === 'deposit_required')) {
          this.toast.error(p.detail || PAYMENT_ERRORS[p.code]);
          this.store.paymentConflict();
          return;
        }
        if (p.status === 409) {
          this.toast.error(p.detail || PAYMENT_ERRORS['slot_taken']);
          this.store.slotConflict();
          return;
        }
        if (p.status === 502) {
          this.toast.error(p.detail || PAYMENT_ERRORS['gateway_error']);
          return;
        }
        if (p.status === 429) {
          this.toast.error('Too many attempts. Please wait a minute and try again.');
          return;
        }
        if (p.status === 400 && Object.keys(p.fieldErrors).length) {
          const client: Record<string, string> = {};
          const rest: Record<string, string> = {};
          for (const [k, v] of Object.entries(p.fieldErrors)) {
            if (k.startsWith('client.')) client[k.slice(7)] = v;
            else if (k === 'notes') client['notes'] = v;
            else if (k.startsWith('intake.')) rest[k.slice(7)] = v;
            else if (k.startsWith('payment')) {
              this.toast.error(v);
              this.store.paymentConflict();
              return;
            }
            else rest[k] = v;
          }
          const unmatched = [...applyFieldErrors(this.store.details, client), ...applyFieldErrors(this.store.intake, rest)];
          if (Object.keys(client).length || unmatched.length < Object.keys(rest).length) this.store.step.set('details');
          if (unmatched.length) this.toast.error(unmatched[0]);
          return;
        }
        this.toast.error(problemMessage(p));
      },
    });
  }
}
