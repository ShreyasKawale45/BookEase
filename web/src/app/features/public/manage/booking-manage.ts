import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { PublicApi } from '../../../core/api/api';
import { BookingStatus, PublicBookingDto, PublicBusinessDto, SlotDto } from '../../../core/api/models';
import { parseProblem, problemMessage } from '../../../core/api/problem';
import { formatMoney, publicOrigin } from '../../../core/tenant/tenant.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { parseThemeOverrides } from '../../../core/theme/theme-overrides';
import { VocabPipe } from '../../../core/theme/vocab.pipe';
import { ToastService } from '../../../core/toast/toast.service';
import { LONG_DATE, TIME_ONLY, formatDuration, formatInZone, isoDateInZone } from '../../../core/util/booking-time';
import { buildIcs, downloadIcs } from '../../../core/util/ics';
import { countryCodeForCurrency, telLink, whatsappLink } from '../../../core/util/whatsapp';
import { getTheme } from '../../../themes/registry';
import { Button } from '../../../shared/ui/button';
import { Chip, ChipTone } from '../../../shared/ui/card';
import { Confetti } from '../../../shared/ui/confetti';
import { DialogService } from '../../../shared/ui/dialog';
import { Field } from '../../../shared/ui/field';
import { Icon } from '../../../shared/ui/icon';
import { PHONE_PATTERN } from '../booking/booking.store';
import { PublicBusinessService } from '../public-business.service';
import { SlotPicker } from '../slot-picker';
import { CancelDialog, CancelDialogData } from './cancel-dialog';
import { PaymentPanel } from '../payment/payment-panel';
import { ReviewCard } from './review-card';
import { METHOD_META, PAYMENT_STATUS, paymentErrorMessage } from '../../../core/util/payments';

const STATUS: Record<BookingStatus, { label: string; tone: ChipTone }> = {
  confirmed: { label: 'Confirmed', tone: 'success' },
  pending: { label: 'Awaiting confirmation', tone: 'warning' },
  pendingPayment: { label: 'Awaiting payment', tone: 'warning' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  noShow: { label: 'Missed', tone: 'danger' },
};

/** /booking/:ref — confirmation (after booking) and self-service manage page. */
@Component({
  selector: 'be-booking-manage',
  imports: [ReactiveFormsModule, RouterLink, VocabPipe, Button, Chip, Confetti, Field, Icon, SlotPicker, PaymentPanel, ReviewCard],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './booking-manage.html',
  styleUrl: './booking-manage.css',
  host: { class: 'relative block min-h-dvh bg-surface text-text' },
})
export class BookingManage {
  readonly ref = input.required<string>();
  /** ?new=1 right after booking: celebrate. */
  readonly new = input<string | undefined>();
  /** ?pay=1 right after booking with an online payment: open Checkout straight away. */
  readonly pay = input<string | undefined>();
  /** ?review=1 from the review-request email: jump to the review card. */
  readonly review = input<string | undefined>();

  private readonly api = inject(PublicApi);
  private readonly businessStore = inject(PublicBusinessService);
  private readonly themeService = inject(ThemeService);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly document = inject(DOCUMENT);

  protected readonly booking = signal<PublicBookingDto | null>(null);
  protected readonly business = signal<PublicBusinessDto | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'notFound' | 'error'>('loading');
  protected readonly errorText = signal<string | null>(null);

  protected readonly rescheduling = signal(false);
  protected readonly newDate = signal<string | null>(null);
  protected readonly newSlot = signal<SlotDto | null>(null);
  protected readonly saving = signal(false);
  protected readonly phone = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(PHONE_PATTERN)] });

  protected readonly celebrate = computed(
    () => this.new() === '1' && this.booking()?.status !== 'cancelled' && this.booking()?.status !== 'pendingPayment',
  );
  protected readonly methodMeta = METHOD_META;
  protected readonly paymentStatus = PAYMENT_STATUS;
  /** Payment panel is relevant: something to pay now, or a balance that can be paid online. */
  protected readonly showPaymentPanel = computed(() => {
    const b = this.booking();
    return !!b && (!!b.pendingPayment || b.status === 'pendingPayment' || (b.canPayOnline && !!this.business()));
  });
  protected readonly visiblePayments = computed(() => (this.booking()?.payments ?? []).filter((p) => p.status !== 'failed'));
  protected readonly theme = computed(() => getTheme(this.booking()?.business.trade));
  protected readonly status = computed(() => STATUS[this.booking()?.status ?? 'confirmed']);
  protected readonly isActive = computed(() => {
    const s = this.booking()?.status;
    return s === 'confirmed' || s === 'pending' || s === 'pendingPayment';
  });
  protected readonly manageUrl = computed(() => `${publicOrigin(this.document)}/booking/${this.booking()?.ref ?? this.ref()}`);

  protected readonly when = computed(() => {
    const b = this.booking();
    if (!b) return null;
    const tz = b.business.timeZoneId;
    return {
      date: formatInZone(b.startAt, tz, LONG_DATE),
      time: `${formatInZone(b.startAt, tz, TIME_ONLY)} – ${formatInZone(b.endAt, tz, TIME_ONLY)}`,
      deadline: b.changeDeadline ? formatInZone(b.changeDeadline, tz) : null,
      duration: formatDuration(b.durationMin),
    };
  });

  protected readonly heading = computed(() => {
    const b = this.booking();
    const noun = this.themeService.word('booking');
    if (!b) return '';
    if (b.status === 'pendingPayment') return 'Complete your payment';
    if (this.celebrate()) return b.status === 'confirmed' ? `${noun} confirmed!` : `${noun} requested`;
    return `Your ${noun.toLowerCase()}`;
  });

  protected readonly location = computed(() => {
    const biz = this.booking()?.business;
    return biz ? [biz.address, biz.city].filter(Boolean).join(', ') : '';
  });
  protected readonly mapsHref = computed(() => {
    const b = this.booking();
    return b && this.location() ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.business.name}, ${this.location()}`)}` : null;
  });
  protected readonly callHref = computed(() => (this.booking()?.business.phone ? telLink(this.booking()!.business.phone) : null));
  protected readonly contactHref = computed(() => {
    const b = this.booking();
    const wa = b?.business.whatsApp || b?.business.phone;
    if (!b || !wa) return null;
    return whatsappLink(wa, `Hi ${b.business.name}, about my booking ${b.ref} (${this.when()?.date}, ${formatInZone(b.startAt, b.business.timeZoneId, TIME_ONLY)}).`, countryCodeForCurrency(b.business.currency));
  });
  protected readonly shareHref = computed(() => {
    const b = this.booking();
    const w = this.when();
    if (!b || !w) return '';
    const lines = [
      `${b.serviceName} at ${b.business.name}`,
      `${w.date}, ${w.time}`,
      this.location() ? `📍 ${this.location()}` : '',
      `Ref ${b.ref}`,
      this.manageUrl(),
    ].filter(Boolean);
    return whatsappLink(null, lines.join('\n'));
  });

  constructor() {
    effect((onCleanup) => {
      const ref = this.ref();
      const fromState = (this.document.defaultView?.history.state as { booking?: PublicBookingDto } | null)?.booking;
      if (fromState && fromState.ref.toLowerCase() === ref.toLowerCase()) {
        untracked(() => this.show(fromState));
        return;
      }
      untracked(() => this.state.set('loading'));
      const sub = this.api.booking(ref).subscribe({
        next: (b) => this.show(b),
        error: (err: unknown) => {
          const p = parseProblem(err);
          this.state.set(p.status === 404 ? 'notFound' : 'error');
          this.errorText.set(problemMessage(p));
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  private show(b: PublicBookingDto): void {
    this.booking.set(b);
    this.state.set('ready');
    this.themeService.apply(b.business.trade, undefined, parseThemeOverrides(b.business.themeOverrides));
    this.title.setTitle(`${b.serviceName} · ${b.business.name}`);
    // Full business (owner colour overrides, hours for rescheduling). Non-fatal if it fails.
    if (!this.business() || this.business()!.slug !== b.business.slug) {
      this.businessStore.fetch(b.business.slug).subscribe({
        next: (biz) => {
          this.business.set(biz);
          this.businessStore.applyTheme(biz);
        },
        error: () => undefined,
      });
    }
  }

  protected price(n: number): string {
    return formatMoney(n, this.booking()?.business.currency);
  }

  protected async copyRef(): Promise<void> {
    const ref = this.booking()?.ref ?? '';
    try {
      await navigator.clipboard.writeText(ref);
      this.toast.success('Reference copied');
    } catch {
      this.toast.info(ref);
    }
  }

  protected addToCalendar(): void {
    const b = this.booking();
    if (!b) return;
    const ics = buildIcs({
      uid: `${b.ref}@bookease`,
      start: b.startAt,
      end: b.endAt,
      summary: `${b.serviceName} · ${b.business.name}`,
      location: this.location() || null,
      description: `${b.serviceName} with ${b.staffName}\nRef ${b.ref}\nManage: ${this.manageUrl()}`,
      url: this.manageUrl(),
    });
    downloadIcs(`${b.ref}.ics`, ics, this.document);
  }

  protected cancel(): void {
    const b = this.booking();
    if (!b) return;
    const data: CancelDialogData = { booking: b, noun: this.themeService.word('booking').toLowerCase() };
    this.dialogs.modal<CancelDialog, CancelDialogData, PublicBookingDto>(CancelDialog, data).closed.subscribe((updated) => {
      if (!updated) return;
      this.booking.set(updated);
      this.rescheduling.set(false);
      this.clearNew();
      this.toast.success(`${this.themeService.word('booking')} cancelled`);
    });
  }

  protected startReschedule(): void {
    const b = this.booking();
    if (!b) return;
    this.newDate.set(isoDateInZone(b.startAt, b.business.timeZoneId));
    this.newSlot.set(null);
    this.rescheduling.set(true);
    setTimeout(() => this.document.getElementById('reschedule')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  protected pickDate(iso: string | null): void {
    this.newDate.set(iso);
    this.newSlot.set(null);
  }

  protected confirmReschedule(): void {
    const b = this.booking();
    const slot = this.newSlot();
    this.phone.markAsTouched();
    if (!b || !slot || this.phone.invalid || this.saving()) return;
    this.saving.set(true);
    this.api.reschedule(b.ref, { phone: this.phone.value.trim(), startAt: slot.startAt, staffId: b.staffId }).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.booking.set(updated);
        this.rescheduling.set(false);
        this.clearNew();
        this.toast.success(`Moved to ${formatInZone(updated.startAt, updated.business.timeZoneId)}`);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        const p = parseProblem(err);
        if (p.status === 409 && p.code === 'slot_taken') {
          this.newSlot.set(null);
          this.refreshSlots.update((n) => n + 1);
        }
        if (p.code === 'payment_pending') this.rescheduling.set(false);
        if (p.fieldErrors['phone']) this.phone.setErrors({ server: p.fieldErrors['phone'] });
        else this.toast.error(paymentErrorMessage(p.code, p.detail, problemMessage(p)));
      },
    });
  }

  protected readonly refreshSlots = signal(0);

  protected onReviewed(b: PublicBookingDto): void {
    this.booking.set(b);
    if (this.review()) void this.router.navigate([], { queryParams: { review: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected onPaymentUpdate(b: PublicBookingDto): void {
    this.booking.set(b);
    if (this.pay()) void this.router.navigate([], { queryParams: { pay: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** Drop ?new=1 so a refresh doesn't celebrate again. */
  private clearNew(): void {
    if (this.new()) void this.router.navigate([], { queryParams: { new: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
